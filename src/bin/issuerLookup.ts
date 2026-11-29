import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { bankTheme, matchBankByNameOrCode, type BankKey } from './banks'
import type { CardNetwork } from './detect'
import type { CardType } from '../data/types'

const LOOKUP_ORIGIN = 'https://lookup.binlist.net/'
const ALIPAY_BIN_API =
  'https://ccdcapi.alipay.com/validateAndCacheCardInfo.json?_input_charset=utf-8&cardBinCheck=true&cardNo='
const SUCCESS_TTL = Number.POSITIVE_INFINITY
const NOT_FOUND_TTL = 10 * 60_000
const FAILURE_TTL = 60_000

export interface IssuerLookupTransportResponse {
  status: number
  data: unknown
}

export type IssuerLookupTransport = (
  url: string,
) => Promise<IssuerLookupTransportResponse>

export type IssuerLookupResult =
  | {
      status: 'found'
      iin: string
      bankKey?: BankKey
      bankName: string
      countryName?: string
      network?: CardNetwork
      cardType?: CardType
    }
  | {
      status: 'not-found' | 'rate-limited' | 'unavailable' | 'web-unavailable'
      iin: string
      message: string
    }

interface CacheEntry {
  result: IssuerLookupResult
  expiresAt: number
}

const cache = new Map<string, CacheEntry>()
const pending = new Map<string, Promise<IssuerLookupResult>>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function stringField(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function mapNetwork(value: unknown): CardNetwork | undefined {
  const scheme = stringField(value)?.toLowerCase()
  if (scheme === 'visa') return 'visa'
  if (scheme === 'mastercard') return 'mastercard'
  if (scheme === 'amex' || scheme === 'american express') return 'amex'
  if (scheme === 'jcb') return 'jcb'
  if (scheme === 'discover') return 'discover'
  if (scheme === 'unionpay') return 'unionpay'
  return undefined
}

function mapCardType(value: unknown): CardType | undefined {
  const type = stringField(value)?.toLowerCase()
  if (type === 'debit' || type === 'dc') return 'debit'
  if (type === 'credit' || type === 'cc' || type === 'scc') return 'credit'
  return undefined
}

export function issuerLookupUrl(input: string): string | null {
  const iin = input.replace(/\D+/g, '').slice(0, 8)
  return iin.length === 8 ? LOOKUP_ORIGIN + iin : null
}

async function nativeTransport(url: string): Promise<IssuerLookupTransportResponse> {
  const headers: Record<string, string> = url.startsWith(LOOKUP_ORIGIN)
    ? { 'Accept-Version': '3' }
    : {}
  const response = await CapacitorHttp.get({
    url,
    headers,
    connectTimeout: 5_000,
    readTimeout: 5_000,
    disableRedirects: true,
  })
  return { status: response.status, data: response.data }
}

/** 国内银联卡常见卡段校验接口（支付宝公开 BIN 接口，返回银行代码与借贷类型）。 */
function parseAlipayResponse(
  iin: string,
  response: IssuerLookupTransportResponse,
): IssuerLookupResult | null {
  if (response.status < 200 || response.status >= 300) return null
  const raw =
    typeof response.data === 'string'
      ? (() => {
          try {
            return JSON.parse(response.data) as unknown
          } catch {
            return null
          }
        })()
      : response.data
  if (!isRecord(raw) || raw.validated !== true) return null
  const code = stringField(raw.bank)
  if (!code) return null
  const matchedKey = matchBankByNameOrCode(code)
  const bankName = matchedKey ? bankTheme(matchedKey).short : code
  return {
    status: 'found',
    iin,
    ...(matchedKey ? { bankKey: matchedKey } : {}),
    bankName,
    cardType: mapCardType(raw.cardType),
  }
}

function parseBinlistResponse(
  iin: string,
  response: IssuerLookupTransportResponse,
): IssuerLookupResult {
  if (response.status === 404) {
    return { status: 'not-found', iin, message: '未查到该发卡行，可手动选择或填写' }
  }
  if (response.status === 429) {
    return { status: 'rate-limited', iin, message: '联网识别次数已达上限，可手动选择' }
  }
  if (response.status < 200 || response.status >= 300 || !isRecord(response.data)) {
    return { status: 'unavailable', iin, message: '联网识别暂不可用，可手动选择' }
  }

  const bank = isRecord(response.data.bank) ? response.data.bank : undefined
  const rawBankName = stringField(bank?.name)
  if (!rawBankName) {
    return { status: 'not-found', iin, message: '未查到该发卡行，可手动选择或填写' }
  }

  const matchedKey = matchBankByNameOrCode(rawBankName)
  const country = isRecord(response.data.country) ? response.data.country : undefined
  return {
    status: 'found',
    iin,
    ...(matchedKey ? { bankKey: matchedKey } : {}),
    bankName: matchedKey ? bankTheme(matchedKey).short : rawBankName,
    countryName: stringField(country?.name),
    network: mapNetwork(response.data.scheme),
    cardType: mapCardType(response.data.type),
  }
}

function ttlFor(result: IssuerLookupResult): number {
  if (result.status === 'found') return SUCCESS_TTL
  if (result.status === 'not-found') return NOT_FOUND_TTL
  return FAILURE_TTL
}

/**
 * 混合联网发卡行识别：
 * - 若传入自定义 transport（单测或指定通道），直接走 8 位 IIN 的 Binlist 解析逻辑；
 * - Android 原生环境下，国内银联卡号（62/60/95 开头且位数 ≥ 16）先查国内公开 BIN 接口，
 *   未命中再降级查 Binlist 前 8 位 IIN，并自动将返回行名/代码映射回内置 BankKey 与主题色。
 */
export async function lookupIssuer(
  input: string,
  transport?: IssuerLookupTransport,
  now: number = Date.now(),
): Promise<IssuerLookupResult> {
  const digits = input.replace(/\D+/g, '')
  const url = issuerLookupUrl(digits)
  const iin = digits.slice(0, 8)
  if (!url) {
    return { status: 'unavailable', iin, message: '至少输入 8 位卡号后才能识别发卡行' }
  }

  const cacheKey = !transport && /^(62|60|95)/.test(digits) && digits.length >= 16
    ? `cn:${iin}:${digits.length}`
    : iin

  const hit = cache.get(cacheKey)
  if (hit && hit.expiresAt > now) return hit.result
  const inFlight = pending.get(cacheKey)
  if (inFlight) return inFlight

  if (!transport && !Capacitor.isNativePlatform()) {
    return {
      status: 'web-unavailable',
      iin,
      message: '联网识别仅在 Android App 中可用，可手动选择发卡行',
    }
  }

  const request = (async () => {
    try {
      const exec = transport ?? nativeTransport

      // 原生环境下的国内银联卡优先尝试国内公开接口（更准确且不受 binlist 5次/小时限流）
      if (!transport && /^(62|60|95)/.test(digits) && digits.length >= 16) {
        try {
          const domesticRes = await exec(ALIPAY_BIN_API + encodeURIComponent(digits))
          const parsedDomestic = parseAlipayResponse(iin, domesticRes)
          if (parsedDomestic) {
            cache.set(cacheKey, {
              result: parsedDomestic,
              expiresAt: now + SUCCESS_TTL,
            })
            return parsedDomestic
          }
        } catch {
          // 国内接口失败时静默降级到 Binlist
        }
      }

      const result = parseBinlistResponse(iin, await exec(url))
      cache.set(cacheKey, { result, expiresAt: now + ttlFor(result) })
      return result
    } catch {
      const result: IssuerLookupResult = {
        status: 'unavailable',
        iin,
        message: '网络连接失败，可手动填写发卡行',
      }
      cache.set(cacheKey, { result, expiresAt: now + FAILURE_TTL })
      return result
    } finally {
      pending.delete(cacheKey)
    }
  })()

  pending.set(cacheKey, request)
  return request
}

/** 仅供单元测试隔离模块级缓存。 */
export function clearIssuerLookupCache(): void {
  cache.clear()
  pending.clear()
}

import { BANKS } from '../bin/banks'
import { detectCard, formatCardNumber } from '../bin/detect'
import { CARD_TYPE_LABEL } from '../data/types'
import type { OcrResult, ParsedCardScan, ScanSide } from './types'

const DIGIT_FIX: Record<string, string> = {
  O: '0', o: '0', D: '0', I: '1', l: '1', '|': '1', S: '5', s: '5',
  B: '8', Z: '2', z: '2', G: '6', q: '9',
}
const digitGroup = /(?<![A-Za-z0-9|])[0-9OoDIl|SsBZzGq]+(?![A-Za-z0-9|])/g
const groupSeparator = /^[\s-]+$/
const phoneLabel = /客服电话|服务热线|客户服务|联系电话|电话号码|手机号|热线|\b(?:hotline|telephone|tel|phone|customer\s+(?:service|support)|fax)\b/i
const securityLabel = /\b(?:CVV2?|CVC2?|CVN2?|CID|SECURITY\s+CODE)\b|安全码|验证码/i
const panLabel = /卡号|\b(?:CARD\s*(?:NO\.?|NUMBER)|PAN)\b/i

const documentTitles = [
  [/居民身份证|公民身份号码|\b(?:RESIDENT|NATIONAL)\s+ID\b/i, '居民身份证'],
  [/社会保障卡|社保卡|社会保障号码|\bSOCIAL\s+SECURITY\b/i, '社会保障卡'],
  [/医疗保险|医保(?:卡|编号)|医疗保障|\bHEALTH\s+INSURANCE\b/i, '医保卡'],
  [/驾驶证|驾驶执照|\bDRIV(?:ER'?S|ING)\s+LICEN[CS]E\b/i, '驾驶证'],
  [/护照|\bPASSPORT\b/i, '护照'],
  [/身份证/, '居民身份证'],
] as const

function normalizedLines(ocr: OcrResult) {
  const recognized = ocr.lines.map(({ text }) => text).filter((line) => line.trim())
  return (recognized.length ? recognized.join('\n') : ocr.fullText)
    .normalize('NFKC').replace(/[‐‑‒–—−]/g, '-').split(/\r?\n/)
    .map((line) => line.trim()).filter(Boolean)
}

function numericRuns(line: string) {
  const runs: { groups: string[]; start: number; end: number }[] = []
  for (const match of line.matchAll(digitGroup)) {
    const start = match.index
    const end = start + match[0].length
    const previous = runs.at(-1)
    if (previous && groupSeparator.test(line.slice(previous.end, start))) {
      previous.groups.push(match[0])
      previous.end = end
    } else {
      runs.push({ groups: [match[0]], start, end })
    }
  }
  return runs
}

function digitsOf(text: string) {
  return text.replace(/[OoDIl|SsBZzGq]/g, (character) => DIGIT_FIX[character])
}

function isPhone(groups: string[], context: string) {
  const joined = groups.join('')
  const [area, subscriber = '', last = ''] = groups
  return phoneLabel.test(context)
    || /^1[3-9]\d{9}$/.test(joined)
    || /^(?:[48]00\d{7}|95\d{3,4})$/.test(joined)
    || /^(?:[48]00|0\d{2,3})$/.test(area) && /^\d{7,8}$/.test(subscriber)
    || /^[48]00$/.test(area) && subscriber.length === 3 && last.length === 4
}

function findPan(lines: string[], side: ScanSide) {
  const candidates = new Map<string, { number: string; score: number; corrections: number }>()
  function add(groups: string[], context: string, acrossLines = false) {
    const original = groups.join('')
    if (original.length < 13 || original.length > 19) return
    const corrections = original.replace(/\d/g, '').length
    if (corrections > Math.min(5, Math.floor(original.length / 3))) return

    const cleaned = groups.map(digitsOf)
    const number = cleaned.join('')
    if (/^(\d)\1+$/.test(number) || isPhone(cleaned, context)) return
    if (groups.length > 2 && /(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-\d{2}\s/.test(context)) return

    const hit = detectCard(number)
    const typicalGroups = groups.length > 1 && groups.every((group) => group.length >= 3 && group.length <= 6)
    const labeled = panLabel.test(context)
    if (side === 'back' && acrossLines && !labeled && (!hit.luhnValid || hit.network === 'unknown')) return
    if (!hit.luhnValid && hit.network === 'unknown' && hit.bank === 'unknown' && !typicalGroups && !labeled
      && (corrections > 1 || number.length < 15 || /^[0189]/.test(number))) return
    const score = (hit.luhnValid ? 10 : 0) + (hit.bank !== 'unknown' ? 6 : 0)
      + (hit.network !== 'unknown' ? 3 : 0) + (typicalGroups ? 2 : 0)
      + (labeled ? 4 : 0) + (number.length === 16 ? 1 : 0) - corrections
    if ((candidates.get(number)?.score ?? -Infinity) < score) candidates.set(number, { number, score, corrections })
  }

  let pending: { groups: string[]; context: string }[] = []
  let nextLineHasLabel = false
  for (const line of lines) {
    const runs = numericRuns(line)
    const ownLabel = panLabel.test(line)
    const context = nextLineHasLabel ? '卡号 ' + line : line
    nextLineHasLabel = ownLabel && !/\d/.test(line)
    for (const run of runs) add(run.groups, context)

    const [run] = runs
    const numberLine = run && runs.length === 1 && run.end === line.length &&
      (run.start === 0 || ownLabel) && run.groups.every((group) => group.length >= 3 && group.length <= 8)
      && /\d/.test(run.groups.join('')) && !isPhone(run.groups.map(digitsOf), line)
    if (!numberLine || ownLabel) pending = []
    if (!numberLine) continue
    let combined = run.groups
    for (const previous of [...pending].reverse()) {
      combined = [...previous.groups, ...combined]
      if (combined.join('').length > 19) break
      add(combined, previous.context, true)
    }
    pending.push({ groups: run.groups, context })
    if (pending.length > 5) pending.shift()
  }
  return [...candidates.values()].sort((a, b) => b.score - a.score)[0]
}

const expiryLabel = /\b(?:VALID\s*(?:THRU|THROUGH|UNTIL|TO)|GOOD\s*THRU|EXP(?:IRY|IRES|IRATION)?\b(?:\s*DATE)?|MONTH\s*\/\s*YEAR)\b|有效期|有效期限|失效日期|到期|截止|有效至/i
const startLabel = /\b(?:VALID\s*FROM|ISSUED|ISSUE\s*DATE|BIRTH)\b|出生|签发日期|起始|生效日期/i
const shortDate = /(?<![\d./])(0?[1-9]|1[0-2])\s*[/-]\s*((?:19|20)\d{2}|\d{2})(?!\d|[./]\d)/g
const longDate = /(?<!\d)((?:19|20)\d{2})[./-](0?[1-9]|1[0-2])[./-](?:0?[1-9]|[12]\d|3[01])(?!\d)/g

function findExpiry(lines: string[], isDocument: boolean) {
  const dates: { month: number; year: number; labeled: boolean }[] = []
  let previousLabel = ''
  for (const line of lines) {
    const labels = [...line.matchAll(new RegExp(`${expiryLabel.source}|${startLabel.source}`, 'gi'))]
    const fullDates = [...line.matchAll(longDate)]
    const matches = [...line.matchAll(shortDate)]
      .filter((match) => !fullDates.some((full) =>
        match.index < full.index + full[0].length && match.index + match[0].length > full.index))
      .map((match) => ({ index: match.index, month: Number(match[1]), year: Number(match[2]) }))
    if (isDocument) {
      matches.push(...fullDates.map((match) => ({
        index: match.index, month: Number(match[2]), year: Number(match[1]),
      })))
    }
    matches.sort((a, b) => a.index - b.index)
    let labelIndex = 0
    let nearest = previousLabel
    for (const match of matches) {
      while (labelIndex < labels.length && labels[labelIndex].index < match.index) {
        nearest = labels[labelIndex++][0]
      }
      if (startLabel.test(nearest)) {
        nearest = ''
        continue
      }
      const labeled = expiryLabel.test(nearest)
      if (isDocument && (!labeled || /长期|\bPERMANENT\b/i.test(line))) continue
      dates.push({ month: match.month, year: match.year < 100 ? 2000 + match.year : match.year, labeled })
    }
    previousLabel = labelIndex < labels.length ? (labels.at(-1)?.[0] ?? '') : ''
  }
  const chosen = dates.sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month))[0]
  if (!chosen) return undefined
  return {
    value: `${String(chosen.month).padStart(2, '0')}/${String(chosen.year).slice(-2)}`,
    labeled: chosen.labeled,
  }
}

function bankSearchText(value: string) {
  return value.toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim()
}

const bankTerms = Object.values(BANKS).filter((bank) => bank.key !== 'unknown')
  .flatMap((bank) => [bank.name, bank.short, ...bank.aliases].map((term) => ({ term: bankSearchText(term), bank })))
  .sort((a, b) => b.term.length - a.term.length)

function findBank(text: string) {
  const searchable = ` ${bankSearchText(text)} `
  const compact = searchable.replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, '$1')
  return bankTerms.find(({ term }) => /\p{Script=Han}/u.test(term)
    ? compact.includes(term)
    : searchable.includes(` ${term} `))?.bank
}

const notName = /\b(?:UNION\s*PAY|VISA|MASTER\s*CARD|MAESTRO|AMEX|AMERICAN EXPRESS|JCB|DISCOVER|DINERS|DEBIT|CREDIT|PLATINUM|GOLD|SILVER|SIGNATURE|CLASSIC|PREMIUM|WORLD|ELITE|INFINITE|STANDARD|ELECTRONIC|USE ONLY|MEMBER|CARD|BANK|BANKING|VALID|GOOD THRU|MONTH|YEAR|FROM|CUSTOMER|SERVICE|CODE|SUPPORT|HOTLINE|AUTHORIZED|NOT VALID|SECURITY|NUMBER|NAME|CONTACTLESS|EXPIRES|WELCOME|THANK YOU|HELLO|NOISE|UNKNOWN)\b/i
const holderLabel = /(?:持卡人(?:姓名)?|姓\s*名|\b(?:CARDHOLDER(?:\s+NAME)?|NAME)\b)\s*[:：]?\s*/i

function findHolder(lines: string[]) {
  for (const [index, line] of lines.entries()) {
    const label = holderLabel.exec(line)
    if (!label) continue
    const value = line.slice(label.index + label[0].length).trim() || lines[index + 1] || ''
    const chinese = /^([\p{Script=Han}·]{2,16}?)(?=[\s,，;；]|性别|民族|出生|住址|有效期|公民|证件|$)/u.exec(value)?.[1]
    const latin = /^[A-Z]+(?:[ '-][A-Z]+){1,4}$/i.test(value) && !notName.test(value) && !findBank(value)
    if (chinese || latin) return { value: chinese || value, labeled: true }
  }
  for (const line of lines) {
    if (/^[A-Z]{2,}(?:[ '-][A-Z]{2,}){1,3}$/.test(line) && !notName.test(line) && !findBank(line)) {
      return { value: line, labeled: false }
    }
  }
}

const lastFourAndCvv = /^(?:[•*Xx]+\s*)?(\d{4})[\s-]+(\d{3})$/

function findCvv(lines: string[], side: ScanSide, pan?: string) {
  let fallback: { value: string; labeled: boolean; score: number } | undefined
  for (const [index, line] of lines.entries()) {
    const label = securityLabel.exec(line)
    if (phoneLabel.test(line) && !label) continue
    if (label) {
      const before = line.slice(0, label.index)
      const after = line.slice(label.index + label[0].length).replace(/^\s*[:=#-]?\s*/, '')
      const candidate = lastFourAndCvv.exec(after)?.[2]
        ?? /^(\d{3,4})(?!\d|[-/.]\d)/.exec(after)?.[1]
        ?? /(?<!\d)(\d{3,4})\s*$/.exec(before)?.[1]
        ?? (!after ? /^(\d{3,4})$/.exec(lines[index + 1] ?? '')?.[1] : undefined)
      if (candidate) return { value: candidate, labeled: true, score: 4 }
    }
    if (side !== 'back' || panLabel.test(line)) continue
    const pair = lastFourAndCvv.exec(line)
    const value = pair?.[2] ?? /^(\d{3,4})$/.exec(line)?.[1]
    if (!value || /^(?:19|20)\d{2}$/.test(value) || /^(?:400|800|955)$/.test(value)
      || value === pan?.slice(-4)) continue
    const score = pair ? 3 : value.length === 3 ? 2 : 1
    if (score > (fallback?.score ?? 0)) fallback = { value, labeled: false, score }
  }
  return fallback
}

function findResidentNumber(lines: string[]) {
  for (const line of lines) {
    const matches = line.matchAll(/(?<![A-Za-z0-9])(?:\d[ -]*){17}[\dXx](?![A-Za-z0-9])/g)
    for (const match of matches) {
      const id = match[0].replace(/[ -]/g, '').toUpperCase()
      const year = Number(id.slice(6, 10))
      const month = Number(id.slice(10, 12))
      const day = Number(id.slice(12, 14))
      const birth = new Date(Date.UTC(year, month - 1, day))
      if (year >= 1800 && year <= new Date().getFullYear() &&
        birth.getUTCMonth() === month - 1 && birth.getUTCDate() === day) return id
    }
  }
}

function hasResidentChecksum(number: string) {
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
  const sum = weights.reduce((total, weight, index) => total + weight * Number(number[index]), 0)
  return number[17] === '10X98765432'[sum % 11]
}

function findDocumentNumber(lines: string[], title?: string) {
  const documentLabel = /公民身份号码|(?:社会保障|社保|医保|证件|卡片|个人|驾驶证|护照)(?:号码|编号|卡号|号)|\b(?:DOCUMENT|PASSPORT|LICEN[CS]E|ID)\s*(?:NO\b\.?|NUMBER\b)/i
  const generalLabel = /(?<!银行)卡号|\bCARD\s*(?:NO\b\.?|NUMBER\b)/i
  for (const label of [documentLabel, generalLabel]) {
    for (const [index, line] of lines.entries()) {
      const match = label.exec(line)
      if (!match || phoneLabel.test(line)) continue
      const value = line.slice(match.index + match[0].length).replace(/^\s*[:#]?\s*/, '') || lines[index + 1] || ''
      const number = /^[A-Z0-9]{2,}(?:(?:-|\s)(?=[A-Z0-9]*\d)[A-Z0-9]{2,})*(?![A-Z0-9])/i
        .exec(value)?.[0].replace(/[ -]/g, '')
      if (number && /\d/.test(number) && number.length >= 6 && number.length <= 24) return number.toUpperCase()
    }
  }
  if (title === '社会保障卡' || title === '医保卡') {
    return lines.find((line) => /^(?=[A-Z0-9]*\d)[A-Z0-9]{8,20}$/i.test(line))?.toUpperCase()
  }
}

export function parseCardOcr(ocr: OcrResult, side: ScanSide = 'front'): ParsedCardScan {
  const lines = normalizedLines(ocr)
  const text = lines.join('\n')
  const rawText = ocr.fullText || ocr.lines.map((line) => line.text).join('\n')
  const result: ParsedCardScan = { rawText, warnings: [], confidence: {} }
  const title = documentTitles.find(([pattern]) => pattern.test(text))?.[1]
  const resident = side === 'back' && !title ? undefined : findResidentNumber(lines)
  const isDocument = side === 'id' || !!title || !!resident && (resident.endsWith('X') || hasResidentChecksum(resident))
  const expiry = findExpiry(lines, isDocument)
  const holder = findHolder(lines)
  if (expiry) {
    result.expiry = expiry.value
    result.confidence.expiry = expiry.labeled ? 'high' : 'medium'
  }
  if (holder) {
    result.holder = holder.value
    result.confidence.holder = holder.labeled ? 'high' : 'medium'
  }

  if (isDocument) {
    const id = resident ?? findDocumentNumber(lines, title)
    result.cardType = 'id'
    result.suggestedNickname = title ?? (resident ? '居民身份证' : '证件卡')
    if (id) {
      result.idNumber = id
      result.cardNumber = id
      result.cardNumberFormatted = id
      result.luhnValid = null
      result.confidence.cardNumber = 'high'
    }
  } else {
    const pan = findPan(lines, side)
    const hit = pan ? detectCard(pan.number) : undefined
    if (pan && hit) {
      result.cardNumber = pan.number
      result.cardNumberFormatted = formatCardNumber(pan.number, hit.network)
      result.luhnValid = hit.luhnValid
      result.confidence.cardNumber = hit.luhnValid ? (pan.corrections ? 'medium' : 'high') : 'low'
      if (!hit.luhnValid) result.warnings.push('卡号未通过 Luhn 校验，请核对')
      if (pan.corrections) result.warnings.push('卡号包含自动纠正的字符，请核对')
    }

    const bankFromBin = hit && hit.bank !== 'unknown' ? BANKS[hit.bank] : undefined
    const explicitBank = text.match(/[\p{Script=Han}]{2,14}银行(?!卡)/u)?.[0]
    const bank = bankFromBin ?? findBank(text)
    if (bank || explicitBank) {
      result.bankKey = bank?.key
      result.bankName = bank?.name ?? explicitBank
      result.confidence.bank = bankFromBin ? 'high' : bank ? 'medium' : 'low'
    }

    result.cardType = hit?.kind
      ?? (/信用卡|贷记卡|\bCREDIT\b/i.test(text) ? 'credit' : undefined)
      ?? (/借记卡|储蓄卡|\bDEBIT\b/i.test(text) ? 'debit' : undefined)
    const bankLabel = bank?.short ?? result.bankName
    if (bankLabel || result.cardType) {
      result.suggestedNickname = [bankLabel, result.cardType && CARD_TYPE_LABEL[result.cardType]].filter(Boolean).join(' ')
    }

    const cvv = findCvv(lines, side, result.cardNumber)
    if (cvv) {
      result.cvv = cvv.value
      result.confidence.cvv = cvv.labeled ? 'high' : cvv.score === 3 ? 'medium' : 'low'
    }
  }

  if (side === 'back' ? !result.cvv : !result.cardNumber) {
    result.warnings.push(side === 'back' ? '未识别到安全码' : isDocument ? '未识别到证件号码' : '未识别到卡号')
  }
  return result
}

export function mergeParsedCardScans(
  base: ParsedCardScan,
  incoming: ParsedCardScan,
  incomingSide: ScanSide,
): ParsedCardScan {
  const primary = incomingSide !== 'back' && base.cardNumber === undefined && incoming.cardNumber ? incoming : base
  const secondary = primary === base ? incoming : base
  const numberSource = primary.cardNumber ? primary : secondary
  const bankSource = primary.bankName || primary.bankKey ? primary : secondary
  const cvvSource = incomingSide === 'back' && incoming.cvv ? incoming : primary.cvv ? primary : secondary
  return {
    cardNumber: numberSource.cardNumber,
    cardNumberFormatted: numberSource.cardNumberFormatted,
    luhnValid: numberSource.luhnValid,
    idNumber: numberSource.idNumber,
    bankKey: bankSource.bankKey,
    bankName: bankSource.bankName,
    expiry: primary.expiry || secondary.expiry,
    holder: primary.holder || secondary.holder,
    cvv: cvvSource.cvv,
    cardType: primary.cardType || secondary.cardType,
    suggestedNickname: primary.suggestedNickname || secondary.suggestedNickname,
    rawText: [...new Set([base.rawText, incoming.rawText].filter(Boolean))].join('\n'),
    warnings: [...new Set([...base.warnings, ...incoming.warnings])],
    confidence: {
      cardNumber: numberSource.confidence.cardNumber,
      bank: bankSource.confidence.bank,
      expiry: (primary.expiry ? primary : secondary).confidence.expiry,
      holder: (primary.holder ? primary : secondary).confidence.holder,
      cvv: cvvSource.confidence.cvv,
    },
  }
}

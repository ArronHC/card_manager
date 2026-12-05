import { useEffect, useRef, useState } from 'react'
import { bankTheme } from '../bin/banks'
import {
  formatCardNumber,
  maskCardNumber,
  NETWORK_LABEL,
  normalizeDigits,
  type CardNetwork,
} from '../bin/detect'
import { CARD_TYPE_LABEL, type CardType } from '../data/types'
import { BankGlyph } from './BankGlyph'
import { NetworkMark } from './NetworkMark'
import './CardFace.css'

/** 点击卡面信息复制时的回调；label 用于 toast 文案。 */
export type CopyFieldHandler = (label: string, value: string) => void

export interface CardFaceProps {
  bankKey: string
  bankName: string
  nickname: string
  network: CardNetwork
  cardType: CardType
  /** 完整卡号（已解密）；未提供时用 last4 拼出遮码 */
  fullNumber?: string
  last4: string
  holder?: string
  expiry?: string
  cvv?: string
  /** true 时显示完整卡号与 CVV 明文，否则遮码 */
  revealed?: boolean
  /** 正面 / 实体卡背面（磁条 + 签名栏 CVV） */
  side?: 'front' | 'back'
  /** 在顶部露出区展示尾号（用于堆叠视图中快速辨识同银行多张卡） */
  showLast4InHeader?: boolean
  colorOverride?: string
  /** 提供后，revealed 状态下卡面信息可点击复制 */
  onCopyField?: CopyFieldHandler
}

/** 把 override 的单色扩成一组有层次的渐变，避免纯色卡面显得扁平。 */
function gradientFor(
  bankKey: string,
  override: string | undefined,
): string {
  if (override) {
    return `linear-gradient(145deg, ${override} 0%, ${shade(override, -0.28)} 58%, ${shade(override, -0.5)} 100%)`
  }
  const stops = bankTheme(bankKey).gradient
  return `linear-gradient(145deg, ${stops.join(', ')})`
}

/** 简易明度调整：amount < 0 变暗，> 0 变亮。 */
function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const num = Number.parseInt(m[1], 16)
  const adjust = (c: number) =>
    Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)
  const r = adjust((num >> 16) & 0xff)
  const g = adjust((num >> 8) & 0xff)
  const b = adjust(num & 0xff)
  return `rgb(${r}, ${g}, ${b})`
}

function CopyableText({
  className,
  label,
  value,
  display,
  onCopy,
  ariaLabel,
}: {
  className: string
  label: string
  value: string
  display: React.ReactNode
  onCopy?: CopyFieldHandler
  ariaLabel?: string
}) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  if (!onCopy || !value) {
    return (
      <div className={className} aria-label={ariaLabel}>
        {display}
      </div>
    )
  }
  return (
    <button
      type="button"
      className={`${className} card-face__copyable${copied ? ' card-face__copyable--copied' : ''}`}
      aria-label={`复制${label}`}
      onClick={(e) => {
        // 避免点击卡面复制文字时误触发卡片翻面或外层跳转
        e.stopPropagation()
        onCopy(label, value)
        setCopied(true)
        if (timerRef.current) window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(() => setCopied(false), 550)
      }}
    >
      {display}
      {copied && <span className="card-face__copy-glow" aria-hidden="true" />}
    </button>
  )
}

export function CardFace({
  bankKey,
  bankName,
  nickname,
  network,
  cardType,
  fullNumber,
  last4,
  holder,
  expiry,
  cvv,
  revealed = false,
  side = 'front',
  showLast4InHeader = false,
  colorOverride,
  onCopyField,
}: CardFaceProps) {
  const theme = bankTheme(bankKey)
  const fg = colorOverride ? '#ffffff' : theme.foreground
  const digits = normalizeDigits(fullNumber ?? '')
  const rawCompact = (fullNumber ?? '').replace(/\s+/g, '').toUpperCase()
  const isAlnumId = cardType === 'id' && /[A-Z]/.test(rawCompact)

  const numberText = isAlnumId
    ? revealed
      ? rawCompact
      : `${'•'.repeat(Math.max(0, rawCompact.length - 4))}${rawCompact.slice(-4)}`
    : digits
      ? revealed
        ? formatCardNumber(digits, network)
        : maskCardNumber(digits, network)
      : maskCardNumber('•'.repeat(12) + (last4 || '••••'), network)
  const copyNumberValue = isAlnumId ? rawCompact : digits

  const networkLabel = NETWORK_LABEL[network]
  const copy = revealed ? onCopyField : undefined

  if (side === 'back') {
    return (
      <div
        className="card-face card-face--back"
        style={{ background: gradientFor(bankKey, colorOverride), color: fg }}
      >
        <div className="card-face__body card-face__body--back">
          <div className="card-face__stripe" aria-hidden="true" />

          <div className="card-face__sig-row">
            <div className="card-face__sig-strip">
              <span className="card-face__sig-label">AUTHORIZED SIGNATURE</span>
              {holder && <span className="card-face__sig-name">{holder}</span>}
            </div>
            <CopyableText
              className="card-face__cvv-box"
              label="安全码"
              value={cvv ?? ''}
              display={
                <>
                  <span className="card-face__cvv-caption">CVV</span>
                  <span className="card-face__cvv-value">
                    {cvv ? (revealed ? cvv : '•••') : '—'}
                  </span>
                </>
              }
              onCopy={copy}
            />
          </div>

          <CopyableText
            className={`card-face__number card-face__number--back${revealed ? ' selectable' : ''}`}
            label="卡号"
            value={copyNumberValue}
            display={numberText}
            onCopy={copy}
            ariaLabel={revealed ? '完整卡号' : '卡号已遮码'}
          />

          <div className="card-face__bottom">
            <div className="card-face__back-bank">
              <span>{bankName || theme.short}</span>
              {expiry && (
                <CopyableText
                  className="card-face__expiry"
                  label="有效期"
                  value={expiry}
                  display={`VALID ${expiry}`}
                  onCopy={copy}
                />
              )}
            </div>
            <NetworkMark network={network} color={fg} />
          </div>
        </div>
        {networkLabel && <span className="sr-only">{networkLabel}</span>}
      </div>
    )
  }

  return (
    <div
      className="card-face"
      style={{ background: gradientFor(bankKey, colorOverride), color: fg }}
    >
      <div className="card-face__body">
        <div className="card-face__top">
          <div className="card-face__bank">
            <BankGlyph
              bankKey={bankKey}
              bankName={bankName || theme.short}
              glyph={theme.glyph}
              color={fg}
              size={30}
            />
            <div className="card-face__bank-text">
              <div className="card-face__bank-name">
                {bankName || theme.short}
              </div>
              {nickname && (
                <div className="card-face__nickname">{nickname}</div>
              )}
            </div>
          </div>
          <div className="card-face__top-right">
            {showLast4InHeader && last4 && (
              <span className="card-face__header-last4">•••• {last4}</span>
            )}
            <span className="card-face__badge">{CARD_TYPE_LABEL[cardType]}</span>
          </div>
        </div>

        <div className="card-face__emv-row">
          <div className="card-face__chip" aria-hidden="true" />
          <svg
            className="card-face__nfc"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M8.5 8.5a5 5 0 0 1 0 7M12 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <CopyableText
          className={`card-face__number${revealed ? ' selectable' : ''}`}
          label="卡号"
          value={copyNumberValue}
          display={numberText}
          onCopy={copy}
          ariaLabel={revealed ? '完整卡号' : '卡号已遮码'}
        />

        <div className="card-face__bottom">
          <CopyableText
            className="card-face__holder"
            label="持卡人"
            value={holder ?? ''}
            display={holder || ' '}
            onCopy={copy}
          />
          <div className="card-face__meta">
            {expiry && (
              <CopyableText
                className="card-face__expiry"
                label="有效期"
                value={expiry}
                display={expiry}
                onCopy={copy}
              />
            )}
            <NetworkMark network={network} color={fg} />
          </div>
        </div>
      </div>
      {networkLabel && <span className="sr-only">{networkLabel}</span>}
    </div>
  )
}

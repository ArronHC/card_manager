import { useEffect, useMemo, useRef, useState } from 'react'
import { bankTheme, type BankKey } from '../bin/banks'
import {
  detectCard,
  formatCardNumber,
  NETWORK_LABEL,
  normalizeDigits,
} from '../bin/detect'
import { lookupIssuer } from '../bin/issuerLookup'
import { CARD_TYPE_LABEL, EMPTY_SECRET, type Card, type CardDraft, type CardType } from '../data/types'
import type { CardScanPatch, ScanSide } from '../scan/types'
import { tapLight } from '../ui/haptics'
import { BankGlyph } from './BankGlyph'
import { BankPickerSheet } from './BankPickerSheet'
import { CardFace } from './CardFace'
import { Sheet } from './ui/Sheet'
import './CardForm.css'

/** 自定义卡面色（含经典实体卡深邃质感：黑金、曜石、钛灰、极光蓝、绯红、翡翠、星紫、琥珀）。 */
const SWATCHES = [
  { color: '#181920', label: '曜石黑' },
  { color: '#3b372c', label: '黑金质感' },
  { color: '#454a54', label: '钛金灰' },
  { color: '#1f5ba8', label: '深海蓝' },
  { color: '#c22032', label: '绯红' },
  { color: '#18926a', label: '翡翠绿' },
  { color: '#7c32a8', label: '星辰紫' },
  { color: '#c97120', label: '琥珀橙' },
  { color: '#158193', label: '青碧' },
]

const CARD_TYPES: CardType[] = ['debit', 'credit', 'id', 'other']

function emptyDraft(): CardDraft {
  return {
    nickname: '',
    bankKey: 'unknown',
    bankName: '',
    cardType: 'debit',
    tags: [],
    colorOverride: undefined,
    secret: { ...EMPTY_SECRET },
  }
}

function draftFrom(card: Card): CardDraft {
  return {
    id: card.id,
    nickname: card.nickname,
    bankKey: card.bankKey,
    bankName: card.bankName,
    cardType: card.cardType,
    tags: [...card.tags],
    colorOverride: card.colorOverride,
    secret: { ...card.secret },
  }
}

function serializeDraft(d: CardDraft): string {
  return JSON.stringify({
    nickname: d.nickname.trim(),
    bankKey: d.bankKey,
    bankName: d.bankName.trim(),
    cardType: d.cardType,
    tags: d.tags,
    colorOverride: d.colorOverride ?? '',
    secret: d.secret,
  })
}

export function CardForm({
  open,
  editing,
  knownTags,
  onlineBinLookup = true,
  scanPatch = null,
  onRequestScan,
  onClose,
  onSubmit,
}: {
  open: boolean
  /** 传入则为编辑模式 */
  editing: Card | null
  knownTags: string[]
  onlineBinLookup?: boolean
  /** 拍照入卡识别结果回填（通过递增 token 触发一次合并） */
  scanPatch?: { token: number; patch: CardScanPatch } | null
  /** 在表单内触发拍照/相册识别 */
  onRequestScan?: (side: ScanSide) => void
  onClose: () => void
  onSubmit: (draft: CardDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState<CardDraft>(emptyDraft)
  const [tagInput, setTagInput] = useState('')
  const [saving, setSaving] = useState(false)
  /** 用户手动改过发卡行后就不再被 BIN 识别覆盖 */
  const [bankLocked, setBankLocked] = useState(false)
  const [issuerHint, setIssuerHint] = useState('')
  const [issuerLoading, setIssuerLoading] = useState(false)
  const [bankPickerOpen, setBankPickerOpen] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const initialSnapshotRef = useRef('')
  const lookupSequence = useRef(0)
  const automaticIin = useRef('')
  const lastAutoBankRef = useRef<string>('')
  const appliedScanTokenRef = useRef<number | null>(null)

  useEffect(() => {
    if (!open) {
      // 关闭表单时立即清空内存中的上一次草稿，避免下次打开首帧残留旧卡号并降低敏感明文驻留时间
      setDraft(emptyDraft())
      lastAutoBankRef.current = ''
      automaticIin.current = ''
      setIssuerHint('')
      setIssuerLoading(false)
      return
    }
    const next = editing ? draftFrom(editing) : emptyDraft()
    setDraft(next)
    initialSnapshotRef.current = serializeDraft(next)
    setTagInput('')
    setBankPickerOpen(false)
    setConfirmDiscard(false)
    const hasCustomIssuer =
      Boolean(editing) &&
      editing?.bankKey === 'unknown' &&
      Boolean(editing.bankName) &&
      editing.bankName !== '未识别' &&
      editing.bankName !== bankTheme('unknown').short
    setBankLocked(
      Boolean(editing) && (editing!.bankKey !== 'unknown' || hasCustomIssuer),
    )
    setIssuerHint('')
    setIssuerLoading(false)
    automaticIin.current = ''
    lastAutoBankRef.current = ''
    lookupSequence.current += 1
  }, [open, editing])

  // 将拍照入卡识别结果合并进当前表单（支持新建直入与表单内增量补扫）
  useEffect(() => {
    if (!open || !scanPatch) return
    if (appliedScanTokenRef.current === scanPatch.token) return
    appliedScanTokenRef.current = scanPatch.token

    const { patch } = scanPatch
    setDraft((prev) => {
      const nextCardType = patch.cardType ?? prev.cardType
      const nextNumber = patch.fullNumber ?? prev.secret.fullNumber
      const nextBankKey =
        patch.bankKey && patch.bankKey !== 'unknown' ? patch.bankKey : prev.bankKey
      const nextBankName =
        patch.bankName ??
        (patch.bankKey && patch.bankKey !== 'unknown'
          ? bankTheme(patch.bankKey).short
          : prev.bankName)
      return {
        ...prev,
        nickname: patch.nickname ? (prev.nickname.trim() ? prev.nickname : patch.nickname) : prev.nickname,
        bankKey: nextBankKey,
        bankName: nextBankName,
        cardType: nextCardType,
        secret: {
          ...prev.secret,
          fullNumber: nextNumber,
          holder: patch.holder ?? prev.secret.holder,
          expiry: patch.expiry ?? prev.secret.expiry,
          cvv: patch.cvv ?? prev.secret.cvv,
          note: patch.note ?? prev.secret.note,
        },
      }
    })
    if (patch.bankName && (!patch.bankKey || patch.bankKey === 'unknown')) {
      setBankLocked(true)
    } else if (patch.fullNumber) {
      setBankLocked(false)
      automaticIin.current = ''
    }
  }, [open, scanPatch])

  const digits = normalizeDigits(draft.secret.fullNumber)
  const detection = useMemo(() => detectCard(digits), [digits])

  // 输入卡号时自动套用本地识别到的发卡行与卡类型；删改后未命中时自动清理旧识别残留。
  // 证件卡绝不走银行 BIN 自动覆盖。
  useEffect(() => {
    if (!open || bankLocked || draft.cardType === 'id') return
    if (detection.bank !== 'unknown') {
      const theme = bankTheme(detection.bank)
      setIssuerHint('')
      setIssuerLoading(false)
      automaticIin.current = digits.slice(0, 8)
      lastAutoBankRef.current = detection.bank
      setDraft((prev) => {
        if (prev.cardType === 'id') return prev
        if (prev.bankKey === detection.bank && prev.bankName === theme.short) return prev
        return {
          ...prev,
          bankKey: detection.bank,
          bankName: theme.short,
          cardType: detection.kind ?? prev.cardType,
        }
      })
    } else if (lastAutoBankRef.current) {
      // 之前是自动识别命中的，现在删改卡号未命中 → 立即清空，防止旧银行残留
      lastAutoBankRef.current = ''
      setDraft((prev) => ({
        ...prev,
        bankKey: 'unknown',
        bankName: '',
      }))
    }
  }, [detection.bank, detection.kind, bankLocked, digits, draft.cardType, open])

  // 本地 BIN 表未命中时，若开启了联网识别，触发混合联网查询（国内公开接口 + Binlist）
  // 证件卡绝不联网查询，避免将身份证/证件号前缀发往外部 BIN 接口。
  useEffect(() => {
    const iin = digits.slice(0, 8)
    if (!open || bankLocked || draft.cardType === 'id' || detection.bank !== 'unknown' || iin.length < 8) {
      setIssuerLoading(false)
      if (iin.length < 8 || draft.cardType === 'id') setIssuerHint('')
      return
    }
    if (!onlineBinLookup) {
      setIssuerLoading(false)
      setIssuerHint('未命中本地表，可手动选择发卡行（联网识别已关闭）')
      return
    }
    // 针对 62/60/95 国内卡，在位数达到 16 时允许用更准确的国内接口再查一次
    const lookupKey = /^(62|60|95)/.test(digits) && digits.length >= 16 ? `cn:${iin}:${digits.length}` : iin
    if (automaticIin.current === lookupKey && draft.bankName) return

    const sequence = ++lookupSequence.current
    const timer = window.setTimeout(() => {
      setIssuerLoading(true)
      setIssuerHint('')
      void lookupIssuer(digits).then((result) => {
        if (sequence !== lookupSequence.current || digits.slice(0, 8) !== result.iin) return
        setIssuerLoading(false)
        if (result.status !== 'found') {
          setIssuerHint(result.message)
          return
        }
        automaticIin.current = lookupKey
        const mappedKey = result.bankKey ?? 'unknown'
        lastAutoBankRef.current = mappedKey === 'unknown' ? `custom:${result.bankName}` : mappedKey
        setIssuerHint(
          result.countryName ? `发卡国家/地区：${result.countryName}` : '',
        )
        setDraft((prev) => ({
          ...prev,
          bankKey: mappedKey,
          bankName: result.bankName,
          cardType: result.cardType ?? prev.cardType,
        }))
      })
    }, 550)

    return () => {
      window.clearTimeout(timer)
      if (sequence === lookupSequence.current) lookupSequence.current += 1
    }
  }, [bankLocked, detection.bank, digits, draft.bankName, draft.cardType, onlineBinLookup, open])

  const set = <K extends keyof CardDraft>(key: K, value: CardDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }))

  const setSecret = <K extends keyof CardDraft['secret']>(
    key: K,
    value: CardDraft['secret'][K],
  ) => setDraft((prev) => ({ ...prev, secret: { ...prev.secret, [key]: value } }))

  const addTag = (raw: string) => {
    const tag = raw.trim()
    if (!tag || draft.tags.includes(tag)) {
      setTagInput('')
      return
    }
    set('tags', [...draft.tags, tag])
    setTagInput('')
    tapLight()
  }

  const changeCardNumber = (value: string) => {
    const nextDigits = normalizeDigits(value)
    const nextIin = nextDigits.slice(0, 8)
    const prevIin = digits.slice(0, 8)
    if (prevIin !== nextIin && !bankLocked) {
      automaticIin.current = ''
      lookupSequence.current += 1
      setIssuerHint('')
      if (lastAutoBankRef.current.startsWith('custom:')) {
        lastAutoBankRef.current = ''
        setDraft((prev) => ({
          ...prev,
          bankKey: 'unknown',
          bankName: '',
          secret: { ...prev.secret, fullNumber: value },
        }))
        return
      }
    }
    setSecret('fullNumber', value)
  }

  const reDetectBank = () => {
    tapLight()
    setBankLocked(false)
    automaticIin.current = ''
    lastAutoBankRef.current = ''
    setIssuerHint('')
    setDraft((prev) => ({
      ...prev,
      bankKey: 'unknown',
      bankName: '',
    }))
  }

  const isDirty = serializeDraft(draft) !== initialSnapshotRef.current

  const requestClose = () => {
    if (bankPickerOpen) {
      setBankPickerOpen(false)
      return
    }
    if (isDirty && !saving) {
      setConfirmDiscard(true)
      return
    }
    onClose()
  }

  const isIdCard = draft.cardType === 'id'
  const cleanIdValue = draft.secret.fullNumber.trim().toUpperCase()
  const canSave =
    (isIdCard ? cleanIdValue.replace(/\s+/g, '').length >= 6 : digits.length >= 6) &&
    draft.nickname.trim().length > 0

  const submit = async () => {
    if (!canSave || saving) return
    setSaving(true)
    try {
      await onSubmit({
        ...draft,
        bankName: draft.bankName.trim() || bankTheme(draft.bankKey).short,
        secret: {
          ...draft.secret,
          fullNumber: isIdCard
            ? cleanIdValue
            : formatCardNumber(digits, detection.network),
        },
      })
      setConfirmDiscard(false)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const luhnHint =
    detection.luhnValid === null
      ? ''
      : detection.luhnValid
        ? '校验通过'
        : '校验位不匹配，请核对卡号（证件卡可忽略）'

  const currentBankTheme = bankTheme(draft.bankKey)
  const displayedBankName =
    draft.bankKey === 'unknown'
      ? draft.bankName.trim() || '选择发卡行'
      : draft.bankName || currentBankTheme.short

  return (
    <>
      <Sheet
        open={open}
        title={editing ? '编辑卡片' : '添加卡片'}
        onClose={requestClose}
        trailing={
          <button
            className="sheet__action"
            onClick={() => void submit()}
            disabled={!canSave || saving}
          >
            {saving ? '保存中' : '保存'}
          </button>
        }
      >
        {confirmDiscard && (
          <div className="form__discard-bar" role="alert">
            <span>有未保存的修改，确定放弃吗？</span>
            <div className="form__discard-actions">
              <button
                type="button"
                className="form__discard-btn"
                onClick={() => setConfirmDiscard(false)}
              >
                继续编辑
              </button>
              <button
                type="button"
                className="form__discard-btn form__discard-btn--danger"
                onClick={() => {
                  setConfirmDiscard(false)
                  onClose()
                }}
              >
                放弃
              </button>
            </div>
          </div>
        )}

        <div className="form__preview">
          <CardFace
            bankKey={draft.bankKey}
            bankName={draft.bankName || currentBankTheme.short}
            nickname={draft.nickname}
            network={detection.network}
            cardType={draft.cardType}
            fullNumber={draft.secret.fullNumber}
            last4={detection.last4}
            holder={draft.secret.holder}
            expiry={draft.secret.expiry}
            cvv={draft.secret.cvv}
            revealed
            colorOverride={draft.colorOverride}
          />
        </div>

        {/* 卡面配色紧贴预览卡下方，实时所见即所得 */}
        <div className="field form__swatches-field">
          <div className="swatches">
            <button
              type="button"
              className={`swatch swatch--auto${!draft.colorOverride ? ' swatch--active' : ''}`}
              onClick={() => {
                tapLight()
                set('colorOverride', undefined)
              }}
              aria-label="使用银行品牌色"
            >
              默认
            </button>
            {SWATCHES.map(({ color, label }) => (
              <button
                type="button"
                key={color}
                className={`swatch${draft.colorOverride === color ? ' swatch--active' : ''}`}
                style={{ background: color }}
                onClick={() => {
                  tapLight()
                  set('colorOverride', color)
                }}
                aria-label={`使用${label}`}
                title={label}
              />
            ))}
          </div>
        </div>

        {onRequestScan && (
          <div className="form__scan-bar">
            <button
              type="button"
              className="form__scan-btn form__scan-btn--primary"
              onClick={() => {
                tapLight()
                onRequestScan(draft.cardType === 'id' ? 'id' : 'front')
              }}
            >
              <FormScanIcon />
              <span>拍照 / 相册识别填入</span>
            </button>
            <button
              type="button"
              className="form__scan-btn"
              onClick={() => {
                tapLight()
                onRequestScan('back')
              }}
            >
              <span>扫背面 CVV</span>
            </button>
          </div>
        )}

        <label className="field">
          <span className="field__label">{isIdCard ? '证件号 / 卡号' : '卡号'}</span>
          <input
            className="field__control field__control--mono"
            inputMode={isIdCard ? 'text' : 'numeric'}
            autoComplete="off"
            placeholder={isIdCard ? '输入证件号或卡号' : '6225 8801 2345 6789'}
            value={isIdCard ? draft.secret.fullNumber : formatCardNumber(digits, detection.network)}
            onChange={(e) => changeCardNumber(e.target.value)}
          />
          <span
            className={`field__hint${
              detection.luhnValid === true
                ? ' field__hint--ok'
                : detection.luhnValid === false
                  ? ' field__hint--warn'
                  : ''
            }`}
          >
            {detection.bank !== 'unknown'
              ? `已识别：${bankTheme(detection.bank).short}${NETWORK_LABEL[detection.network] ? ' · ' + NETWORK_LABEL[detection.network] : ''}${luhnHint ? ' · ' + luhnHint : ''}`
              : issuerLoading
                ? `已识别 ${NETWORK_LABEL[detection.network] || '卡组织未知'} · 正在联网识别发卡行…`
                : draft.bankName
                  ? `已识别：${NETWORK_LABEL[detection.network] || '卡组织未知'} · ${draft.bankName}${luhnHint ? ' · ' + luhnHint : ''}`
                  : issuerHint ||
                    (NETWORK_LABEL[detection.network]
                      ? `已识别卡组织：${NETWORK_LABEL[detection.network]}${luhnHint ? ' · ' + luhnHint : ''}`
                      : luhnHint || '输入卡号后自动识别卡组织与发卡行')}
          </span>
        </label>

        <label className="field">
          <span className="field__label">卡片名称</span>
          <input
            className="field__control"
            placeholder="例如：日常消费卡、工资卡"
            value={draft.nickname}
            onChange={(e) => set('nickname', e.target.value)}
          />
        </label>

        <div className="field">
          <div className="field__label-row">
            <span className="field__label">发卡行</span>
            {bankLocked && digits.length >= 6 && (
              <button type="button" className="field__inline-action" onClick={reDetectBank}>
                重新识别
              </button>
            )}
          </div>
          <button
            type="button"
            className="bank-trigger"
            onClick={() => {
              tapLight()
              setBankPickerOpen(true)
            }}
          >
            <span
              className="bank-trigger__badge"
              style={{
                background: `linear-gradient(145deg, ${currentBankTheme.gradient.join(', ')})`,
              }}
            >
              <BankGlyph
                bankKey={draft.bankKey}
                bankName={draft.bankName || currentBankTheme.short}
                glyph={currentBankTheme.glyph}
                color={currentBankTheme.foreground}
                size={18}
              />
            </span>
            <span
              className={`bank-trigger__name${
                draft.bankKey === 'unknown' && !draft.bankName.trim()
                  ? ' bank-trigger__name--placeholder'
                  : ''
              }`}
            >
              {displayedBankName}
            </span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="m9 6 6 6-6 6"
                stroke="var(--text-tertiary)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          {issuerHint && draft.bankKey === 'unknown' && (
            <span className="field__hint">{issuerHint}</span>
          )}
        </div>

        <div className="field">
          <span className="field__label">卡片类型</span>
          <div className="segmented" role="radiogroup" aria-label="卡片类型">
            {CARD_TYPES.map((t) => {
              const active = draft.cardType === t
              return (
                <button
                  type="button"
                  key={t}
                  role="radio"
                  aria-checked={active}
                  className={`segmented__item${active ? ' segmented__item--active' : ''}`}
                  onClick={() => {
                    tapLight()
                    set('cardType', t)
                  }}
                >
                  {CARD_TYPE_LABEL[t]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="field__row">
          <label className="field">
            <span className="field__label">持卡人</span>
            <input
              className="field__control"
              placeholder="选填"
              value={draft.secret.holder}
              onChange={(e) => setSecret('holder', e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field__label">有效期</span>
            <input
              className="field__control field__control--mono"
              placeholder="MM/YY"
              inputMode="numeric"
              maxLength={5}
              value={draft.secret.expiry}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4)
                const isDeleting = e.target.value.length < draft.secret.expiry.length
                const formatted =
                  digitsOnly.length >= 2 && !(isDeleting && digitsOnly.length === 2)
                    ? digitsOnly.slice(0, 2) + '/' + digitsOnly.slice(2)
                    : digitsOnly
                setSecret('expiry', formatted)
              }}
            />
          </label>
        </div>

        <div className="field__row">
          <label className="field">
            <span className="field__label">安全码 CVV</span>
            <input
              className="field__control field__control--mono"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="选填"
              value={draft.secret.cvv}
              onChange={(e) => setSecret('cvv', e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <label className="field">
            <span className="field__label">预留手机号</span>
            <input
              className="field__control field__control--mono"
              inputMode="tel"
              placeholder="选填"
              value={draft.secret.phone}
              onChange={(e) => setSecret('phone', e.target.value)}
            />
          </label>
        </div>

        <div className="field">
          <span className="field__label">标签</span>
          <div className="tag-editor">
            {draft.tags.map((tag) => (
              <span key={tag} className="tag-chip">
                {tag}
                <button
                  type="button"
                  className="tag-chip__x"
                  aria-label={`移除标签 ${tag}`}
                  onClick={() => set('tags', draft.tags.filter((t) => t !== tag))}
                >
                  ×
                </button>
              </span>
            ))}
            <input
              className="tag-editor__input"
              placeholder={draft.tags.length ? '' : '回车添加'}
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag(tagInput)
                } else if (e.key === 'Backspace' && !tagInput && draft.tags.length) {
                  set('tags', draft.tags.slice(0, -1))
                }
              }}
              onBlur={() => addTag(tagInput)}
            />
          </div>
          {knownTags.filter((t) => !draft.tags.includes(t)).length > 0 && (
            <div className="tag-suggest">
              {knownTags
                .filter((t) => !draft.tags.includes(t))
                .slice(0, 8)
                .map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    className="tag-suggest__item"
                    onClick={() => addTag(tag)}
                  >
                    + {tag}
                  </button>
                ))}
            </div>
          )}
        </div>

        <label className="field">
          <span className="field__label">备注</span>
          <textarea
            className="field__control"
            placeholder="选填，例如用途、开户行网点"
            value={draft.secret.note}
            onChange={(e) => setSecret('note', e.target.value)}
          />
        </label>

        <p className="form__note">
          卡号、持卡人、安全码、手机号与备注均以本机 AES-GCM 加密保存。
        </p>
      </Sheet>

      <BankPickerSheet
        open={bankPickerOpen}
        selectedKey={draft.bankKey as BankKey}
        customName={draft.bankName}
        onClose={() => setBankPickerOpen(false)}
        onSelect={(key, name) => {
          setBankLocked(true)
          lookupSequence.current += 1
          setIssuerLoading(false)
          setIssuerHint('')
          setDraft((prev) => ({
            ...prev,
            bankKey: key,
            bankName: name,
          }))
        }}
      />
    </>
  )
}

function FormScanIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <rect x="7.2" y="9.2" width="9.6" height="5.6" rx="1.3" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )
}

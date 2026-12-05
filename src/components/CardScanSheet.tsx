import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bankTheme, type BankKey } from '../bin/banks'
import { detectCard, formatCardNumber, NETWORK_LABEL, normalizeDigits } from '../bin/detect'
import { CARD_TYPE_LABEL, type CardType } from '../data/types'
import {
  discardCardScan,
  pickCardScanImage,
  recognizeCardScan,
  startCardCameraScan,
} from '../native/bridge'
import { mergeParsedCardScans, parseCardOcr } from '../scan/cardParser'
import { rotateQuadCW, type CropRotation } from '../scan/quadGeometry'
import {
  DEFAULT_CARD_QUAD,
  type CardScanPatch,
  type ParsedCardScan,
  type ScanCaptureSession,
  type ScanQuad,
  type ScanSide,
} from '../scan/types'
import { notifySuccess, tapLight } from '../ui/haptics'
import { CardFace } from './CardFace'
import { QuadCropEditor } from './QuadCropEditor'
import { Sheet } from './ui/Sheet'
import './CardScanSheet.css'

type ScanStep = 'source' | 'crop' | 'recognizing' | 'review'

const FULL_FRAME_QUAD: ScanQuad = [
  { x: 0.02, y: 0.02 },
  { x: 0.98, y: 0.02 },
  { x: 0.98, y: 0.98 },
  { x: 0.02, y: 0.98 },
]

const SIDE_OPTIONS: Array<{ value: ScanSide; label: string; hint: string }> = [
  { value: 'front', label: '银行卡正面', hint: '自动识别卡号、有效期、持卡人与发卡行' },
  { value: 'back', label: '背面安全码', hint: '聚焦签名条与 CVV / CVN2 安全码' },
  { value: 'id', label: '证件卡', hint: '支持身份证、社保卡等编号与姓名提取' },
]

const CARD_TYPES: CardType[] = ['debit', 'credit', 'id', 'other']

interface ReviewDraft {
  cardNumber: string
  bankKey: BankKey
  bankName: string
  cardType: CardType
  nickname: string
  holder: string
  expiry: string
  cvv: string
}

function buildReviewDraft(parsed: ParsedCardScan): ReviewDraft {
  const rawNumber = parsed.cardNumber ?? parsed.idNumber ?? ''
  const detected = detectCard(rawNumber)
  const bankKey: BankKey = parsed.bankKey ?? (detected.bank !== 'unknown' ? detected.bank : 'unknown')
  const bankName =
    parsed.bankName ?? (bankKey !== 'unknown' ? bankTheme(bankKey).short : '')
  const cardType: CardType = parsed.cardType ?? detected.kind ?? 'debit'

  return {
    cardNumber: rawNumber,
    bankKey,
    bankName,
    cardType,
    nickname: parsed.suggestedNickname ?? (bankName ? `${bankName}${CARD_TYPE_LABEL[cardType]}` : ''),
    holder: parsed.holder ?? '',
    expiry: parsed.expiry ?? '',
    cvv: parsed.cvv ?? '',
  }
}

function cloneQuad(quad: ScanQuad): ScanQuad {
  return quad.map((p) => ({ x: p.x, y: p.y })) as ScanQuad
}

export function CardScanSheet({
  open,
  initialSide = 'front',
  screenSecurity = false,
  onRunExternal,
  onClose,
  onApply,
}: {
  open: boolean
  initialSide?: ScanSide
  screenSecurity?: boolean
  onRunExternal: <T>(fn: () => Promise<T>) => Promise<T>
  onClose: () => void
  onApply: (patch: CardScanPatch) => void
}) {
  const [step, setStep] = useState<ScanStep>('source')
  const [side, setSide] = useState<ScanSide>(initialSide)
  const [session, setSession] = useState<ScanCaptureSession | null>(null)
  const [quad, setQuad] = useState<ScanQuad>(cloneQuad(DEFAULT_CARD_QUAD))
  const [rotation, setRotation] = useState<CropRotation>(0)
  const [busyCapture, setBusyCapture] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [parsed, setParsed] = useState<ParsedCardScan | null>(null)
  const [review, setReview] = useState<ReviewDraft>({
    cardNumber: '',
    bankKey: 'unknown',
    bankName: '',
    cardType: 'debit',
    nickname: '',
    holder: '',
    expiry: '',
    cvv: '',
  })
  const [ocrDurationMs, setOcrDurationMs] = useState<number | null>(null)
  const [showRawText, setShowRawText] = useState(false)
  const [previewBack, setPreviewBack] = useState(false)
  /** 正在进行「正面扫完后补扫背面 CVV」的二次合并模式 */
  const [mergingBase, setMergingBase] = useState<ParsedCardScan | null>(null)

  const activeSessionIdRef = useRef<string | null>(null)
  const busyCaptureRef = useRef(false)

  const cleanupActiveSession = useCallback((id?: string | null) => {
    const target = id ?? activeSessionIdRef.current
    if (!target) return
    if (target === activeSessionIdRef.current) {
      activeSessionIdRef.current = null
    }
    if (!target.startsWith('web-')) {
      void discardCardScan(target)
    }
  }, [])

  // 打开时重置会话状态，关闭时确保销毁残留临时图
  useEffect(() => {
    if (open) {
      setStep('source')
      setSide(initialSide)
      setSession(null)
      setQuad(cloneQuad(DEFAULT_CARD_QUAD))
      setRotation(0)
      busyCaptureRef.current = false
      setBusyCapture(false)
      setErrorMsg('')
      setParsed(null)
      setMergingBase(null)
      setOcrDurationMs(null)
      setShowRawText(false)
      setPreviewBack(false)
    } else {
      cleanupActiveSession()
    }
  }, [cleanupActiveSession, initialSide, open])

  // 组件卸载兜底清理
  useEffect(() => () => cleanupActiveSession(), [cleanupActiveSession])

  const enterCropWithResult = useCallback(
    (
      captureSide: ScanSide,
      res: {
        sessionId?: string
        imageDataUrl?: string
        width?: number
        height?: number
        quad?: ScanQuad
        quadDetected?: boolean
        source?: 'camera' | 'gallery'
      },
    ) => {
      if (!res.sessionId || !res.imageDataUrl) {
        setErrorMsg('未获取到有效卡面图片，请重试')
        return
      }
      // 替换前先清理旧的未识别临时图
      cleanupActiveSession()
      activeSessionIdRef.current = res.sessionId

      const initialQuad =
        res.quad && res.quad.length === 4 ? cloneQuad(res.quad) : cloneQuad(DEFAULT_CARD_QUAD)

      setSession({
        sessionId: res.sessionId,
        imageDataUrl: res.imageDataUrl,
        width: res.width || 1280,
        height: res.height || 808,
        quad: initialQuad,
        quadDetected: Boolean(res.quadDetected),
        side: captureSide,
        source: res.source ?? 'camera',
      })
      setQuad(cloneQuad(initialQuad))
      setRotation(0)
      setErrorMsg('')
      setStep('crop')
    },
    [cleanupActiveSession],
  )

  const openGalleryCore = useCallback(
    async (targetSide: ScanSide) => {
      const res = await onRunExternal(() => pickCardScanImage({ side: targetSide }))
      if (res.cancelled) return
      if (res.error) {
        setErrorMsg(res.error)
        return
      }
      enterCropWithResult(targetSide, res)
    },
    [enterCropWithResult, onRunExternal],
  )

  const handlePickGallery = useCallback(
    async (targetSide: ScanSide = side) => {
      if (busyCaptureRef.current) return
      busyCaptureRef.current = true
      setBusyCapture(true)
      setErrorMsg('')
      try {
        await openGalleryCore(targetSide)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '读取相册图片失败')
      } finally {
        busyCaptureRef.current = false
        setBusyCapture(false)
      }
    },
    [openGalleryCore, side],
  )

  const handleStartCamera = useCallback(
    async (targetSide: ScanSide = side) => {
      if (busyCaptureRef.current) return
      busyCaptureRef.current = true
      setBusyCapture(true)
      setErrorMsg('')
      try {
        const res = await onRunExternal(() =>
          startCardCameraScan({
            side: targetSide,
            screenSecurity,
            autoCapture: true,
          }),
        )
        if (res.cancelled) return
        if (res.fallbackToGallery) {
          await openGalleryCore(targetSide)
          return
        }
        if (res.error) {
          setErrorMsg(res.error)
          return
        }
        enterCropWithResult(targetSide, res)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '启动相机扫描失败')
      } finally {
        busyCaptureRef.current = false
        setBusyCapture(false)
      }
    },
    [enterCropWithResult, onRunExternal, openGalleryCore, screenSecurity, side],
  )

  const handleRecognize = useCallback(async () => {
    if (!session) return
    tapLight()
    setStep('recognizing')
    setErrorMsg('')
    try {
      const ocr = await recognizeCardScan({
        sessionId: session.sessionId,
        quad,
        rotation,
        side: session.side,
        keepSession: false,
      })
      // 原生层已在识别完成时阅后即焚销毁临时图
      if (activeSessionIdRef.current === session.sessionId) {
        activeSessionIdRef.current = null
      }

      const fresh = parseCardOcr(ocr, session.side)
      const combined = mergingBase
        ? mergeParsedCardScans(mergingBase, fresh, session.side)
        : fresh

      setParsed(combined)
      setReview((prev) => {
        if (mergingBase) {
          return {
            ...prev,
            cardNumber: prev.cardNumber || combined.cardNumber || combined.idNumber || '',
            bankKey: prev.bankKey !== 'unknown' ? prev.bankKey : (combined.bankKey ?? 'unknown'),
            bankName: prev.bankName || combined.bankName || '',
            cardType: prev.cardType || combined.cardType || 'debit',
            nickname: prev.nickname || combined.suggestedNickname || '',
            holder: prev.holder || combined.holder || '',
            expiry: prev.expiry || combined.expiry || '',
            cvv: combined.cvv || prev.cvv,
          }
        }
        return buildReviewDraft(combined)
      })
      setMergingBase(null)
      setOcrDurationMs(ocr.durationMs)
      setPreviewBack(session.side === 'back' && Boolean(combined.cvv))
      setSession(null)
      notifySuccess()
      setStep('review')
    } catch (err) {
      cleanupActiveSession(session.sessionId)
      setSession(null)
      setErrorMsg(err instanceof Error ? err.message : '离线文字识别失败，请重拍或换一张更清晰的照片')
      setStep('source')
    }
  }, [cleanupActiveSession, mergingBase, quad, rotation, session])

  const handleStartBackScan = (source: 'camera' | 'gallery') => {
    if (parsed) {
      setMergingBase({
        ...parsed,
        cardNumber: review.cardNumber || parsed.cardNumber,
        bankKey: review.bankKey !== 'unknown' ? review.bankKey : parsed.bankKey,
        bankName: review.bankName || parsed.bankName,
        cardType: review.cardType,
        suggestedNickname: review.nickname || parsed.suggestedNickname,
        holder: review.holder || parsed.holder,
        expiry: review.expiry || parsed.expiry,
        cvv: review.cvv || parsed.cvv,
      })
    }
    setSide('back')
    if (source === 'camera') {
      void handleStartCamera('back')
    } else {
      void handlePickGallery('back')
    }
  }

  const handleApply = () => {
    tapLight()
    const cleanDigits = normalizeDigits(review.cardNumber)
    const finalNumber =
      review.cardType === 'id'
        ? review.cardNumber.trim().toUpperCase()
        : cleanDigits
          ? formatCardNumber(cleanDigits, detectCard(cleanDigits).network)
          : review.cardNumber.trim()

    const patch: CardScanPatch = {
      fullNumber: finalNumber || undefined,
      bankKey: review.bankKey !== 'unknown' ? review.bankKey : undefined,
      bankName: review.bankName.trim() || undefined,
      cardType: review.cardType,
      nickname: review.nickname.trim() || undefined,
      holder: review.holder.trim() || undefined,
      expiry: review.expiry.trim() || undefined,
      cvv: review.cvv.replace(/\D/g, '') || undefined,
    }
    notifySuccess()
    onApply(patch)
    onClose()
  }

  const handleRequestClose = () => {
    cleanupActiveSession()
    onClose()
  }

  const reviewDetection = useMemo(() => detectCard(review.cardNumber), [review.cardNumber])
  const previewBankKey =
    review.bankKey !== 'unknown' ? review.bankKey : reviewDetection.bank
  const previewBankTheme = bankTheme(previewBankKey)
  const previewBankName = review.bankName.trim() || previewBankTheme.short

  const hasAnyRecognizedValue = Boolean(
    review.cardNumber.trim() ||
      review.holder.trim() ||
      review.expiry.trim() ||
      review.cvv.trim() ||
      review.bankName.trim(),
  )

  const sheetTitle =
    step === 'crop'
      ? '微调卡片边框'
      : step === 'recognizing'
        ? '正在离线识别'
        : step === 'review'
          ? '核对识别结果'
          : mergingBase
            ? '补扫背面安全码'
            : '拍照入卡'

  return (
    <Sheet
      open={open}
      title={sheetTitle}
      zIndex={62}
      onClose={handleRequestClose}
      leading={
        step === 'crop' ? (
          <button
            type="button"
            className="sheet__action sheet__action--muted"
            onClick={() => {
              cleanupActiveSession()
              setSession(null)
              setStep(mergingBase ? 'review' : 'source')
            }}
          >
            重选
          </button>
        ) : step === 'review' ? (
          <button
            type="button"
            className="sheet__action sheet__action--muted"
            onClick={() => {
              setMergingBase(null)
              setStep('source')
            }}
          >
            重扫
          </button>
        ) : undefined
      }
      trailing={
        step === 'review' ? (
          <button
            type="button"
            className="sheet__action"
            disabled={!hasAnyRecognizedValue}
            onClick={handleApply}
          >
            填入表单
          </button>
        ) : undefined
      }
    >
      {errorMsg && (
        <div className="scan__alert" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="scan__alert-close"
            aria-label="关闭提示"
            onClick={() => setErrorMsg('')}
          >
            ×
          </button>
        </div>
      )}

      {step === 'source' && (
        <div className="scan__source">
          <div className="scan__mode-tabs" role="radiogroup" aria-label="扫描卡片模式">
            {SIDE_OPTIONS.map((opt) => {
              const active = side === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`scan__mode-tab${active ? ' scan__mode-tab--active' : ''}`}
                  onClick={() => {
                    tapLight()
                    setSide(opt.value)
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          <p className="scan__mode-hint">
            {SIDE_OPTIONS.find((o) => o.value === side)?.hint}
          </p>

          <button
            type="button"
            className="scan__entry scan__entry--primary"
            disabled={busyCapture}
            onClick={() => {
              tapLight()
              void handleStartCamera(side)
            }}
          >
            <span className="scan__entry-icon scan__entry-icon--camera">
              <CameraScanIcon />
            </span>
            <span className="scan__entry-body">
              <span className="scan__entry-title">
                {busyCapture ? '正在打开相机…' : '相机实时自动框选'}
              </span>
              <span className="scan__entry-sub">
                自动追踪卡面四边 · 稳定自动抓拍 · 透视拉平
              </span>
            </span>
            <ChevronIcon />
          </button>

          <button
            type="button"
            className="scan__entry"
            disabled={busyCapture}
            onClick={() => {
              tapLight()
              void handlePickGallery(side)
            }}
          >
            <span className="scan__entry-icon scan__entry-icon--gallery">
              <GalleryIcon />
            </span>
            <span className="scan__entry-body">
              <span className="scan__entry-title">从相册选取卡面照片</span>
              <span className="scan__entry-sub">
                导入已有照片自动框选裁切，同样支持离线文字提取
              </span>
            </span>
            <ChevronIcon />
          </button>

          <div className="scan__privacy">
            <ShieldIcon />
            <div>
              <div className="scan__privacy-title">本机离线识别 · 阅后即焚</div>
              <div className="scan__privacy-desc">
                边缘检测、透视校正与中英文 OCR 全部在设备离线完成；识别完成或取消后立即销毁临时图片，仅将文字填入表单。
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 'crop' && session && (
        <div className="scan__crop-wrap">
          <QuadCropEditor
            key={session.sessionId}
            imageDataUrl={session.imageDataUrl}
            naturalWidth={session.width}
            naturalHeight={session.height}
            rotation={rotation}
            quad={quad}
            quadDetected={session.quadDetected}
            onChange={setQuad}
            onRotate={() => {
              setRotation((prev) => ((prev + 90) % 360) as CropRotation)
              setQuad((prev) => rotateQuadCW(prev))
            }}
            onReset={() => {
              setRotation(0)
              setQuad(cloneQuad(session.quad))
            }}
            onFullFrame={() => setQuad(cloneQuad(FULL_FRAME_QUAD))}
          />

          <div className="scan__crop-actions">
            <button
              type="button"
              className="scan__cta"
              onClick={() => void handleRecognize()}
            >
              透视校正并识别文字
            </button>
            <div className="scan__crop-secondary">
              <button
                type="button"
                className="scan__ghost-btn"
                onClick={() => void handleStartCamera(session.side)}
              >
                重新拍照
              </button>
              <button
                type="button"
                className="scan__ghost-btn"
                onClick={() => void handlePickGallery(session.side)}
              >
                更换图片
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'recognizing' && (
        <div className="scan__loading">
          <div className="scan__scanner-frame" aria-hidden="true">
            <div className="scan__scanner-beam" />
            <span className="scan__corner scan__corner--tl" />
            <span className="scan__corner scan__corner--tr" />
            <span className="scan__corner scan__corner--br" />
            <span className="scan__corner scan__corner--bl" />
          </div>
          <div className="scan__loading-title">正在透视校正并提取文字…</div>
          <p className="scan__loading-sub">
            使用本机离线识别引擎处理，完成后自动销毁原图
          </p>
        </div>
      )}

      {step === 'review' && (
        <div className="scan__review">
          <div className="scan__review-preview">
            <CardFace
              bankKey={previewBankKey}
              bankName={previewBankName}
              nickname={review.nickname}
              network={reviewDetection.network}
              cardType={review.cardType}
              fullNumber={review.cardNumber}
              last4={reviewDetection.last4}
              holder={review.holder}
              expiry={review.expiry}
              cvv={review.cvv}
              side={previewBack ? 'back' : 'front'}
              revealed
            />
            {review.cvv && (
              <button
                type="button"
                className="scan__flip-pill"
                onClick={() => {
                  tapLight()
                  setPreviewBack((v) => !v)
                }}
              >
                {previewBack ? '查看正面预览' : '翻转查看背面 CVV'}
              </button>
            )}
          </div>

          <div className="scan__burn-badge">
            <span className="scan__burn-dot" />
            <span>
              原图已销毁
              {ocrDurationMs != null ? ` · 离线识别耗时 ${ocrDurationMs}ms` : ''}
            </span>
          </div>

          {parsed && parsed.warnings.length > 0 && (
            <div className="scan__warnings">
              {parsed.warnings.map((w, i) => (
                <div key={i} className="scan__warning-item">
                  • {w}
                </div>
              ))}
            </div>
          )}

          <div className="scan__fields">
            <label className="field">
              <div className="field__label-row">
                <span className="field__label">
                  {review.cardType === 'id' ? '证件号 / 卡号' : '卡号'}
                </span>
                {review.cardType !== 'id' && reviewDetection.luhnValid !== null && (
                  <span
                    className={`scan__pill${
                      reviewDetection.luhnValid ? ' scan__pill--ok' : ' scan__pill--warn'
                    }`}
                  >
                    {reviewDetection.luhnValid ? 'Luhn 校验通过' : '请核对卡号'}
                  </span>
                )}
              </div>
              <input
                className="field__control field__control--mono"
                inputMode={review.cardType === 'id' ? 'text' : 'numeric'}
                placeholder="未识别到卡号，可手动补充"
                value={
                  review.cardType === 'id'
                    ? review.cardNumber
                    : formatCardNumber(
                        normalizeDigits(review.cardNumber),
                        reviewDetection.network,
                      )
                }
                onChange={(e) => {
                  const val = e.target.value
                  const nextDetect = detectCard(val)
                  setReview((prev) => ({
                    ...prev,
                    cardNumber: val,
                    bankKey:
                      nextDetect.bank !== 'unknown' ? nextDetect.bank : prev.bankKey,
                    bankName:
                      nextDetect.bank !== 'unknown'
                        ? bankTheme(nextDetect.bank).short
                        : prev.bankName,
                    cardType: nextDetect.kind ?? prev.cardType,
                  }))
                }}
              />
              {NETWORK_LABEL[reviewDetection.network] && review.cardType !== 'id' && (
                <span className="field__hint field__hint--ok">
                  卡组织：{NETWORK_LABEL[reviewDetection.network]}
                </span>
              )}
            </label>

            <div className="field__row">
              <label className="field">
                <span className="field__label">发卡行 / 机构</span>
                <input
                  className="field__control"
                  placeholder="自动匹配或手填"
                  value={review.bankName}
                  onChange={(e) =>
                    setReview((prev) => ({ ...prev, bankName: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field__label">卡片名称</span>
                <input
                  className="field__control"
                  placeholder="例如：招商信用卡"
                  value={review.nickname}
                  onChange={(e) =>
                    setReview((prev) => ({ ...prev, nickname: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="field">
              <span className="field__label">卡片类型</span>
              <div className="segmented" role="radiogroup" aria-label="识别卡片类型">
                {CARD_TYPES.map((t) => {
                  const active = review.cardType === t
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`segmented__item${active ? ' segmented__item--active' : ''}`}
                      onClick={() => {
                        tapLight()
                        setReview((prev) => ({ ...prev, cardType: t }))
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
                  value={review.holder}
                  onChange={(e) =>
                    setReview((prev) => ({ ...prev, holder: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field__label">有效期</span>
                <input
                  className="field__control field__control--mono"
                  placeholder="MM/YY"
                  maxLength={5}
                  value={review.expiry}
                  onChange={(e) =>
                    setReview((prev) => ({ ...prev, expiry: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="scan__cvv-row">
              <label className="field scan__cvv-field">
                <span className="field__label">背面安全码 CVV</span>
                <input
                  className="field__control field__control--mono"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="选填（可补扫背面）"
                  value={review.cvv}
                  onChange={(e) =>
                    setReview((prev) => ({
                      ...prev,
                      cvv: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                />
              </label>
              <div className="scan__back-actions">
                <button
                  type="button"
                  className="scan__back-btn"
                  onClick={() => handleStartBackScan('camera')}
                >
                  拍背面 CVV
                </button>
                <button
                  type="button"
                  className="scan__back-btn scan__back-btn--subtle"
                  onClick={() => handleStartBackScan('gallery')}
                >
                  相册补扫
                </button>
              </div>
            </div>
          </div>

          {parsed?.rawText && (
            <div className="scan__raw">
              <button
                type="button"
                className="scan__raw-toggle"
                onClick={() => setShowRawText((v) => !v)}
              >
                <span>查看识别原文</span>
                <span>{showRawText ? '收起' : '展开'}</span>
              </button>
              {showRawText && <pre className="scan__raw-pre">{parsed.rawText}</pre>}
            </div>
          )}

          <button
            type="button"
            className="scan__cta"
            disabled={!hasAnyRecognizedValue}
            onClick={handleApply}
          >
            确认并填入表单
          </button>
        </div>
      )}
    </Sheet>
  )
}

function CameraScanIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <rect
        x="7"
        y="9"
        width="10"
        height="6"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  )
}

function GalleryIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="3.5"
        y="4.5"
        width="17"
        height="15"
        rx="2.8"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="9" cy="9.5" r="1.6" fill="currentColor" />
      <path
        d="m5.5 17 4.4-4.2a1.3 1.3 0 0 1 1.8 0l2.4 2.3 1.8-1.7a1.3 1.3 0 0 1 1.8 0l2.8 2.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ShieldIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3 5 6v6c0 4.6 3 8.1 7 9 4-.9 7-4.4 7-9V6l-7-3Z"
        stroke="var(--success)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="m9.2 12.2 2 2 3.8-4.2"
        stroke="var(--success)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m9 6 6 6-6 6"
        stroke="var(--text-tertiary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

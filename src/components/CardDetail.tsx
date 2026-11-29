import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cardAccentColor } from '../bin/banks'
import { formatCardNumber, NETWORK_LABEL, normalizeDigits } from '../bin/detect'
import { CARD_TYPE_LABEL, type Card } from '../data/types'
import { readClipboard, writeClipboard } from '../ui/clipboard'
import { notifySuccess, tapLight, tapMedium } from '../ui/haptics'
import {
  EASE_APPLE,
  REDUCED,
  SPRING_CARD_EXTRACT,
  SPRING_FLIP,
  SPRING_SNAPPY,
  SPRING_TILT,
  TRANSITION_STAGGER,
} from '../ui/motion'
import { CardFace } from './CardFace'
import { useToast } from './ui/Toast'
import './CardDetail.css'

const CLIPBOARD_CLEAR_MS = 30_000

export interface CardOriginRect {
  top: number
  left: number
  width: number
  height: number
}

export function CardDetail({
  card,
  originRect,
  isTop = false,
  revealByDefault = true,
  onClose,
  onEdit,
  onDelete,
  onPinTop,
}: {
  card: Card | null
  /** 被点击卡片的原始屏幕坐标，用于纯 GPU 原位抽出动画 */
  originRect?: CardOriginRect | null
  isTop?: boolean
  revealByDefault?: boolean
  onClose: () => void
  onEdit: (card: Card) => void
  onDelete: (card: Card) => Promise<void>
  onPinTop?: (card: Card) => Promise<void>
}) {
  const reduced = useReducedMotion()
  const toast = useToast()
  const [revealed, setRevealed] = useState(revealByDefault)
  const [flipped, setFlipped] = useState(false)
  const [sheenTick, setSheenTick] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copiedValue = useRef<string | null>(null)
  const draggingRef = useRef(false)
  const cardSlotRef = useRef<HTMLDivElement>(null)

  // 原位抽出：纯 GPU 坐标差（x, y, scale），零重排、不与 3D 翻面冲突
  const [entryDelta, setEntryDelta] = useState<{
    x: number
    y: number
    scale: number
  } | null>(null)

  // 手势下拉跟手联动（全部运行在 GPU 合成层，0 React re-render）
  const dragY = useMotionValue(0)
  const dragScale = useTransform(dragY, [0, 260], [1, 0.91])
  const chromeOpacity = useTransform(dragY, [0, 140], [1, 0])
  const chromeShiftY = useTransform(dragY, [0, 140], [0, 24])
  const scrimOpacity = useTransform(dragY, [0, 280], [1, 0.16])

  // 轻触卡面微倾（±4.2°）与动态高光跟随
  const rawTiltX = useMotionValue(0)
  const rawTiltY = useMotionValue(0)
  const tiltX = useSpring(rawTiltX, SPRING_TILT)
  const tiltY = useSpring(rawTiltY, SPRING_TILT)
  const glareX = useMotionValue(50)
  const glareY = useMotionValue(25)
  const glareOpacity = useSpring(0, { stiffness: 260, damping: 28 })

  const glareBg = useTransform(
    [glareX, glareY],
    ([gx, gy]) =>
      `radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 38%, transparent 68%)`,
  )

  useEffect(() => {
    setRevealed(revealByDefault)
    setFlipped(false)
    setSheenTick(0)
    setConfirmDelete(false)
    dragY.set(0)
    rawTiltX.set(0)
    rawTiltY.set(0)
    glareOpacity.set(0)
  }, [card?.id, revealByDefault, dragY, rawTiltX, rawTiltY, glareOpacity])

  const cardId = card?.id ?? null

  // 计算点击卡片与详情展示位的几何偏移，首帧从原位丝滑抽出
  useLayoutEffect(() => {
    if (!cardId || reduced || !originRect || !cardSlotRef.current) {
      setEntryDelta(null)
      return
    }
    const target = cardSlotRef.current.getBoundingClientRect()
    if (target.width <= 0) {
      setEntryDelta(null)
      return
    }
    const dx =
      originRect.left + originRect.width / 2 - (target.left + target.width / 2)
    const dy =
      originRect.top + originRect.height / 2 - (target.top + target.height / 2)
    const scale = Math.max(0.65, Math.min(1.05, originRect.width / target.width))
    setEntryDelta({ x: dx, y: dy, scale })
  }, [cardId, originRect, reduced])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    if (card) window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, onClose])

  const clearOwnedClipboard = async () => {
    const owned = copiedValue.current
    if (!owned) return
    copiedValue.current = null
    if (clearTimer.current) {
      clearTimeout(clearTimer.current)
      clearTimer.current = null
    }
    const cur = await readClipboard()
    if (cur === owned) await writeClipboard('').catch(() => undefined)
  }

  useEffect(() => {
    if (!card) void clearOwnedClipboard()
  }, [card])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void clearOwnedClipboard()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      void clearOwnedClipboard()
    }
  }, [])

  const copyField = async (label: string, value: string) => {
    if (!value) return
    try {
      await writeClipboard(value)
      copiedValue.current = value
      notifySuccess()
      toast(`已复制${label}，${CLIPBOARD_CLEAR_MS / 1000} 秒后自动清空`)
      if (clearTimer.current) clearTimeout(clearTimer.current)
      clearTimer.current = setTimeout(() => {
        void clearOwnedClipboard()
      }, CLIPBOARD_CLEAR_MS)
    } catch {
      toast(`复制失败，请手动选择${label}`)
    }
  }

  const copyNumber = () =>
    card ? copyField('卡号', normalizeDigits(card.secret.fullNumber)) : Promise.resolve()

  const toggleFlip = () => {
    if (draggingRef.current) return
    tapMedium()
    setFlipped((v) => !v)
    setSheenTick((n) => n + 1)
  }

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || draggingRef.current) return
    if (e.pointerType === 'touch' && e.buttons === 0) return
    const el = cardSlotRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    rawTiltX.set((0.5 - py) * 8.4)
    rawTiltY.set((px - 0.5) * 8.4)
    glareX.set(Math.round(px * 100))
    glareY.set(Math.round(py * 100))
    glareOpacity.set(1)
  }

  const resetCardTilt = () => {
    rawTiltX.set(0)
    rawTiltY.set(0)
    glareOpacity.set(0)
  }

  const accentGlow = card ? cardAccentColor(card.bankKey, card.colorOverride) : '#0a84ff'

  return (
    <AnimatePresence>
      {card && (
        <>
          <motion.div
            className="detail__scrim"
            style={{ opacity: reduced ? 1 : scrimOpacity }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE_APPLE }}
            onClick={onClose}
          >
            <motion.div
              className="detail__ambient"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.42, ease: EASE_APPLE }}
              style={{
                background: `radial-gradient(88% 48% at 50% 17%, ${accentGlow}4d, transparent 74%)`,
              }}
            />
          </motion.div>

          <motion.div
            className="detail"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduced ? REDUCED : { duration: 0.22, ease: EASE_APPLE }}
            role="dialog"
            aria-modal="true"
            aria-label={`${card.bankName} ${card.nickname}`}
          >
            <motion.div
              className="detail__bar"
              style={{ opacity: reduced ? 1 : chromeOpacity }}
              initial={reduced ? undefined : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={reduced ? REDUCED : { duration: 0.24, ease: EASE_APPLE }}
            >
              <button className="detail__bar-btn" onClick={onClose}>
                完成
              </button>
              <button className="detail__bar-btn" onClick={() => onEdit(card)}>
                编辑
              </button>
            </motion.div>

            {/* 纯 GPU 原位抽出 + 下拉全手势联动 */}
            <motion.div
              ref={cardSlotRef}
              className="detail__card"
              style={{
                y: reduced ? 0 : dragY,
                scale: reduced ? 1 : dragScale,
              }}
              initial={
                reduced
                  ? { opacity: 0 }
                  : entryDelta
                    ? {
                        x: entryDelta.x,
                        y: entryDelta.y,
                        scale: entryDelta.scale,
                        opacity: 0.9,
                      }
                    : { y: 36, scale: 0.93, opacity: 0 }
              }
              animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              exit={
                reduced
                  ? { opacity: 0 }
                  : { y: 48, scale: 0.92, opacity: 0 }
              }
              transition={reduced ? REDUCED : SPRING_CARD_EXTRACT}
              drag={reduced ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.06, bottom: 0.58 }}
              dragSnapToOrigin
              onDragStart={() => {
                draggingRef.current = true
                resetCardTilt()
              }}
              onDragEnd={(_, info) => {
                setTimeout(() => {
                  draggingRef.current = false
                }, 60)
                if (info.offset.y > 115 || info.velocity.y > 750) {
                  tapLight()
                  onClose()
                }
              }}
              onPointerDown={handleCardPointerMove}
              onPointerMove={handleCardPointerMove}
              onPointerUp={resetCardTilt}
              onPointerCancel={resetCardTilt}
              onPointerLeave={resetCardTilt}
              onClick={toggleFlip}
            >
              {/* 轻触微倾舞台 + 翻面瞬时抬升 */}
              <motion.div
                className="detail__card-stage"
                style={
                  reduced
                    ? undefined
                    : {
                        perspective: 1400,
                        rotateX: tiltX,
                        rotateY: tiltY,
                        transformStyle: 'preserve-3d',
                      }
                }
                animate={
                  sheenTick > 0 && !reduced
                    ? { scale: [1, 1.036, 1] }
                    : { scale: 1 }
                }
                key={`lift-${sheenTick}`}
                transition={{ duration: 0.48, ease: EASE_APPLE }}
              >
                <motion.div
                  animate={{ rotateY: flipped ? 180 : 0 }}
                  transition={reduced ? REDUCED : SPRING_FLIP}
                  style={{ transformStyle: 'preserve-3d', position: 'relative' }}
                >
                  <div className="detail__card-side" aria-hidden={flipped}>
                    <CardFace
                      bankKey={card.bankKey}
                      bankName={card.bankName}
                      nickname={card.nickname}
                      network={card.network}
                      cardType={card.cardType}
                      fullNumber={card.secret.fullNumber}
                      last4={card.last4}
                      holder={card.secret.holder}
                      expiry={card.secret.expiry}
                      revealed={revealed}
                      side="front"
                      colorOverride={card.colorOverride}
                      onCopyField={(label, value) => void copyField(label, value)}
                    />
                    {/* 轻触跟随高光 */}
                    {!reduced && (
                      <motion.div
                        className="detail__glare"
                        style={{ background: glareBg, opacity: glareOpacity }}
                        aria-hidden="true"
                      />
                    )}
                    {/* 翻面金属扫光 */}
                    {sheenTick > 0 && !reduced && !flipped && (
                      <span
                        key={`sheen-f-${sheenTick}`}
                        className="detail__sheen"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div
                    className="detail__card-side detail__card-side--back"
                    aria-hidden={!flipped}
                  >
                    <CardFace
                      bankKey={card.bankKey}
                      bankName={card.bankName}
                      nickname={card.nickname}
                      network={card.network}
                      cardType={card.cardType}
                      fullNumber={card.secret.fullNumber}
                      last4={card.last4}
                      holder={card.secret.holder}
                      expiry={card.secret.expiry}
                      cvv={card.secret.cvv}
                      revealed={revealed}
                      side="back"
                      colorOverride={card.colorOverride}
                      onCopyField={(label, value) => void copyField(label, value)}
                    />
                    {!reduced && (
                      <motion.div
                        className="detail__glare"
                        style={{ background: glareBg, opacity: glareOpacity }}
                        aria-hidden="true"
                      />
                    )}
                    {sheenTick > 0 && !reduced && flipped && (
                      <span
                        key={`sheen-b-${sheenTick}`}
                        className="detail__sheen"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </motion.div>
              </motion.div>

              <motion.p
                className="detail__card-tip"
                style={{ opacity: reduced ? 1 : chromeOpacity }}
                initial={reduced ? undefined : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.28, delay: 0.12 }}
              >
                {flipped
                  ? '轻点卡面翻回正面 · 点安全码或卡号即可复制'
                  : revealed
                    ? '轻点卡面翻看背面 CVV · 点卡面文字即可复制'
                    : '轻点卡面翻看背面'}
              </motion.p>
            </motion.div>

            {/* 下方操作栏与明细表：错落入场 + 随卡片下拉实时淡出 */}
            <motion.div
              className="detail__chrome"
              style={
                reduced
                  ? undefined
                  : { opacity: chromeOpacity, y: chromeShiftY }
              }
            >
              <motion.div
                className="detail__actions"
                initial={reduced ? undefined : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: 12 }}
                transition={
                  reduced ? REDUCED : { ...TRANSITION_STAGGER, delay: 0.06 }
                }
              >
                <motion.button
                  className={`action-btn${revealed ? ' action-btn--active' : ''}`}
                  onClick={() => {
                    tapLight()
                    setRevealed((v) => !v)
                  }}
                  whileTap={reduced ? undefined : { scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                >
                  <EyeIcon open={revealed} />
                  {revealed ? '隐藏明文' : '显示明文'}
                </motion.button>
                <motion.button
                  className={`action-btn${flipped ? ' action-btn--active' : ''}`}
                  onClick={toggleFlip}
                  whileTap={reduced ? undefined : { scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                >
                  <FlipIcon />
                  {flipped ? '看正面' : '看背面'}
                </motion.button>
                <motion.button
                  className="action-btn"
                  onClick={() => void copyNumber()}
                  whileTap={reduced ? undefined : { scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                >
                  <CopyIcon />
                  复制卡号
                </motion.button>
                {onPinTop && (
                  <motion.button
                    className={`action-btn${isTop ? ' action-btn--muted' : ''}`}
                    disabled={isTop}
                    onClick={() => {
                      tapLight()
                      void onPinTop(card)
                    }}
                    whileTap={reduced || isTop ? undefined : { scale: 0.95 }}
                    transition={SPRING_SNAPPY}
                  >
                    <PinIcon />
                    {isTop ? '已置顶' : '置顶'}
                  </motion.button>
                )}
              </motion.div>

              <motion.div
                className="detail__rows"
                initial={reduced ? undefined : { opacity: 0, y: 22 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: 16 }}
                transition={
                  reduced ? REDUCED : { ...TRANSITION_STAGGER, delay: 0.11 }
                }
              >
                <Row label="卡号" onCopy={() => void copyNumber()}>
                  <span
                    className={`detail__row-value detail__row-value--mono${revealed ? ' selectable' : ''}`}
                  >
                    {revealed
                      ? formatCardNumber(
                          normalizeDigits(card.secret.fullNumber),
                          card.network,
                        )
                      : `•••• ${card.last4}`}
                  </span>
                </Row>
                <Row
                  label="发卡行"
                  onCopy={() => void copyField('发卡行', card.bankName)}
                >
                  {card.bankName}
                </Row>
                <Row label="卡片类型">{CARD_TYPE_LABEL[card.cardType]}</Row>
                {NETWORK_LABEL[card.network] && (
                  <Row label="卡组织">{NETWORK_LABEL[card.network]}</Row>
                )}
                {card.secret.holder && (
                  <Row
                    label="持卡人"
                    onCopy={() => void copyField('持卡人', card.secret.holder)}
                  >
                    {card.secret.holder}
                  </Row>
                )}
                {card.secret.expiry && (
                  <Row
                    label="有效期"
                    onCopy={() => void copyField('有效期', card.secret.expiry)}
                  >
                    <span className="detail__row-value detail__row-value--mono">
                      {card.secret.expiry}
                    </span>
                  </Row>
                )}
                {card.secret.cvv && (
                  <Row
                    label="安全码"
                    onCopy={() => void copyField('安全码', card.secret.cvv)}
                  >
                    <span className="detail__row-value detail__row-value--mono">
                      {revealed ? card.secret.cvv : '•••'}
                    </span>
                  </Row>
                )}
                {card.secret.phone && (
                  <Row
                    label="预留手机"
                    onCopy={() => void copyField('预留手机', card.secret.phone)}
                  >
                    <span className="detail__row-value detail__row-value--mono">
                      {revealed
                        ? card.secret.phone
                        : card.secret.phone.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2')}
                    </span>
                  </Row>
                )}
                {card.tags.length > 0 && (
                  <Row label="标签">
                    <div className="detail__tags">
                      {card.tags.map((tag) => (
                        <span key={tag} className="detail__tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </Row>
                )}
                {card.secret.note && (
                  <Row
                    label="备注"
                    onCopy={() => void copyField('备注', card.secret.note)}
                  >
                    {card.secret.note}
                  </Row>
                )}
              </motion.div>

              <motion.div
                className="detail__danger-zone"
                initial={reduced ? undefined : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.28, delay: 0.16 }}
              >
                {confirmDelete ? (
                  <>
                    <p className="detail__delete-hint">
                      删除后无法恢复，确定要删除「{card.nickname}」吗？
                    </p>
                    <button
                      className="detail__delete"
                      onClick={() => {
                        void onDelete(card)
                      }}
                    >
                      确认删除
                    </button>
                    <button
                      className="detail__bar-btn"
                      style={{ marginTop: 8 }}
                      onClick={() => setConfirmDelete(false)}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <button
                    className="detail__delete"
                    onClick={() => {
                      tapLight()
                      setConfirmDelete(true)
                    }}
                  >
                    删除这张卡
                  </button>
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function Row({
  label,
  onCopy,
  children,
}: {
  label: string
  onCopy?: () => void
  children: React.ReactNode
}) {
  if (onCopy) {
    return (
      <button
        type="button"
        className="detail__row detail__row--copyable"
        onClick={onCopy}
        aria-label={`复制${label}`}
      >
        <span className="detail__row-label">{label}</span>
        <span className="detail__row-right">
          {typeof children === 'string' ? (
            <span className="detail__row-value">{children}</span>
          ) : (
            children
          )}
          <MiniCopyIcon />
        </span>
      </button>
    )
  }

  return (
    <div className="detail__row">
      <span className="detail__row-label">{label}</span>
      {typeof children === 'string' ? (
        <span className="detail__row-value">{children}</span>
      ) : (
        children
      )}
    </div>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
      {!open && <path d="M4 20 20 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
    </svg>
  )
}

function FlipIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M15.5 5.5A2 2 0 0 0 13.5 3.5h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function PinIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 19V6M6.5 11.5 12 6l5.5 5.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M5 4h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function MiniCopyIcon() {
  return (
    <svg
      className="detail__mini-copy"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M15 6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  )
}

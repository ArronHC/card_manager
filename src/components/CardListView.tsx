import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { bankTheme } from '../bin/banks'
import { normalizeDigits } from '../bin/detect'
import { CARD_TYPE_LABEL, type Card } from '../data/types'
import { readClipboard, writeClipboard } from '../ui/clipboard'
import { notifySuccess, tapLight } from '../ui/haptics'
import { EASE_APPLE, REDUCED, SPRING_SNAPPY } from '../ui/motion'
import { BankGlyph } from './BankGlyph'
import type { CardOriginRect } from './CardDetail'
import { useToast } from './ui/Toast'
import './CardListView.css'

const CLIPBOARD_CLEAR_MS = 30_000

export function CardListView({
  cards,
  filtering,
  onSelect,
  onClearFilters,
  onOpenImport,
}: {
  cards: Card[]
  filtering: boolean
  onSelect: (card: Card, origin?: CardOriginRect) => void
  onClearFilters?: () => void
  onOpenImport?: () => void
}) {
  const reduced = useReducedMotion()
  const toast = useToast()
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copiedValue = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      if (clearTimer.current) clearTimeout(clearTimer.current)
    }
  }, [])

  const quickCopy = async (e: React.MouseEvent, card: Card) => {
    e.stopPropagation()
    const digits = normalizeDigits(card.secret.fullNumber)
    if (!digits) return
    try {
      await writeClipboard(digits)
      copiedValue.current = digits
      notifySuccess()
      toast(`已复制「${card.nickname}」卡号，30 秒后自动清空`)
      if (clearTimer.current) clearTimeout(clearTimer.current)
      clearTimer.current = setTimeout(async () => {
        const owned = copiedValue.current
        if (!owned) return
        copiedValue.current = null
        const cur = await readClipboard()
        if (cur === owned) await writeClipboard('').catch(() => undefined)
      }, CLIPBOARD_CLEAR_MS)
    } catch {
      toast('复制失败')
    }
  }

  if (cards.length === 0) {
    return (
      <div className="list-view">
        <div className="stack__empty">
          <div className="stack__empty-title">
            {filtering ? '没有匹配的卡片' : '还没有卡片'}
          </div>
          <div className="stack__empty-text">
            {filtering
              ? '试试更换关键词，或清空当前的筛选条件。'
              : '点右下角的 + 添加第一张卡，或直接从加密备份导入。'}
          </div>
          {filtering && onClearFilters && (
            <button type="button" className="stack__empty-btn" onClick={onClearFilters}>
              清空筛选
            </button>
          )}
          {!filtering && onOpenImport && (
            <button type="button" className="stack__empty-btn" onClick={onOpenImport}>
              从加密备份导入 (.cmvault)
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="list-view">
      <div className="list-view__inner">
        <AnimatePresence initial={false}>
          {cards.map((card, index) => {
            const theme = bankTheme(card.bankKey)
            const bg = card.colorOverride
              ? card.colorOverride
              : `linear-gradient(145deg, ${theme.gradient.join(', ')})`
            return (
              <motion.div
                key={card.id}
                layout="position"
                className="list-row"
                role="button"
                tabIndex={0}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                transition={
                  reduced
                    ? REDUCED
                    : {
                        duration: 0.28,
                        ease: EASE_APPLE,
                        delay: Math.min(index * 0.02, 0.12),
                      }
                }
                whileTap={reduced ? undefined : { scale: 0.985 }}
                onClick={(e) => {
                  tapLight()
                  const rect = e.currentTarget.getBoundingClientRect()
                  onSelect(card, {
                    top: rect.top,
                    left: rect.left,
                    width: rect.width,
                    height: rect.height,
                  })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect(card)
                  }
                }}
              >
                <span className="list-row__badge" style={{ background: bg }}>
                  <BankGlyph
                    bankKey={card.bankKey}
                    bankName={card.bankName}
                    glyph={theme.glyph}
                    color={card.colorOverride ? '#ffffff' : theme.foreground}
                    size={20}
                  />
                </span>
                <div className="list-row__body">
                  <div className="list-row__top">
                    <span className="list-row__name">{card.nickname}</span>
                    <span className="list-row__type">{CARD_TYPE_LABEL[card.cardType]}</span>
                  </div>
                  <div className="list-row__sub">
                    <span>{card.bankName}</span>
                    {card.last4 && (
                      <span className="list-row__last4">•••• {card.last4}</span>
                    )}
                  </div>
                </div>
                <motion.button
                  type="button"
                  className="list-row__copy"
                  aria-label={`复制 ${card.nickname} 卡号`}
                  title="一键复制卡号"
                  whileTap={reduced ? undefined : { scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  onClick={(e) => void quickCopy(e, card)}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                    <path
                      d="M15.5 5.5A2 2 0 0 0 13.5 3.5h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                  </svg>
                </motion.button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { Card } from '../data/types'
import { tapLight } from '../ui/haptics'
import { EASE_APPLE, REDUCED, SPRING_SNAPPY } from '../ui/motion'
import type { CardOriginRect } from './CardDetail'
import { CardFace } from './CardFace'
import './WalletStack.css'

/** 基础卡片露出高度 */
const DEFAULT_PEEK = 64

export function WalletStack({
  cards,
  filtering = false,
  onSelect,
  onClearFilters,
  onOpenImport,
}: {
  cards: Card[]
  filtering?: boolean
  onSelect: (card: Card, origin?: CardOriginRect) => void
  onClearFilters?: () => void
  onOpenImport?: () => void
}) {
  const reduced = useReducedMotion()
  const innerRef = useRef<HTMLDivElement>(null)
  const [cardHeight, setCardHeight] = useState(0)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  useEffect(() => {
    const el = innerRef.current
    if (!el) return
    const measure = () => setCardHeight(el.clientWidth / 1.586)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (cards.length === 0) {
    return (
      <div className="stack">
        <div className="stack__empty">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect
              x="2.5"
              y="6"
              width="19"
              height="13"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path d="M2.5 10.5h19" stroke="currentColor" strokeWidth="1.5" />
          </svg>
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

  const peek = cards.length > 7 ? 56 : DEFAULT_PEEK
  const stackHeight = (cards.length - 1) * peek + cardHeight + 48

  return (
    <div className="stack" onPointerLeave={() => setHoveredIndex(null)}>
      <div
        className="stack__inner"
        ref={innerRef}
        style={{ height: stackHeight || undefined }}
      >
        <AnimatePresence initial={false}>
          {cards.map((card, index) => {
            let targetY = index * peek
            let targetScale = 1

            if (hoveredIndex !== null) {
              if (index === hoveredIndex) {
                targetY -= 10
                targetScale = 1.015
              } else if (index > hoveredIndex) {
                targetY += 26
              } else {
                targetY -= 4
              }
            }

            return (
              <motion.div
                key={card.id}
                className="stack__item"
                style={{ zIndex: index, top: 0 }}
                initial={
                  reduced
                    ? { opacity: 0, y: index * peek }
                    : { opacity: 0, y: index * peek + 28, scale: 0.96 }
                }
                animate={{
                  opacity: 1,
                  y: targetY,
                  scale: targetScale,
                }}
                exit={
                  reduced
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.94, y: targetY - 10 }
                }
                transition={
                  reduced
                    ? REDUCED
                    : {
                        duration: 0.34,
                        ease: EASE_APPLE,
                        delay: hoveredIndex === null ? Math.min(index * 0.025, 0.16) : 0,
                      }
                }
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setHoveredIndex(index)
                }}
                onFocus={() => setHoveredIndex(index)}
                onBlur={() => setHoveredIndex(null)}
                onClick={(e) => {
                  setHoveredIndex(null)
                  tapLight()
                  const rect = e.currentTarget.getBoundingClientRect()
                  onSelect(card, {
                    top: rect.top,
                    left: rect.left,
                    width: rect.width,
                    height: rect.height,
                  })
                }}
                role="button"
                tabIndex={0}
                aria-label={`${card.bankName} ${card.nickname} 尾号 ${card.last4}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    const rect = e.currentTarget.getBoundingClientRect()
                    onSelect(card, {
                      top: rect.top,
                      left: rect.left,
                      width: rect.width,
                      height: rect.height,
                    })
                  }
                }}
              >
                <motion.div
                  className="stack__card-wrapper"
                  whileTap={reduced ? undefined : { scale: 0.98 }}
                  transition={SPRING_SNAPPY}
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
                    showLast4InHeader={index < cards.length - 1}
                    colorOverride={card.colorOverride}
                  />
                </motion.div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}

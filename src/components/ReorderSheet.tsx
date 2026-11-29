import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { bankTheme } from '../bin/banks'
import type { Card } from '../data/types'
import { tapLight } from '../ui/haptics'
import { REDUCED, SPRING_SNAPPY } from '../ui/motion'
import { BankGlyph } from './BankGlyph'
import { Sheet } from './ui/Sheet'
import './ReorderSheet.css'

export function ReorderSheet({
  open,
  cards,
  onSaveOrder,
  onClose,
}: {
  open: boolean
  cards: Card[]
  onSaveOrder: (ordered: Card[]) => Promise<void>
  onClose: () => void
}) {
  const reduced = useReducedMotion()
  const [items, setItems] = useState<Card[]>(cards)
  const [saving, setSaving] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragOffsetY, setDragOffsetY] = useState(0)

  const listRef = useRef<HTMLUListElement>(null)
  const dragStateRef = useRef<{
    id: string
    pointerId: number
    anchorY: number
    stride: number
  } | null>(null)

  useEffect(() => {
    if (open) {
      setItems(cards)
      setDragId(null)
      setDragOffsetY(0)
      dragStateRef.current = null
    }
  }, [open, cards])

  const moveTo = (index: number, target: 'top' | 'bottom') => {
    if (target === 'top' && index === 0) return
    if (target === 'bottom' && index === items.length - 1) return
    tapLight()
    setItems((prev) => {
      const copy = [...prev]
      const [moved] = copy.splice(index, 1)
      if (target === 'top') copy.unshift(moved)
      else copy.push(moved)
      return copy
    })
  }

  const measureStride = () => {
    const list = listRef.current
    if (!list) return 68
    const children = list.children
    if (children.length >= 2) {
      const a = children[0].getBoundingClientRect()
      const b = children[1].getBoundingClientRect()
      if (b.top > a.top) return b.top - a.top
    }
    if (children.length >= 1) {
      return children[0].getBoundingClientRect().height + 8
    }
    return 68
  }

  const startHandleDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    id: string,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    tapLight()
    const stride = measureStride()
    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      anchorY: e.clientY,
      stride,
    }
    setDragId(id)
    setDragOffsetY(0)
  }

  const moveHandleDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()

    let dy = e.clientY - st.anchorY
    const threshold = st.stride * 0.52

    if (Math.abs(dy) >= threshold) {
      const dir = dy > 0 ? 1 : -1
      setItems((prev) => {
        const idx = prev.findIndex((c) => c.id === st.id)
        const nextIdx = idx + dir
        if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev
        const copy = [...prev]
        const [moved] = copy.splice(idx, 1)
        copy.splice(nextIdx, 0, moved)
        // 换位成功时更新锚点并轻震动，保持卡片严丝合缝贴合指尖
        st.anchorY += dir * st.stride
        dy = e.clientY - st.anchorY
        tapLight()
        return copy
      })
    }

    setDragOffsetY(dy)
  }

  const endHandleDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current
    if (!st || st.pointerId !== e.pointerId) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    dragStateRef.current = null
    setDragId(null)
    setDragOffsetY(0)
  }

  const commit = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSaveOrder(items)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      title="调整卡片顺序"
      onClose={onClose}
      trailing={
        <button className="sheet__action" disabled={saving} onClick={() => void commit()}>
          {saving ? '保存中' : '保存'}
        </button>
      }
    >
      <p className="reorder__hint">
        按住右侧手柄上下拖动，或点箭头一键置顶 / 置底。列表从上到下与主卡包顺序一致。
      </p>

      <ul ref={listRef} className="reorder__list">
        {items.map((card, index) => {
          const dragging = dragId === card.id
          const theme = bankTheme(card.bankKey)
          const bg = card.colorOverride
            ? card.colorOverride
            : `linear-gradient(145deg, ${theme.gradient.join(', ')})`

          return (
            <motion.li
              key={card.id}
              layout={dragging ? false : 'position'}
              transition={reduced ? REDUCED : SPRING_SNAPPY}
              className={`reorder__item${dragging ? ' reorder__item--dragging' : ''}`}
              style={
                dragging
                  ? {
                      transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.024)`,
                      zIndex: 20,
                    }
                  : undefined
              }
            >
              <span className="reorder__badge" style={{ background: bg }}>
                <BankGlyph
                  bankKey={card.bankKey}
                  bankName={card.bankName}
                  glyph={theme.glyph}
                  color={card.colorOverride ? '#ffffff' : theme.foreground}
                  size={18}
                />
              </span>
              <div className="reorder__meta">
                <div className="reorder__title">{card.nickname}</div>
                <div className="reorder__sub">
                  {card.bankName}
                  {card.last4 ? ` · •••• ${card.last4}` : ''}
                </div>
              </div>
              <div className="reorder__controls">
                <button
                  type="button"
                  className="reorder__btn"
                  disabled={index === 0 || dragging}
                  onClick={() => moveTo(index, 'top')}
                  aria-label={`置顶 ${card.nickname}`}
                  title="移到顶部"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 18V7M7.5 11.5 12 7l4.5 4.5M6 4h12"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="reorder__btn"
                  disabled={index === items.length - 1 || dragging}
                  onClick={() => moveTo(index, 'bottom')}
                  aria-label={`置底 ${card.nickname}`}
                  title="移到底部"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 6v11M7.5 12.5 12 17l4.5-4.5M6 20h12"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <div
                  className="reorder__handle"
                  role="button"
                  tabIndex={0}
                  aria-label={`拖动排序 ${card.nickname}`}
                  onPointerDown={(e) => startHandleDrag(e, card.id)}
                  onPointerMove={moveHandleDrag}
                  onPointerUp={endHandleDrag}
                  onPointerCancel={endHandleDrag}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M5 8h14M5 12h14M5 16h14"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
            </motion.li>
          )
        })}
      </ul>
    </Sheet>
  )
}

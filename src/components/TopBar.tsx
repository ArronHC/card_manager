import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { ViewMode } from '../data/preferences'
import { CARD_TYPE_LABEL, type CardType } from '../data/types'
import { tapLight } from '../ui/haptics'
import { EASE_APPLE, REDUCED, SPRING_SNAPPY } from '../ui/motion'
import './TopBar.css'

export function TopBar({
  total,
  shown,
  query,
  onQuery,
  availableTypes,
  activeType,
  onToggleType,
  tags,
  activeTags,
  onToggleTag,
  viewMode,
  onToggleViewMode,
  onOpenReorder,
  onOpenSettings,
  onLock,
}: {
  total: number
  shown: number
  query: string
  onQuery: (v: string) => void
  availableTypes: CardType[]
  activeType: CardType | null
  onToggleType: (type: CardType) => void
  tags: string[]
  activeTags: string[]
  onToggleTag: (tag: string) => void
  viewMode: ViewMode
  onToggleViewMode: () => void
  onOpenReorder: () => void
  onOpenSettings: () => void
  onLock: () => void
}) {
  const filtering = query.trim() !== '' || activeTags.length > 0 || activeType !== null
  const showTypes = availableTypes.length >= 2
  const showChipBar = showTypes || tags.length > 0

  return (
    <header className="topbar">
      <div className="topbar__head">
        <div className="topbar__brand">
          <h1 className="topbar__title">卡包</h1>
          <span className="topbar__count">
            {filtering ? `${shown}/${total}` : `${total}`}
          </span>
        </div>

        <div className="topbar__tools">
          {total > 0 && (
            <button
              type="button"
              className="topbar__icon-btn"
              onClick={() => {
                tapLight()
                onToggleViewMode()
              }}
              aria-label={viewMode === 'stack' ? '切换为紧凑列表视图' : '切换为卡片堆叠视图'}
              title={viewMode === 'stack' ? '列表视图' : '堆叠视图'}
            >
              {viewMode === 'stack' ? <ListIcon /> : <StackIcon />}
            </button>
          )}
          {total >= 2 && (
            <button
              type="button"
              className="topbar__icon-btn"
              onClick={() => {
                tapLight()
                onOpenReorder()
              }}
              aria-label="调整卡片顺序"
              title="排序"
            >
              <SortIcon />
            </button>
          )}
          <button
            type="button"
            className="topbar__icon-btn"
            onClick={() => {
              tapLight()
              onOpenSettings()
            }}
            aria-label="设置"
            title="设置"
          >
            <SettingsIcon />
          </button>
          <button
            type="button"
            className="topbar__icon-btn topbar__icon-btn--accent"
            onClick={() => {
              tapLight()
              onLock()
            }}
            aria-label="锁定卡包"
            title="锁定"
          >
            <LockIcon />
          </button>
        </div>
      </div>

      <div className="search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" stroke="var(--text-tertiary)" strokeWidth="1.8" />
          <path
            d="m16 16 4.5 4.5"
            stroke="var(--text-tertiary)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <input
          className="search__input"
          type="search"
          placeholder="搜索名称、银行、卡号、备注"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
        {query && (
          <button className="search__clear" onClick={() => onQuery('')} aria-label="清空搜索">
            ×
          </button>
        )}
      </div>

      {showChipBar && (
        <div className="tagbar" role="group" aria-label="卡片类型与标签筛选">
          {showTypes &&
            availableTypes.map((t) => {
              const active = activeType === t
              return (
                <button
                  type="button"
                  key={`type-${t}`}
                  className={`tagbar__chip tagbar__chip--type${active ? ' tagbar__chip--active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    tapLight()
                    onToggleType(t)
                  }}
                >
                  {CARD_TYPE_LABEL[t]}
                </button>
              )
            })}
          {showTypes && tags.length > 0 && <span className="tagbar__sep" aria-hidden="true" />}
          {tags.map((tag) => {
            const active = activeTags.includes(tag)
            return (
              <button
                type="button"
                key={tag}
                className={`tagbar__chip${active ? ' tagbar__chip--active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  tapLight()
                  onToggleTag(tag)
                }}
              >
                {tag}
              </button>
            )
          })}
        </div>
      )}
    </header>
  )
}

export function AddButton({
  onManual,
  onScan,
}: {
  onManual: () => void
  onScan: () => void
}) {
  const reduced = useReducedMotion()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return (
    <>
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="fab-scrim"
            className="fab-menu__scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_APPLE }}
            onClick={() => setMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      <div className="fab-cluster">
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              key="fab-actions"
              className="fab-menu"
              role="menu"
              aria-label="添加卡片方式"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.94 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
              transition={reduced ? REDUCED : SPRING_SNAPPY}
            >
              <button
                type="button"
                role="menuitem"
                className="fab-menu__item fab-menu__item--scan"
                onClick={() => {
                  tapLight()
                  setMenuOpen(false)
                  onScan()
                }}
              >
                <span className="fab-menu__icon fab-menu__icon--scan">
                  <ScanQuickIcon />
                </span>
                <span className="fab-menu__text">
                  <span className="fab-menu__title">拍照入卡</span>
                  <span className="fab-menu__sub">自动框选 · 离线识别</span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="fab-menu__item"
                onClick={() => {
                  tapLight()
                  setMenuOpen(false)
                  onManual()
                }}
              >
                <span className="fab-menu__icon">
                  <ManualQuickIcon />
                </span>
                <span className="fab-menu__text">
                  <span className="fab-menu__title">手动录入</span>
                  <span className="fab-menu__sub">输入卡号自动匹配银行</span>
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          className={`fab${menuOpen ? ' fab--open' : ''}`}
          onClick={() => {
            tapLight()
            setMenuOpen((v) => !v)
          }}
          aria-label={menuOpen ? '关闭添加菜单' : '添加卡片'}
          aria-expanded={menuOpen}
          whileTap={reduced ? undefined : { scale: 0.9 }}
          transition={SPRING_SNAPPY}
        >
          <motion.svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            animate={{ rotate: menuOpen ? 45 : 0 }}
            transition={reduced ? REDUCED : SPRING_SNAPPY}
          >
            <path d="M12 5v14M5 12h14" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
          </motion.svg>
        </motion.button>
      </div>
    </>
  )
}

function ScanQuickIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <rect x="7" y="9" width="10" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

function ManualQuickIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 10h17M7.5 14.5h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function ListIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 7h12M8 12h12M8 17h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="4.5" cy="7" r="1.2" fill="currentColor" />
      <circle cx="4.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="4.5" cy="17" r="1.2" fill="currentColor" />
    </svg>
  )
}

function StackIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="9" width="17" height="10.5" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M6 6h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.7" />
      <path d="M8.5 3.5h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.45" />
    </svg>
  )
}

function SortIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8 6v12M8 6 5 9M8 6l3 3M16 18V6M16 18l-3-3M16 18l3-3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 10.5V7.5a3.5 3.5 0 1 1 7 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { BANK_OPTIONS, type BankKey, type BankTheme } from '../bin/banks'
import { tapLight } from '../ui/haptics'
import { BankGlyph } from './BankGlyph'
import { Sheet } from './ui/Sheet'
import './BankPickerSheet.css'

export function BankPickerSheet({
  open,
  selectedKey,
  customName,
  onSelect,
  onClose,
}: {
  open: boolean
  selectedKey: BankKey
  customName: string
  onSelect: (bankKey: BankKey, bankName: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [customInput, setCustomInput] = useState('')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setCustomInput(selectedKey === 'unknown' ? customName : '')
  }, [open, selectedKey, customName])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = BANK_OPTIONS.filter((b) => b.key !== 'unknown')
    if (!q) return list
    return list.filter(
      (b) =>
        b.short.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.key.includes(q) ||
        b.aliases.some((a) => a.toLowerCase().includes(q)),
    )
  }, [query])

  const domestic = useMemo(
    () => filtered.filter((b) => b.group === 'domestic'),
    [filtered],
  )
  const international = useMemo(
    () => filtered.filter((b) => b.group === 'international'),
    [filtered],
  )

  const pickBank = (bank: BankTheme) => {
    tapLight()
    onSelect(bank.key, bank.short)
    onClose()
  }

  const submitCustom = () => {
    const name = customInput.trim() || query.trim()
    tapLight()
    onSelect('unknown', name)
    onClose()
  }

  return (
    <Sheet open={open} title="选择发卡行" onClose={onClose} zIndex={70}>
      <div className="bank-picker__search">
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
          className="bank-picker__search-input"
          type="search"
          placeholder="搜索银行名称、简称或缩写（如 招行 / cmb / hsbc）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="bank-picker__search-clear"
            onClick={() => setQuery('')}
            aria-label="清空搜索"
          >
            ×
          </button>
        )}
      </div>

      {domestic.length > 0 && (
        <section className="bank-picker__section">
          <h3 className="bank-picker__heading">国内银行</h3>
          <div className="bank-picker__grid">
            {domestic.map((bank) => (
              <BankOptionItem
                key={bank.key}
                bank={bank}
                active={selectedKey === bank.key}
                onClick={() => pickBank(bank)}
              />
            ))}
          </div>
        </section>
      )}

      {international.length > 0 && (
        <section className="bank-picker__section">
          <h3 className="bank-picker__heading">港卡 / 境外与数字银行</h3>
          <div className="bank-picker__grid">
            {international.map((bank) => (
              <BankOptionItem
                key={bank.key}
                bank={bank}
                active={selectedKey === bank.key}
                onClick={() => pickBank(bank)}
              />
            ))}
          </div>
        </section>
      )}

      {domestic.length === 0 && international.length === 0 && (
        <div className="bank-picker__empty">
          没有找到“{query}”，你可以直接在下方自定义发卡行名称
        </div>
      )}

      <section className="bank-picker__section bank-picker__custom">
        <h3 className="bank-picker__heading">其他 / 自定义发卡行</h3>
        <div className="bank-picker__custom-row">
          <input
            className="bank-picker__custom-input"
            placeholder="输入任意银行或机构名称"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                submitCustom()
              }
            }}
          />
          <button
            type="button"
            className="bank-picker__custom-btn"
            onClick={submitCustom}
          >
            使用
          </button>
        </div>
      </section>
    </Sheet>
  )
}

function BankOptionItem({
  bank,
  active,
  onClick,
}: {
  bank: BankTheme
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`bank-option${active ? ' bank-option--active' : ''}`}
      onClick={onClick}
    >
      <span
        className="bank-option__badge"
        style={{ background: `linear-gradient(145deg, ${bank.gradient.join(', ')})` }}
      >
        <BankGlyph
          bankKey={bank.key}
          bankName={bank.short}
          glyph={bank.glyph}
          color={bank.foreground}
          size={20}
        />
      </span>
      <span className="bank-option__text">
        <span className="bank-option__short">{bank.short}</span>
        {bank.name !== bank.short && (
          <span className="bank-option__full">{bank.name}</span>
        )}
      </span>
      {active && (
        <svg
          className="bank-option__check"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m5 12.5 4.5 4.5L19 7.5"
            stroke="var(--accent)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  )
}

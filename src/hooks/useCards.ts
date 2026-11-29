import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  collectTags,
  createCard,
  deleteCard as removeCard,
  filterCards,
  loadCards,
  persistOrder,
  replaceAllCards,
  updateCard,
} from '../data/cards'
import type { Card, CardDraft, CardType } from '../data/types'

const TYPE_ORDER: CardType[] = ['debit', 'credit', 'id', 'other']

/**
 * 解锁后把全部卡片解密进内存，之后搜索/过滤都在内存里做。
 */
export function useCards(dek: CryptoKey | null, session: number) {
  const [cards, setCards] = useState<Card[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [activeType, setActiveType] = useState<CardType | null>(null)

  useEffect(() => {
    if (!dek) {
      setCards([])
      setQuery('')
      setActiveTags([])
      setActiveType(null)
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    void loadCards(dek)
      .then((loaded) => {
        if (alive) setCards(loaded)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [dek, session])

  const create = useCallback(
    async (draft: CardDraft) => {
      if (!dek) return
      const card = await createCard(dek, draft)
      setCards((prev) => [...prev, card])
    },
    [dek],
  )

  const update = useCallback(
    async (id: string, draft: CardDraft) => {
      if (!dek) return null
      const card = await updateCard(dek, id, draft)
      setCards((prev) => prev.map((c) => (c.id === id ? card : c)))
      return card
    },
    [dek],
  )

  const remove = useCallback(async (id: string) => {
    await removeCard(id)
    setCards((prev) => prev.filter((c) => c.id !== id))
  }, [])

  const reorder = useCallback(async (ordered: Card[]) => {
    const next = ordered.map((c, i) => ({ ...c, sortIndex: i }))
    setCards(next)
    await persistOrder(next.map((c) => c.id))
  }, [])

  const pinTop = useCallback(
    async (id: string) => {
      let nextOrder: Card[] | null = null
      setCards((prev) => {
        const idx = prev.findIndex((c) => c.id === id)
        if (idx <= 0) return prev
        const target = prev[idx]
        const rest = prev.filter((c) => c.id !== id)
        nextOrder = [target, ...rest].map((c, i) => ({ ...c, sortIndex: i }))
        return nextOrder
      })
      if (nextOrder) {
        await persistOrder((nextOrder as Card[]).map((c) => c.id))
      }
    },
    [],
  )

  const importAll = useCallback(
    async (nextCards: Card[]) => {
      if (!dek) return
      const saved = await replaceAllCards(dek, nextCards)
      setCards(saved)
    },
    [dek],
  )

  const toggleTag = useCallback((tag: string) => {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    )
  }, [])

  const toggleType = useCallback((type: CardType) => {
    setActiveType((prev) => (prev === type ? null : type))
  }, [])

  const clearFilters = useCallback(() => {
    setQuery('')
    setActiveTags([])
    setActiveType(null)
  }, [])

  const allTags = useMemo(() => collectTags(cards), [cards])
  const availableTypes = useMemo(() => {
    const set = new Set(cards.map((c) => c.cardType))
    return TYPE_ORDER.filter((t) => set.has(t))
  }, [cards])

  const visible = useMemo(
    () => filterCards(cards, query, activeTags, activeType),
    [cards, query, activeTags, activeType],
  )

  useEffect(() => {
    setActiveTags((prev) => {
      const next = prev.filter((t) => allTags.includes(t))
      return next.length === prev.length ? prev : next
    })
  }, [allTags])

  useEffect(() => {
    if (activeType && !availableTypes.includes(activeType)) {
      setActiveType(null)
    }
  }, [activeType, availableTypes])

  return {
    cards,
    visible,
    allTags,
    availableTypes,
    loading,
    query,
    setQuery,
    activeTags,
    toggleTag,
    activeType,
    toggleType,
    clearFilters,
    create,
    update,
    remove,
    reorder,
    pinTop,
    importAll,
  }
}

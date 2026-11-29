import { describe, expect, it } from 'vitest'
import { CURRENT_CARD_PAYLOAD_VERSION, EMPTY_SECRET, type Card } from '../data/types'
import {
  BackupFormatError,
  BackupPassphraseError,
  decryptBackupFile,
  exportEncryptedBackup,
  parseBackupEnvelope,
  planBackupImport,
} from './backup'

function sampleCard(over: Partial<Card> = {}): Card {
  return {
    id: over.id ?? 'card-1',
    payloadVersion: CURRENT_CARD_PAYLOAD_VERSION,
    nickname: '日常消费卡',
    bankKey: 'cmb',
    bankName: '招商银行',
    network: 'unionpay',
    cardType: 'debit',
    last4: '6789',
    bin: '622588',
    tags: ['日常'],
    sortIndex: 0,
    createdAt: 1000,
    updatedAt: 2000,
    ...over,
    secret: {
      ...EMPTY_SECRET,
      fullNumber: '6225 8801 2345 6789',
      holder: '张三',
      cvv: '123',
      ...over.secret,
    },
  }
}

describe('离线加密备份与智能合并', () => {
  it('使用独立口令加密导出，密文中不含明文且可用同口令还原', async () => {
    const cards = [sampleCard(), sampleCard({ id: 'card-2', nickname: '建行卡', bankKey: 'ccb', bankName: '建设银行', last4: '8888', sortIndex: 1, secret: { ...EMPTY_SECRET, fullNumber: '6217 0001 9999 8888' } })]
    // 单测使用 10000 迭代加速，生产默认 600,000
    const raw = await exportEncryptedBackup(cards, 'MyStrongPass123!', 123456789, 10_000)

    expect(raw).not.toContain('6225 8801 2345 6789')
    expect(raw).not.toContain('日常消费卡')
    expect(raw).not.toContain('张三')

    const env = parseBackupEnvelope(raw)
    expect(env.cardCount).toBe(2)
    expect(env.exportedAt).toBe(123456789)

    const decrypted = await decryptBackupFile(raw, 'MyStrongPass123!')
    expect(decrypted.cards).toHaveLength(2)
    expect(decrypted.cards[0].secret.fullNumber).toBe('6225 8801 2345 6789')
    expect(decrypted.cards[0].secret.cvv).toBe('123')
    expect(decrypted.cards[1].bankKey).toBe('ccb')
  })

  it('错误口令抛 BackupPassphraseError，坏文件抛 BackupFormatError', async () => {
    const raw = await exportEncryptedBackup([sampleCard()], 'CorrectPass88', 1, 10_000)
    await expect(decryptBackupFile(raw, 'WrongPass99')).rejects.toBeInstanceOf(BackupPassphraseError)
    await expect(decryptBackupFile('not json', 'CorrectPass88')).rejects.toBeInstanceOf(BackupFormatError)
    await expect(decryptBackupFile('{"format":"other"}', 'CorrectPass88')).rejects.toBeInstanceOf(BackupFormatError)
  })

  it('智能合并：同 id 或同卡号按 updatedAt 较新者保留，新卡追加', () => {
    const existing = [
      sampleCard({ id: 'a', nickname: '旧版招行', updatedAt: 1000, sortIndex: 0 }),
      sampleCard({
        id: 'b',
        nickname: '本机更新的建行',
        bankKey: 'ccb',
        updatedAt: 5000,
        sortIndex: 1,
        secret: { ...EMPTY_SECRET, fullNumber: '6217 0001 9999 8888' },
      }),
    ]

    const incoming = [
      // 同 id 且较新 → 应更新
      sampleCard({ id: 'a', nickname: '新版招行', updatedAt: 3000 }),
      // 不同 id 但同卡号且较旧 → 应保留本机
      sampleCard({
        id: 'b-other',
        nickname: '备份里的旧建行',
        bankKey: 'ccb',
        updatedAt: 2000,
        secret: { ...EMPTY_SECRET, fullNumber: '6217000199998888' },
      }),
      // 全新卡片 → 应新增
      sampleCard({
        id: 'c',
        nickname: '新加汇丰',
        bankKey: 'hsbc',
        bankName: '汇丰银行',
        updatedAt: 4000,
        secret: { ...EMPTY_SECRET, fullNumber: '5412 8900 1111 2222' },
      }),
    ]

    const plan = planBackupImport(existing, incoming)
    expect(plan.totalIncoming).toBe(3)
    expect(plan.addedCount).toBe(1)
    expect(plan.conflictCount).toBe(2)
    expect(plan.updatedCount).toBe(1)
    expect(plan.keptExistingCount).toBe(1)

    expect(plan.mergedCards.map((c) => c.nickname)).toEqual([
      '新版招行',
      '本机更新的建行',
      '新加汇丰',
    ])
    expect(plan.overwriteCards.map((c) => c.nickname)).toEqual([
      '新版招行',
      '备份里的旧建行',
      '新加汇丰',
    ])
  })
})

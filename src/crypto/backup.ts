import { detectCard, normalizeDigits } from '../bin/detect'
import {
  CURRENT_CARD_PAYLOAD_VERSION,
  EMPTY_SECRET,
  type Card,
} from '../data/types'
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8, wipe } from './bytes'
import { DEFAULT_ITERATIONS, IV_BYTES, SALT_BYTES } from './kdf'

export const BACKUP_FORMAT = 'card-manager-backup'
export const BACKUP_VERSION = 1

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: number
  cardCount: number
  kdf: {
    name: 'PBKDF2-SHA256'
    iterations: number
    salt: string
  }
  iv: string
  ct: string
}

export interface BackupPayload {
  exportedAt: number
  cards: Card[]
}

export class BackupFormatError extends Error {
  constructor(message = '不是有效的卡包备份文件') {
    super(message)
    this.name = 'BackupFormatError'
  }
}

export class BackupPassphraseError extends Error {
  constructor() {
    super('备份口令不正确，无法解密')
    this.name = 'BackupPassphraseError'
  }
}

async function deriveBackupKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const bytes = utf8(passphrase)
  const baseKey = await crypto.subtle.importKey(
    'raw',
    bytes as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  wipe(bytes)
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/**
 * 导出独立加密备份（.cmvault JSON）。
 * 绝不含本机 PIN 或 DEK，仅使用用户输入的独立口令派生加密密钥。
 */
export async function exportEncryptedBackup(
  cards: Card[],
  passphrase: string,
  now: number = Date.now(),
  iterations: number = DEFAULT_ITERATIONS,
): Promise<string> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('请设置至少 4 位备份口令')
  }
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveBackupKey(passphrase, salt, iterations)

  const payload: BackupPayload = {
    exportedAt: now,
    cards: cards.map((card, index) => ({
      ...card,
      sortIndex: index,
      secret: { ...EMPTY_SECRET, ...card.secret },
    })),
  }

  const aad = utf8(`${BACKUP_FORMAT}:v${BACKUP_VERSION}`)
  const ct = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aad as BufferSource,
    },
    key,
    utf8(JSON.stringify(payload)) as BufferSource,
  )

  const envelope: BackupEnvelope = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    cardCount: cards.length,
    kdf: {
      name: 'PBKDF2-SHA256',
      iterations,
      salt: toBase64(salt),
    },
    iv: toBase64(iv),
    ct: toBase64(ct),
  }
  return JSON.stringify(envelope, null, 2)
}

/** 先做基础格式校验，无需口令即可读取文件摘要（卡数与导出时间）。 */
export function parseBackupEnvelope(rawText: string): BackupEnvelope {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new BackupFormatError('文件不是有效的 JSON 格式')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new BackupFormatError()
  }
  const obj = parsed as Partial<BackupEnvelope>
  if (obj.format !== BACKUP_FORMAT || obj.version !== BACKUP_VERSION) {
    throw new BackupFormatError('不受支持的备份文件版本或格式')
  }
  if (
    !obj.kdf ||
    obj.kdf.name !== 'PBKDF2-SHA256' ||
    typeof obj.kdf.iterations !== 'number' ||
    obj.kdf.iterations < 10_000 ||
    typeof obj.kdf.salt !== 'string' ||
    typeof obj.iv !== 'string' ||
    typeof obj.ct !== 'string'
  ) {
    throw new BackupFormatError('备份文件头字段缺失或损坏')
  }
  return obj as BackupEnvelope
}

function normalizeImportedCard(raw: Partial<Card>, fallbackIndex: number): Card {
  const secret = { ...EMPTY_SECRET, ...(raw.secret ?? {}) }
  const digits = normalizeDigits(secret.fullNumber)
  const detected = detectCard(digits)
  const now = Date.now()
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : crypto.randomUUID(),
    payloadVersion: CURRENT_CARD_PAYLOAD_VERSION,
    nickname: typeof raw.nickname === 'string' && raw.nickname.trim() ? raw.nickname.trim() : '未命名卡片',
    bankKey: typeof raw.bankKey === 'string' && raw.bankKey ? raw.bankKey : detected.bank,
    bankName: typeof raw.bankName === 'string' && raw.bankName ? raw.bankName : '未识别',
    network: raw.network ?? detected.network,
    cardType: raw.cardType ?? 'debit',
    last4: raw.last4 || digits.slice(-4),
    bin: raw.bin || detected.bin,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
      : [],
    colorOverride: typeof raw.colorOverride === 'string' ? raw.colorOverride : undefined,
    sortIndex: typeof raw.sortIndex === 'number' ? raw.sortIndex : fallbackIndex,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    secret,
  }
}

export async function decryptBackupFile(
  rawText: string,
  passphrase: string,
): Promise<BackupPayload> {
  const envelope = parseBackupEnvelope(rawText)
  const key = await deriveBackupKey(
    passphrase,
    fromBase64(envelope.kdf.salt),
    envelope.kdf.iterations,
  )
  const aad = utf8(`${BACKUP_FORMAT}:v${BACKUP_VERSION}`)

  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(envelope.iv) as BufferSource,
        additionalData: aad as BufferSource,
      },
      key,
      fromBase64(envelope.ct) as BufferSource,
    )
  } catch {
    throw new BackupPassphraseError()
  }

  let payload: Partial<BackupPayload>
  try {
    payload = JSON.parse(fromUtf8(plain)) as Partial<BackupPayload>
  } catch {
    throw new BackupFormatError('备份内容已损坏')
  }

  if (!Array.isArray(payload.cards)) {
    throw new BackupFormatError('备份内容缺少卡片列表')
  }

  const cards = payload.cards
    .map((item, idx) => normalizeImportedCard(item, idx))
    .sort((a, b) => a.sortIndex - b.sortIndex)

  return {
    exportedAt: typeof payload.exportedAt === 'number' ? payload.exportedAt : envelope.exportedAt,
    cards,
  }
}

export interface BackupImportPlan {
  totalIncoming: number
  addedCount: number
  conflictCount: number
  updatedCount: number
  keptExistingCount: number
  /** 智能合并后的完整有序列表 */
  mergedCards: Card[]
  /** 全量覆盖后的完整有序列表 */
  overwriteCards: Card[]
}

/**
 * 分析导入冲突并生成「智能合并」与「全量覆盖」两套结果：
 * - 同 id 或归一化卡号（≥6位）一致即视为同一张卡
 * - 智能合并：冲突时按 updatedAt 较新者保留（若导入较新则保留原卡 id 与排序位并更新内容）
 */
export function planBackupImport(
  existing: Card[],
  incoming: Card[],
): BackupImportPlan {
  const result = existing.map((c) => ({ ...c, secret: { ...c.secret }, tags: [...c.tags] }))
  const byId = new Map<string, number>()
  const byNumber = new Map<string, number>()

  result.forEach((card, index) => {
    byId.set(card.id, index)
    const digits = normalizeDigits(card.secret.fullNumber)
    if (digits.length >= 6) byNumber.set(digits, index)
  })

  let addedCount = 0
  let conflictCount = 0
  let updatedCount = 0
  let keptExistingCount = 0

  for (const item of incoming) {
    const digits = normalizeDigits(item.secret.fullNumber)
    const matchIdx =
      byId.get(item.id) ?? (digits.length >= 6 ? byNumber.get(digits) : undefined)

    if (matchIdx === undefined) {
      addedCount += 1
      const nextIdx = result.length
      result.push({ ...item, sortIndex: nextIdx })
      byId.set(item.id, nextIdx)
      if (digits.length >= 6) byNumber.set(digits, nextIdx)
    } else {
      conflictCount += 1
      const current = result[matchIdx]
      if (item.updatedAt > current.updatedAt) {
        updatedCount += 1
        result[matchIdx] = {
          ...item,
          id: current.id,
          sortIndex: current.sortIndex,
          createdAt: Math.min(current.createdAt, item.createdAt),
        }
      } else {
        keptExistingCount += 1
      }
    }
  }

  const mergedCards = result.map((c, idx) => ({ ...c, sortIndex: idx }))
  const overwriteCards = incoming.map((c, idx) => ({ ...c, sortIndex: idx }))

  return {
    totalIncoming: incoming.length,
    addedCount,
    conflictCount,
    updatedCount,
    keptExistingCount,
    mergedCards,
    overwriteCards,
  }
}

export function defaultBackupFilename(now: number = Date.now()): string {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  return `card-manager-${stamp}.cmvault`
}

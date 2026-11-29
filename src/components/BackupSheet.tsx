import { useEffect, useState } from 'react'
import {
  BackupFormatError,
  BackupPassphraseError,
  decryptBackupFile,
  defaultBackupFilename,
  exportEncryptedBackup,
  parseBackupEnvelope,
  planBackupImport,
  type BackupEnvelope,
  type BackupImportPlan,
} from '../crypto/backup'
import type { Card } from '../data/types'
import { exportBackupFile, pickBackupFile } from '../native/bridge'
import { notifyError, notifySuccess, tapLight } from '../ui/haptics'
import { Sheet } from './ui/Sheet'
import { useToast } from './ui/Toast'
import './BackupSheet.css'

export type BackupMode = 'export' | 'import'

export function BackupSheet({
  open,
  mode,
  cards,
  onRunExternal,
  onImportCards,
  onClose,
}: {
  open: boolean
  mode: BackupMode
  cards: Card[]
  onRunExternal: <T>(fn: () => Promise<T>) => Promise<T>
  onImportCards: (nextCards: Card[]) => Promise<void>
  onClose: () => void
}) {
  const toast = useToast()
  const [passphrase, setPassphrase] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // 导入阶段状态
  const [rawContent, setRawContent] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [envelope, setEnvelope] = useState<BackupEnvelope | null>(null)
  const [plan, setPlan] = useState<BackupImportPlan | null>(null)
  const [strategy, setStrategy] = useState<'merge' | 'overwrite'>('merge')

  useEffect(() => {
    if (!open) return
    setPassphrase('')
    setConfirmPass('')
    setBusy(false)
    setError('')
    setRawContent(null)
    setFileName('')
    setEnvelope(null)
    setPlan(null)
    setStrategy('merge')
  }, [open, mode])

  const handleExport = async () => {
    setError('')
    if (cards.length === 0) {
      setError('当前卡包还没有卡片可导出')
      return
    }
    if (passphrase.length < 6) {
      setError('请设置至少 6 位备份口令（建议 8 位以上字母+数字）')
      return
    }
    if (passphrase !== confirmPass) {
      setError('两次输入的备份口令不一致')
      return
    }
    setBusy(true)
    try {
      const content = await exportEncryptedBackup(cards, passphrase)
      const filename = defaultBackupFilename()
      const res = await onRunExternal(() => exportBackupFile(filename, content))
      if (res.cancelled) {
        setBusy(false)
        return
      }
      if (res.saved) {
        notifySuccess()
        toast(`已导出 ${cards.length} 张卡片的加密备份`)
        onClose()
      } else {
        setError('保存文件未完成，请重试')
      }
    } catch (err) {
      notifyError()
      setError(err instanceof Error ? err.message : '导出备份失败')
    } finally {
      setBusy(false)
    }
  }

  const handlePickFile = async () => {
    setError('')
    try {
      const res = await onRunExternal(() => pickBackupFile())
      if (res.cancelled || !res.content) return
      const env = parseBackupEnvelope(res.content)
      setRawContent(res.content)
      setFileName(res.name || '已选择备份文件')
      setEnvelope(env)
      setPlan(null)
      setPassphrase('')
      tapLight()
    } catch (err) {
      notifyError()
      setError(
        err instanceof BackupFormatError
          ? err.message
          : '无法读取该文件，请确认是 .cmvault 备份文件',
      )
    }
  }

  const handleDecrypt = async () => {
    if (!rawContent || !passphrase) return
    setError('')
    setBusy(true)
    try {
      const payload = await decryptBackupFile(rawContent, passphrase)
      const importPlan = planBackupImport(cards, payload.cards)
      setPlan(importPlan)
      setStrategy(cards.length === 0 ? 'overwrite' : 'merge')
      notifySuccess()
    } catch (err) {
      notifyError()
      setError(
        err instanceof BackupPassphraseError || err instanceof BackupFormatError
          ? err.message
          : '解密失败，请检查口令',
      )
    } finally {
      setBusy(false)
    }
  }

  const handleApplyImport = async () => {
    if (!plan) return
    setBusy(true)
    setError('')
    try {
      const targetCards = strategy === 'merge' ? plan.mergedCards : plan.overwriteCards
      await onImportCards(targetCards)
      notifySuccess()
      toast(
        strategy === 'merge'
          ? `导入完成：新增 ${plan.addedCount} 张，更新 ${plan.updatedCount} 张`
          : `已覆盖导入 ${plan.overwriteCards.length} 张卡片`,
      )
      onClose()
    } catch (err) {
      notifyError()
      setError(err instanceof Error ? err.message : '写入卡片失败')
    } finally {
      setBusy(false)
    }
  }

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  return (
    <Sheet
      open={open}
      title={mode === 'export' ? '导出加密备份' : '导入加密备份'}
      onClose={onClose}
      zIndex={70}
    >
      {mode === 'export' ? (
        <div className="backup">
          <div className="backup__summary">
            <div className="backup__summary-title">将导出全部 {cards.length} 张卡片</div>
            <p className="backup__summary-desc">
              备份会保存为 <code>.cmvault</code> 加密文件，包含完整卡面信息与排序；不含本机 PIN，请牢记本次设置的独立备份口令。
            </p>
          </div>

          <label className="field">
            <span className="field__label">设置独立备份口令</span>
            <input
              type="password"
              className="field__control"
              placeholder="建议 8 位以上字母与数字组合"
              autoComplete="new-password"
              value={passphrase}
              onChange={(e) => {
                setPassphrase(e.target.value)
                setError('')
              }}
            />
          </label>

          <label className="field">
            <span className="field__label">确认备份口令</span>
            <input
              type="password"
              className="field__control"
              placeholder="再次输入口令"
              autoComplete="new-password"
              value={confirmPass}
              onChange={(e) => {
                setConfirmPass(e.target.value)
                setError('')
              }}
            />
          </label>

          {error && <p className="backup__error">{error}</p>}

          <button
            type="button"
            className="backup__primary"
            disabled={busy || !passphrase || !confirmPass}
            onClick={() => void handleExport()}
          >
            {busy ? '正在加密导出…' : '加密并保存备份文件'}
          </button>
        </div>
      ) : (
        <div className="backup">
          {!envelope ? (
            <>
              <div className="backup__summary">
                <div className="backup__summary-title">选择 .cmvault 加密备份文件</div>
                <p className="backup__summary-desc">
                  解密后会先展示新增与冲突数量预览，你可以选择智能合并或全量覆盖。
                </p>
              </div>
              {error && <p className="backup__error">{error}</p>}
              <button
                type="button"
                className="backup__primary"
                onClick={() => void handlePickFile()}
              >
                选择备份文件
              </button>
            </>
          ) : !plan ? (
            <>
              <div className="backup__file-card">
                <div className="backup__file-name">{fileName}</div>
                <div className="backup__file-meta">
                  包含 {envelope.cardCount} 张卡片 · 导出于 {formatTime(envelope.exportedAt)}
                </div>
                <button
                  type="button"
                  className="backup__reselect"
                  onClick={() => void handlePickFile()}
                >
                  重新选择文件
                </button>
              </div>

              <label className="field">
                <span className="field__label">输入该备份文件的加密口令</span>
                <input
                  type="password"
                  className="field__control"
                  placeholder="导出时设置的独立口令"
                  autoComplete="off"
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value)
                    setError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleDecrypt()
                    }
                  }}
                />
              </label>

              {error && <p className="backup__error">{error}</p>}

              <button
                type="button"
                className="backup__primary"
                disabled={busy || !passphrase}
                onClick={() => void handleDecrypt()}
              >
                {busy ? '正在解密验证…' : '解密并预览'}
              </button>
            </>
          ) : (
            <>
              <div className="backup__preview">
                <div className="backup__stat-grid">
                  <div className="backup__stat">
                    <span className="backup__stat-num">{plan.totalIncoming}</span>
                    <span className="backup__stat-label">备份总数</span>
                  </div>
                  <div className="backup__stat">
                    <span className="backup__stat-num backup__stat-num--ok">{plan.addedCount}</span>
                    <span className="backup__stat-label">将新增</span>
                  </div>
                  <div className="backup__stat">
                    <span className="backup__stat-num backup__stat-num--warn">{plan.conflictCount}</span>
                    <span className="backup__stat-label">同卡冲突</span>
                  </div>
                </div>
                {plan.conflictCount > 0 && (
                  <p className="backup__preview-note">
                    智能合并下：冲突卡中 {plan.updatedCount} 张以备份较新版本更新，{plan.keptExistingCount} 张保留本机较新版本。
                  </p>
                )}
              </div>

              {cards.length > 0 && (
                <div className="backup__strategies" role="radiogroup" aria-label="导入策略">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={strategy === 'merge'}
                    className={`backup__strategy${strategy === 'merge' ? ' backup__strategy--active' : ''}`}
                    onClick={() => {
                      tapLight()
                      setStrategy('merge')
                    }}
                  >
                    <strong>智能合并（推荐）</strong>
                    <span>保留现有卡片，追加新卡，同卡保留较新版本</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={strategy === 'overwrite'}
                    className={`backup__strategy${strategy === 'overwrite' ? ' backup__strategy--active backup__strategy--danger' : ''}`}
                    onClick={() => {
                      tapLight()
                      setStrategy('overwrite')
                    }}
                  >
                    <strong>清空现有并全量覆盖</strong>
                    <span>用备份里的 {plan.overwriteCards.length} 张卡片完整替换本机现有数据</span>
                  </button>
                </div>
              )}

              {error && <p className="backup__error">{error}</p>}

              <button
                type="button"
                className={`backup__primary${strategy === 'overwrite' && cards.length > 0 ? ' backup__primary--danger' : ''}`}
                disabled={busy}
                onClick={() => void handleApplyImport()}
              >
                {busy
                  ? '正在加密写入本机…'
                  : strategy === 'merge'
                    ? `确认合并（合并后共 ${plan.mergedCards.length} 张）`
                    : `确认覆盖导入（共 ${plan.overwriteCards.length} 张）`}
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}

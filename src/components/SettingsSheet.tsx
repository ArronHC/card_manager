import type { AppPreferences } from '../data/preferences'
import { tapLight } from '../ui/haptics'
import { Sheet } from './ui/Sheet'
import './SettingsSheet.css'

export function SettingsSheet({
  open,
  prefs,
  biometricAvailable,
  biometricReady,
  cardCount,
  onClose,
  onTogglePref,
  onToggleBiometric,
  onOpenChangePin,
  onOpenExport,
  onOpenImport,
}: {
  open: boolean
  prefs: AppPreferences
  biometricAvailable: boolean
  biometricReady: boolean
  cardCount: number
  onClose: () => void
  onTogglePref: <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => void
  onToggleBiometric: (next: boolean) => void
  onOpenChangePin: () => void
  onOpenExport: () => void
  onOpenImport: () => void
}) {
  return (
    <Sheet
      open={open}
      title="设置"
      onClose={onClose}
      leading={
        <button className="sheet__action" onClick={onClose}>
          完成
        </button>
      }
    >
      <div className="settings">
        <section className="settings__group">
          <h3 className="settings__heading">解锁与安全</h3>
          <div className="settings__card">
            <button
              type="button"
              className="settings__row settings__row--nav"
              onClick={() => {
                tapLight()
                onOpenChangePin()
              }}
            >
              <div className="settings__info">
                <span className="settings__label">修改解锁 PIN</span>
                <span className="settings__desc">仅重新包裹数据密钥，不影响已有卡片</span>
              </div>
              <Chevron />
            </button>

            <div className="settings__row">
              <div className="settings__info">
                <span className="settings__label">指纹 / 面容秒进</span>
                <span className="settings__desc">
                  {biometricAvailable
                    ? '进入锁屏页自动弹出系统验证，PIN 仍作兜底'
                    : '仅在已录入指纹/面容的 Android 设备上可用'}
                </span>
              </div>
              <Toggle
                checked={biometricReady}
                disabled={!biometricAvailable}
                label="指纹或面容解锁"
                onChange={onToggleBiometric}
              />
            </div>

            <div className="settings__row">
              <div className="settings__info">
                <span className="settings__label">防截屏保护</span>
                <span className="settings__desc">
                  开启后禁止系统截图与最近任务预览（自用默认关闭）
                </span>
              </div>
              <Toggle
                checked={prefs.screenSecurity}
                label="防截屏保护"
                onChange={(v) => onTogglePref('screenSecurity', v)}
              />
            </div>
          </div>
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">离线加密备份</h3>
          <div className="settings__card">
            <button
              type="button"
              className="settings__row settings__row--nav"
              onClick={() => {
                tapLight()
                onOpenExport()
              }}
            >
              <div className="settings__info">
                <span className="settings__label">导出加密备份 (.cmvault)</span>
                <span className="settings__desc">
                  使用独立口令加密全部 {cardCount} 张卡片，用于换机或留档
                </span>
              </div>
              <Chevron />
            </button>

            <button
              type="button"
              className="settings__row settings__row--nav"
              onClick={() => {
                tapLight()
                onOpenImport()
              }}
            >
              <div className="settings__info">
                <span className="settings__label">导入加密备份</span>
                <span className="settings__desc">解密预览冲突后，可选智能合并或全量覆盖</span>
              </div>
              <Chevron />
            </button>
          </div>
        </section>

        <section className="settings__group">
          <h3 className="settings__heading">使用偏好</h3>
          <div className="settings__card">
            <div className="settings__row">
              <div className="settings__info">
                <span className="settings__label">详情页默认显示明文</span>
                <span className="settings__desc">点开卡片直接看完整卡号，无需再点显示</span>
              </div>
              <Toggle
                checked={prefs.revealByDefault}
                label="详情页默认显示明文"
                onChange={(v) => onTogglePref('revealByDefault', v)}
              />
            </div>

            <div className="settings__row">
              <div className="settings__info">
                <span className="settings__label">联网识别发卡行</span>
                <span className="settings__desc">
                  本地 BIN 表未命中时联网兜底，关闭后彻底零外联
                </span>
              </div>
              <Toggle
                checked={prefs.onlineBinLookup}
                label="联网识别发卡行"
                onChange={(v) => onTogglePref('onlineBinLookup', v)}
              />
            </div>
          </div>
        </section>

        <section className="settings__about">
          <div>卡包 v1.4.0</div>
          <p>
            纯本机 AES-GCM-256 加密存储，无账号、无云端同步；卡号、持卡人、CVV 与备注均由本机密钥独立密封。
          </p>
        </section>
      </div>
    </Sheet>
  )
}

function Toggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle${checked ? ' toggle--on' : ''}`}
      onClick={() => {
        tapLight()
        onChange(!checked)
      }}
    >
      <span className="toggle__thumb" />
    </button>
  )
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m9 6 6 6-6 6"
        stroke="var(--text-tertiary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

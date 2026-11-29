import { useCallback, useEffect, useState } from 'react'

export type ViewMode = 'stack' | 'list'

export interface AppPreferences {
  /** 是否开启 Android 生物识别（指纹/面容）自动解锁 */
  biometricEnabled: boolean
  /** 是否开启 Android 防截屏保护（FLAG_SECURE）。自用默认关闭。 */
  screenSecurity: boolean
  /** 卡片详情页是否默认直接显示明文。自用默认开启。 */
  revealByDefault: boolean
  /** 本地 BIN 表未命中时是否允许联网识别发卡行。默认开启。 */
  onlineBinLookup: boolean
  /** 主页展示模式：堆叠 / 紧凑列表 */
  viewMode: ViewMode
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  biometricEnabled: false,
  screenSecurity: false,
  revealByDefault: true,
  onlineBinLookup: true,
  viewMode: 'stack',
}

const STORAGE_KEY = 'card_manager.preferences.v1'
const listeners = new Set<() => void>()

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_PREFERENCES }
    const parsed = JSON.parse(raw) as Partial<AppPreferences>
    return {
      biometricEnabled:
        typeof parsed.biometricEnabled === 'boolean'
          ? parsed.biometricEnabled
          : DEFAULT_PREFERENCES.biometricEnabled,
      screenSecurity:
        typeof parsed.screenSecurity === 'boolean'
          ? parsed.screenSecurity
          : DEFAULT_PREFERENCES.screenSecurity,
      revealByDefault:
        typeof parsed.revealByDefault === 'boolean'
          ? parsed.revealByDefault
          : DEFAULT_PREFERENCES.revealByDefault,
      onlineBinLookup:
        typeof parsed.onlineBinLookup === 'boolean'
          ? parsed.onlineBinLookup
          : DEFAULT_PREFERENCES.onlineBinLookup,
      viewMode: parsed.viewMode === 'list' ? 'list' : 'stack',
    }
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function savePreferences(patch: Partial<AppPreferences>): AppPreferences {
  const next: AppPreferences = { ...loadPreferences(), ...patch }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 忽略存储配额等异常
  }
  listeners.forEach((fn) => fn())
  return next
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<AppPreferences>(loadPreferences)

  useEffect(() => {
    const sync = () => setPrefs(loadPreferences())
    listeners.add(sync)
    return () => {
      listeners.delete(sync)
    }
  }, [])

  const update = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs(savePreferences(patch))
  }, [])

  return { prefs, update }
}

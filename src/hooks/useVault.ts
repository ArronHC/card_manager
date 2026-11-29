import { App } from '@capacitor/app'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { Capacitor } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createVault, rewrapVault, unlockVault, WrongPinError } from '../crypto/kdf'
import {
  deleteVaultMeta,
  destroyEverything,
  readVaultMeta,
  writeVaultMeta,
} from '../data/db'
import { loadPreferences, savePreferences } from '../data/preferences'
import { checkBiometricAvailable, promptBiometric } from '../native/bridge'
import {
  beginSuspension,
  mayResume,
  PIN_GRACE_MS,
  type LifecycleClock,
  type SuspensionWindow,
} from './vaultLifecycle'

export type VaultStatus = 'loading' | 'setup' | 'locked' | 'suspended' | 'unlocked'

const DEVICE_VAULT_KEY = 'wrapped-vault-meta'
const BIOMETRIC_CRED_KEY = 'biometric-unlock-cred'

async function readProtectedMeta() {
  if (!Capacitor.isNativePlatform()) return readVaultMeta()
  const value = await SecureStorage.get(DEVICE_VAULT_KEY)
  if (value && typeof value === 'object') {
    return value as unknown as NonNullable<Awaited<ReturnType<typeof readVaultMeta>>>
  }
  return undefined
}

async function writeProtectedMeta(value: NonNullable<Awaited<ReturnType<typeof readVaultMeta>>>) {
  if (Capacitor.isNativePlatform()) {
    await SecureStorage.set(DEVICE_VAULT_KEY, value as unknown as Record<string, unknown>)
    await deleteVaultMeta()
  } else {
    await writeVaultMeta(value)
  }
}

async function removeProtectedMeta() {
  if (Capacitor.isNativePlatform()) {
    await SecureStorage.remove(DEVICE_VAULT_KEY).catch(() => false)
  }
}

async function readBiometricPin(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null
  try {
    const val = await SecureStorage.get(BIOMETRIC_CRED_KEY)
    if (val && typeof val === 'object' && 'pin' in val && typeof (val as { pin: unknown }).pin === 'string') {
      return (val as { pin: string }).pin
    }
  } catch {
    // 忽略读取异常
  }
  return null
}

async function writeBiometricPin(pin: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await SecureStorage.set(BIOMETRIC_CRED_KEY, { pin })
}

async function removeBiometricPin(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await SecureStorage.remove(BIOMETRIC_CRED_KEY).catch(() => false)
}

function now(): LifecycleClock {
  return { wall: Date.now(), monotonic: performance.now() }
}

/**
 * 保险库生命周期：
 * - DEK 只以不可导出的 CryptoKey 形态存在于 ref 中
 * - 支持 Android 生物识别秒进（PIN 保留兜底）
 * - 支持 runWithExternalActivity，在调起系统文件选择器/生物识别弹窗时避免误卸载主视图丢失回调
 */
export function useVault() {
  const [status, setStatusState] = useState<VaultStatus>('loading')
  const statusRef = useRef<VaultStatus>('loading')
  const [busy, setBusy] = useState(false)
  const [biometricAvailable, setBiometricAvailable] = useState(false)
  const [biometricReady, setBiometricReady] = useState(false)
  const dekRef = useRef<CryptoKey | null>(null)
  const suspensionRef = useRef<SuspensionWindow | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const externalActivityCountRef = useRef(0)
  const documentVisibleRef = useRef(
    typeof document === 'undefined' || document.visibilityState !== 'hidden',
  )
  const appActiveRef = useRef(true)
  const [session, setSession] = useState(0)

  const setStatus = useCallback((next: VaultStatus) => {
    statusRef.current = next
    setStatusState(next)
  }, [])

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const hardLock = useCallback(() => {
    clearTimer()
    suspensionRef.current = null
    dekRef.current = null
    if (statusRef.current !== 'setup' && statusRef.current !== 'loading') {
      setStatus('locked')
    }
  }, [clearTimer, setStatus])

  const suspend = useCallback(() => {
    // 调起系统文件选择器/生物识别弹窗时允许短暂保活，防止组件树卸载丢失回调
    if (externalActivityCountRef.current > 0) return
    if (statusRef.current !== 'unlocked' || !dekRef.current) return
    suspensionRef.current = beginSuspension(suspensionRef.current, now())
    setStatus('suspended')
    clearTimer()
    const started = suspensionRef.current
    timerRef.current = setTimeout(() => {
      if (statusRef.current === 'suspended' && suspensionRef.current === started) {
        hardLock()
      }
    }, PIN_GRACE_MS)
  }, [clearTimer, hardLock, setStatus])

  const resume = useCallback(() => {
    if (statusRef.current !== 'suspended') return
    if (mayResume(suspensionRef.current, now(), Boolean(dekRef.current))) {
      clearTimer()
      suspensionRef.current = null
      setStatus('unlocked')
    } else {
      hardLock()
    }
  }, [clearTimer, hardLock, setStatus])

  const isForeground = useCallback(
    () => documentVisibleRef.current && appActiveRef.current,
    [],
  )

  const activateDek = useCallback(
    (dek: CryptoKey) => {
      dekRef.current = dek
      setSession((n) => n + 1)
      if (isForeground() || externalActivityCountRef.current > 0) {
        suspensionRef.current = null
        setStatus('unlocked')
      } else {
        setStatus('unlocked')
        suspend()
      }
    },
    [isForeground, setStatus, suspend],
  )

  const refreshBiometricState = useCallback(async () => {
    const check = await checkBiometricAvailable()
    setBiometricAvailable(check.available)
    if (!check.available) {
      setBiometricReady(false)
      return
    }
    const prefs = loadPreferences()
    const saved = await readBiometricPin()
    setBiometricReady(prefs.biometricEnabled && Boolean(saved))
  }, [])

  useEffect(() => {
    let alive = true
    void Promise.all([readProtectedMeta(), refreshBiometricState()]).then(([meta]) => {
      if (!alive) return
      setStatus(meta ? 'locked' : 'setup')
    })
    return () => {
      alive = false
    }
  }, [refreshBiometricState, setStatus])

  /** 在调起系统文件选择器、分享或生物识别弹窗期间临时阻止主视图卸载。 */
  const runWithExternalActivity = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    externalActivityCountRef.current += 1
    try {
      return await fn()
    } finally {
      // 给 Android Activity 切回前台留一点缓冲再恢复挂起监听
      setTimeout(() => {
        externalActivityCountRef.current = Math.max(0, externalActivityCountRef.current - 1)
      }, 300)
    }
  }, [])

  const setupPin = useCallback(
    async (pin: string) => {
      setBusy(true)
      try {
        const { meta, dek } = await createVault(pin)
        await writeProtectedMeta(meta)
        activateDek(dek)
      } finally {
        setBusy(false)
      }
    },
    [activateDek],
  )

  const unlock = useCallback(
    async (pin: string) => {
      setBusy(true)
      try {
        const meta = await readProtectedMeta()
        if (!meta) throw new Error('保险库不存在')
        activateDek(await unlockVault(pin, meta))
      } finally {
        setBusy(false)
      }
    },
    [activateDek],
  )

  /** 仅校验输入 PIN 是否正确，不改变解锁状态。 */
  const verifyPin = useCallback(async (pin: string): Promise<boolean> => {
    const meta = await readProtectedMeta()
    if (!meta) return false
    try {
      await unlockVault(pin, meta)
      return true
    } catch (err) {
      if (err instanceof WrongPinError) return false
      throw err
    }
  }, [])

  const changePin = useCallback(async (oldPin: string, newPin: string) => {
    setBusy(true)
    try {
      const meta = await readProtectedMeta()
      if (!meta) throw new Error('保险库不存在')
      await writeProtectedMeta(await rewrapVault(oldPin, newPin, meta))
      // 如果开启了生物识别，同步更新 Keystore 里保存的凭据
      if (loadPreferences().biometricEnabled) {
        const saved = await readBiometricPin()
        if (saved) await writeBiometricPin(newPin)
      }
    } finally {
      setBusy(false)
    }
  }, [])

  const enableBiometric = useCallback(
    async (currentPin: string) => {
      const ok = await verifyPin(currentPin)
      if (!ok) throw new WrongPinError()
      const verified = await runWithExternalActivity(() =>
        promptBiometric('开启生物识别解锁', '验证后即可使用指纹或面容秒开卡包'),
      )
      if (!verified) throw new Error('生物识别验证未通过')
      await writeBiometricPin(currentPin)
      savePreferences({ biometricEnabled: true })
      setBiometricReady(true)
    },
    [runWithExternalActivity, verifyPin],
  )

  const disableBiometric = useCallback(async () => {
    await removeBiometricPin()
    savePreferences({ biometricEnabled: false })
    setBiometricReady(false)
  }, [])

  const unlockWithBiometric = useCallback(async (): Promise<boolean> => {
    if (!biometricReady) return false
    const verified = await runWithExternalActivity(() =>
      promptBiometric('解锁卡包', '验证指纹或面容以查看卡片'),
    )
    if (!verified) return false
    const savedPin = await readBiometricPin()
    if (!savedPin) {
      setBiometricReady(false)
      return false
    }
    setBusy(true)
    try {
      const meta = await readProtectedMeta()
      if (!meta) return false
      activateDek(await unlockVault(savedPin, meta))
      return true
    } catch {
      // 凭据已失效时自动关闭，由 PIN 兜底
      await disableBiometric()
      return false
    } finally {
      setBusy(false)
    }
  }, [activateDek, biometricReady, disableBiometric, runWithExternalActivity])

  const resetAll = useCallback(async () => {
    setBusy(true)
    try {
      clearTimer()
      suspensionRef.current = null
      await removeBiometricPin()
      await removeProtectedMeta()
      await destroyEverything()
      savePreferences({ biometricEnabled: false })
      setBiometricReady(false)
      dekRef.current = null
      setStatus('setup')
    } finally {
      setBusy(false)
    }
  }, [clearTimer, setStatus])

  useEffect(() => {
    const maybeResume = () => {
      if (documentVisibleRef.current && appActiveRef.current) resume()
    }
    const onVisibility = () => {
      documentVisibleRef.current = document.visibilityState !== 'hidden'
      if (documentVisibleRef.current) maybeResume()
      else suspend()
    }

    document.addEventListener('visibilitychange', onVisibility)
    const nativeListener = App.addListener('appStateChange', ({ isActive }) => {
      appActiveRef.current = isActive
      if (isActive) maybeResume()
      else suspend()
    })

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      void nativeListener.then((handle) => handle.remove()).catch(() => {})
      clearTimer()
      suspensionRef.current = null
      dekRef.current = null
    }
  }, [clearTimer, resume, suspend])

  return {
    status,
    busy,
    session,
    biometricAvailable,
    biometricReady,
    getDek: () => (statusRef.current === 'unlocked' ? dekRef.current : null),
    setupPin,
    unlock,
    verifyPin,
    lock: hardLock,
    changePin,
    enableBiometric,
    disableBiometric,
    unlockWithBiometric,
    runWithExternalActivity,
    resetAll,
  }
}

export { WrongPinError }

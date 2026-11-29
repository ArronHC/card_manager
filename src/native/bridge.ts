import { Capacitor, registerPlugin } from '@capacitor/core'

interface CardManagerNativePlugin {
  setScreenSecurity(options: { enabled: boolean }): Promise<void>
  isBiometricAvailable(): Promise<{ available: boolean; reason?: string }>
  authenticateBiometric(options: {
    title: string
    subtitle?: string
    negativeButtonText?: string
  }): Promise<{ verified: boolean }>
  saveBackupFile(options: {
    filename: string
    content: string
  }): Promise<{ saved: boolean; cancelled?: boolean }>
  openBackupFile(): Promise<{
    content?: string
    name?: string
    cancelled?: boolean
  }>
}

const Native = registerPlugin<CardManagerNativePlugin>('CardManagerNative')

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

/** 动态开关 Android FLAG_SECURE 防截屏。浏览器端静默忽略。 */
export async function applyScreenSecurity(enabled: boolean): Promise<void> {
  if (!isNativeAndroid()) return
  try {
    await Native.setScreenSecurity({ enabled })
  } catch {
    // 忽略旧环境不支持时的异常
  }
}

export async function checkBiometricAvailable(): Promise<{
  available: boolean
  reason?: string
}> {
  if (!isNativeAndroid()) {
    return { available: false, reason: '仅在 Android 设备上可用' }
  }
  try {
    return await Native.isBiometricAvailable()
  } catch {
    return { available: false, reason: '当前设备暂不支持生物识别' }
  }
}

export async function promptBiometric(
  title: string,
  subtitle?: string,
): Promise<boolean> {
  if (!isNativeAndroid()) return false
  try {
    const res = await Native.authenticateBiometric({
      title,
      subtitle,
      negativeButtonText: '使用 PIN',
    })
    return Boolean(res.verified)
  } catch {
    return false
  }
}

/** 导出 .cmvault 文件：Android 走 SAF 系统保存，浏览器走下载。 */
export async function exportBackupFile(
  filename: string,
  content: string,
): Promise<{ saved: boolean; cancelled?: boolean }> {
  if (isNativeAndroid()) {
    return Native.saveBackupFile({ filename, content })
  }

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    return { saved: true }
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/** 导入 .cmvault 文件：Android 走 SAF 系统选择器，浏览器走隐藏 file input。 */
export async function pickBackupFile(): Promise<{
  content?: string
  name?: string
  cancelled?: boolean
}> {
  if (isNativeAndroid()) {
    return Native.openBackupFile()
  }

  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.cmvault,.json,application/json'
    input.style.display = 'none'

    let settled = false
    const finish = (result: { content?: string; name?: string; cancelled?: boolean }) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(result)
    }

    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (!file) {
        finish({ cancelled: true })
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        finish({
          content: typeof reader.result === 'string' ? reader.result : '',
          name: file.name,
        })
      }
      reader.onerror = () => finish({ cancelled: true })
      reader.readAsText(file, 'utf-8')
    })

    input.addEventListener('cancel', () => finish({ cancelled: true }))

    document.body.appendChild(input)
    input.click()
  })
}

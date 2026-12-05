import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  DEFAULT_CARD_QUAD,
  type OcrResult,
  type ScanCaptureNativeResult,
  type ScanQuad,
  type ScanSide,
} from '../scan/types'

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
  startCardCameraScan(options: {
    side?: ScanSide
    screenSecurity?: boolean
    autoCapture?: boolean
  }): Promise<ScanCaptureNativeResult>
  pickCardScanImage(options: {
    side?: ScanSide
  }): Promise<ScanCaptureNativeResult>
  recognizeCardScan(options: {
    sessionId: string
    quad: ScanQuad
    rotation?: 0 | 90 | 180 | 270
    side?: ScanSide
    keepSession?: boolean
  }): Promise<OcrResult>
  discardCardScan(options: {
    sessionId?: string
  }): Promise<{ cleared: boolean }>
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

/** 启动 Android 原生 CameraX 卡片实时扫描（自动框选 + 自动抓拍）。 */
export async function startCardCameraScan(options: {
  side?: ScanSide
  screenSecurity?: boolean
  autoCapture?: boolean
} = {}): Promise<ScanCaptureNativeResult> {
  if (!isNativeAndroid()) {
    return {
      error: '实时相机扫描仅在 Android 端可用，请在电脑浏览器中使用「从相册选图」调试框选流程',
    }
  }
  return Native.startCardCameraScan({
    side: options.side ?? 'front',
    screenSecurity: options.screenSecurity ?? false,
    autoCapture: options.autoCapture ?? true,
  })
}

/** 从相册/系统文件选择器导入一张卡面照片并自动检测四边形边界。 */
export async function pickCardScanImage(options: {
  side?: ScanSide
} = {}): Promise<ScanCaptureNativeResult> {
  const side = options.side ?? 'front'
  if (isNativeAndroid()) {
    return Native.pickCardScanImage({ side })
  }

  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.style.display = 'none'

    let settled = false
    const finish = (result: ScanCaptureNativeResult) => {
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
        const dataUrl = typeof reader.result === 'string' ? reader.result : ''
        if (!dataUrl) {
          finish({ error: '无法读取所选图片' })
          return
        }
        const img = new Image()
        img.onload = () => {
          finish({
            sessionId: `web-${Date.now()}`,
            imageDataUrl: dataUrl,
            width: img.naturalWidth || 1280,
            height: img.naturalHeight || 808,
            quad: DEFAULT_CARD_QUAD.map((p) => ({ ...p })) as ScanQuad,
            quadDetected: false,
            side,
            source: 'gallery',
          })
        }
        img.onerror = () => finish({ error: '图片解码失败' })
        img.src = dataUrl
      }
      reader.onerror = () => finish({ error: '读取图片失败' })
      reader.readAsDataURL(file)
    })

    input.addEventListener('cancel', () => finish({ cancelled: true }))
    document.body.appendChild(input)
    input.click()
  })
}

/** 对临时会话图片执行透视校正与离线 ML Kit 文字识别（默认阅后即焚删除原图）。 */
export async function recognizeCardScan(options: {
  sessionId: string
  quad: ScanQuad
  rotation?: 0 | 90 | 180 | 270
  side?: ScanSide
  keepSession?: boolean
}): Promise<OcrResult> {
  if (!isNativeAndroid()) {
    throw new Error('离线文字识别依赖 Android 原生 ML Kit 引擎，请在 Android 设备或模拟器中运行')
  }
  return Native.recognizeCardScan({
    sessionId: options.sessionId,
    quad: options.quad,
    rotation: options.rotation ?? 0,
    side: options.side ?? 'front',
    keepSession: options.keepSession ?? false,
  })
}

/** 立即销毁未识别或已取消的扫描临时图片（阅后即焚兜底）。 */
export async function discardCardScan(sessionId?: string): Promise<void> {
  if (!isNativeAndroid()) return
  try {
    await Native.discardCardScan(sessionId ? { sessionId } : {})
  } catch {
    // 清理失败不阻断界面关闭
  }
}

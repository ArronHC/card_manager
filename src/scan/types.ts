import type { BankKey } from '../bin/banks'
import type { CardType } from '../data/types'

/** 扫描模式：银行卡正面、银行卡背面（补录 CVV）或证件卡。 */
export type ScanSide = 'front' | 'back' | 'id'

/** 归一化图像坐标（0..1，左上角为原点）。 */
export interface ScanPoint {
  x: number
  y: number
}

/** 顺时针四顶点：[左上, 右上, 右下, 左下]。 */
export type ScanQuad = [ScanPoint, ScanPoint, ScanPoint, ScanPoint]

/** 默认居中标准银行卡比例（85.6:53.98 ≈ 1.586）的兜底框选区域。 */
export const DEFAULT_CARD_QUAD: ScanQuad = [
  { x: 0.08, y: 0.24 },
  { x: 0.92, y: 0.24 },
  { x: 0.92, y: 0.76 },
  { x: 0.08, y: 0.76 },
]

/** 原生拍照或相册选图返回的临时扫描会话（仅存于私有缓存，识别/取消后立即销毁）。 */
export interface ScanCaptureSession {
  sessionId: string
  imageDataUrl: string
  width: number
  height: number
  quad: ScanQuad
  quadDetected: boolean
  side: ScanSide
  source: 'camera' | 'gallery' | 'web'
}

export interface ScanCaptureNativeResult {
  cancelled?: boolean
  fallbackToGallery?: boolean
  error?: string
  sessionId?: string
  imageDataUrl?: string
  width?: number
  height?: number
  quad?: ScanQuad
  quadDetected?: boolean
  side?: ScanSide
  source?: 'camera' | 'gallery'
}

/** OCR 文本行在透视校正图上的归一化包围盒（0..1）。 */
export interface OcrBox {
  left: number
  top: number
  right: number
  bottom: number
}

export interface OcrLine {
  text: string
  box?: OcrBox
}

export interface OcrResult {
  lines: OcrLine[]
  fullText: string
  durationMs: number
}

export type CardFieldConfidence = 'high' | 'medium' | 'low'

/** 卡面文字结构化解析结果。 */
export interface ParsedCardScan {
  /** 归一化后的纯卡号/证件号（银行卡仅数字，身份证号允许末尾 X） */
  cardNumber?: string
  /** 适合展示的格式化卡号 */
  cardNumberFormatted?: string
  /** 银行卡 Luhn 校验状态 */
  luhnValid?: boolean | null
  /** 规范化后的有效期 MM/YY */
  expiry?: string
  /** 持卡人或证件姓名 */
  holder?: string
  /** 背面安全码 CVV/CVN2 */
  cvv?: string
  /** 命中的内置发卡行 key */
  bankKey?: BankKey
  /** 识别到的发卡行名称 */
  bankName?: string
  /** 推断的卡片类型 */
  cardType?: CardType
  /** 推荐卡片名称 */
  suggestedNickname?: string
  /** 识别到的证件号（若是证件卡也会同步写入 cardNumber） */
  idNumber?: string
  /** 原始 OCR 拼接全文，供用户折叠查看 */
  rawText: string
  /** 识别提示/核对提醒 */
  warnings: string[]
  /** 字段置信度 */
  confidence: {
    cardNumber?: CardFieldConfidence
    expiry?: CardFieldConfidence
    holder?: CardFieldConfidence
    cvv?: CardFieldConfidence
    bank?: CardFieldConfidence
  }
}

/** 扫描核对完成后回填给 CardForm 的增量字段。 */
export interface CardScanPatch {
  fullNumber?: string
  bankKey?: BankKey
  bankName?: string
  cardType?: CardType
  nickname?: string
  holder?: string
  expiry?: string
  cvv?: string
  note?: string
}

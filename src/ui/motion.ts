import type { Transition } from 'motion/react'

/**
 * Apple Wallet 风格动效常量：
 * 快起慢收、临界阻尼、零廉价弹跳，所有动画严格运行在 GPU transform/opacity 上。
 */

/** Apple 原生感缓动曲线（用于纯位移、景深缩放与遮罩渐隐） */
export const EASE_APPLE = [0.22, 1, 0.36, 1] as const

/** 底部 Sheet / 主抽屉：临界阻尼，沉稳克制零晃动 */
export const SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 42,
  mass: 0.95,
}

/** 底层页面景深后退（Sheet 打开时主视图微缩退后） */
export const TRANSITION_DEPTH: Transition = {
  duration: 0.36,
  ease: EASE_APPLE,
}

/** 卡片原位抽出进入详情：顺滑、有力、零过冲 */
export const SPRING_CARD_EXTRACT: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 35,
  mass: 0.9,
}

/** 3D 翻面：偏重实体卡质感，稳定流畅 */
export const SPRING_FLIP: Transition = {
  type: 'spring',
  stiffness: 230,
  damping: 28,
  mass: 1.05,
}

/** 卡面轻触微倾：柔和跟手、松手自然归位 */
export const SPRING_TILT: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 26,
  mass: 0.55,
}

/** 按压、胶囊高亮、小元素反馈 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.6,
}

/** 列表/卡片错落入场 */
export const TRANSITION_STAGGER: Transition = {
  duration: 0.32,
  ease: EASE_APPLE,
}

/** reduced-motion 降级 */
export const REDUCED: Transition = { duration: 0.12, ease: 'easeOut' }

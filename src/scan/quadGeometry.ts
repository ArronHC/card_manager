import type { ScanQuad } from './types'

export type CropRotation = 0 | 90 | 180 | 270

function clamp01(v: number): number {
  return Math.max(0.01, Math.min(0.99, v))
}

/** 顺时针旋转 90° 后把归一化四顶点同步映射到新坐标系，保持 [TL, TR, BR, BL] 顺序。 */
export function rotateQuadCW(quad: ScanQuad): ScanQuad {
  const mapped = quad.map((p) => ({
    x: clamp01(1 - p.y),
    y: clamp01(p.x),
  })) as ScanQuad
  // 原 BL(3) 变成新 TL(0)，TL(0)→TR(1)，TR(1)→BR(2)，BR(2)→BL(3)
  return [mapped[3], mapped[0], mapped[1], mapped[2]]
}

/** 校验顺时针四边形是否为凸且不自交。 */
export function isConvexQuad(q: ScanQuad): boolean {
  let sign = 0
  for (let i = 0; i < 4; i += 1) {
    const a = q[i]
    const b = q[(i + 1) % 4]
    const c = q[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-5) return false
    const s = cross > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (sign !== s) return false
  }
  return true
}

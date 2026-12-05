import { describe, expect, it } from 'vitest'
import { isConvexQuad, rotateQuadCW } from './quadGeometry'
import { DEFAULT_CARD_QUAD, type ScanQuad } from './types'

describe('quadGeometry', () => {
  it('detects convex and non-convex quads', () => {
    expect(isConvexQuad(DEFAULT_CARD_QUAD)).toBe(true)

    const bowtie: ScanQuad = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
    ]
    expect(isConvexQuad(bowtie)).toBe(false)
  })

  it('rotates quad 90° clockwise four times back to original', () => {
    const start: ScanQuad = [
      { x: 0.1, y: 0.2 },
      { x: 0.85, y: 0.22 },
      { x: 0.82, y: 0.78 },
      { x: 0.12, y: 0.75 },
    ]
    let cur = start
    for (let i = 0; i < 4; i += 1) {
      cur = rotateQuadCW(cur)
      expect(isConvexQuad(cur)).toBe(true)
    }
    for (let i = 0; i < 4; i += 1) {
      expect(cur[i].x).toBeCloseTo(start[i].x, 5)
      expect(cur[i].y).toBeCloseTo(start[i].y, 5)
    }
  })
})

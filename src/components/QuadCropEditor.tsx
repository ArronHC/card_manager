import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isConvexQuad, type CropRotation } from '../scan/quadGeometry'
import type { ScanPoint, ScanQuad } from '../scan/types'
import { tapLight } from '../ui/haptics'
import './QuadCropEditor.css'

function clamp01(v: number): number {
  return Math.max(0.01, Math.min(0.99, v))
}

const CORNER_LABELS = ['左上角', '右上角', '右下角', '左下角'] as const

export function QuadCropEditor({
  imageDataUrl,
  naturalWidth,
  naturalHeight,
  rotation,
  quad,
  quadDetected,
  onChange,
  onRotate,
  onReset,
  onFullFrame,
}: {
  imageDataUrl: string
  naturalWidth: number
  naturalHeight: number
  rotation: CropRotation
  quad: ScanQuad
  quadDetected: boolean
  onChange: (next: ScanQuad) => void
  onRotate: () => void
  onReset: () => void
  onFullFrame: () => void
}) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const imageCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null)
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null)
  const [stageRect, setStageRect] = useState({ width: 320, height: 220 })

  const effectiveSize = useMemo(() => {
    const w = Math.max(1, naturalWidth)
    const h = Math.max(1, naturalHeight)
    return rotation === 90 || rotation === 270
      ? { width: h, height: w }
      : { width: w, height: h }
  }, [naturalWidth, naturalHeight, rotation])

  const convex = useMemo(() => isConvexQuad(quad), [quad])

  // 加载预览图到内存 Image 对象（使用 state 确保每次切换图片必触发画布重绘）
  useEffect(() => {
    let cancelled = false
    setLoadedImg(null)
    const img = new Image()
    img.onload = () => {
      if (!cancelled) setLoadedImg(img)
    }
    img.src = imageDataUrl
    return () => {
      cancelled = true
      img.onload = null
    }
  }, [imageDataUrl])

  // 渲染旋转后的底图到 canvas（坐标系与 quad 严格 1:1 对齐）
  useEffect(() => {
    const canvas = imageCanvasRef.current
    if (!canvas || !loadedImg) return

    const maxCanvasSide = 1200
    const scale = Math.min(1, maxCanvasSide / Math.max(effectiveSize.width, effectiveSize.height))
    const cw = Math.max(1, Math.round(effectiveSize.width * scale))
    const ch = Math.max(1, Math.round(effectiveSize.height * scale))
    canvas.width = cw
    canvas.height = ch

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.save()
    ctx.clearRect(0, 0, cw, ch)
    ctx.translate(cw / 2, ch / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    const drawW = rotation === 90 || rotation === 270 ? ch : cw
    const drawH = rotation === 90 || rotation === 270 ? cw : ch
    ctx.drawImage(loadedImg, -drawW / 2, -drawH / 2, drawW, drawH)
    ctx.restore()
  }, [effectiveSize.height, effectiveSize.width, loadedImg, rotation])

  // 监听舞台尺寸，确保 SVG 像素坐标与触摸坐标精准对齐
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setStageRect({ width: rect.width, height: rect.height })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [effectiveSize.width, effectiveSize.height])

  // 拖拽时实时绘制放大镜（2.4x 局部图像 + 准星 + 边线）
  useEffect(() => {
    if (draggingIdx === null) return
    const loupe = loupeCanvasRef.current
    const src = imageCanvasRef.current
    if (!loupe || !src || src.width === 0 || src.height === 0) return

    const size = 184
    loupe.width = size
    loupe.height = size
    const ctx = loupe.getContext('2d')
    if (!ctx) return

    const pt = quad[draggingIdx]
    const cx = pt.x * src.width
    const cy = pt.y * src.height
    const cropRadius = Math.min(src.width, src.height) * 0.14

    ctx.fillStyle = '#0b0b0f'
    ctx.fillRect(0, 0, size, size)
    ctx.drawImage(
      src,
      cx - cropRadius,
      cy - cropRadius,
      cropRadius * 2,
      cropRadius * 2,
      0,
      0,
      size,
      size,
    )

    // 在放大镜里同步画出汇集于当前角点的两条边
    const prevPt = quad[(draggingIdx + 3) % 4]
    const nextPt = quad[(draggingIdx + 1) % 4]
    const mapToLoupe = (p: ScanPoint) => ({
      x: ((p.x * src.width - (cx - cropRadius)) / (cropRadius * 2)) * size,
      y: ((p.y * src.height - (cy - cropRadius)) / (cropRadius * 2)) * size,
    })
    const lp = mapToLoupe(prevPt)
    const ln = mapToLoupe(nextPt)

    ctx.strokeStyle = convex ? '#30d158' : '#ff9f0a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(lp.x, lp.y)
    ctx.lineTo(size / 2, size / 2)
    ctx.lineTo(ln.x, ln.y)
    ctx.stroke()

    // 中心十字准星
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(size / 2 - 14, size / 2)
    ctx.lineTo(size / 2 + 14, size / 2)
    ctx.moveTo(size / 2, size / 2 - 14)
    ctx.lineTo(size / 2, size / 2 + 14)
    ctx.stroke()
  }, [convex, draggingIdx, quad])

  const updatePointFromEvent = useCallback(
    (idx: number, clientX: number, clientY: number) => {
      const el = stageRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const nx = clamp01((clientX - rect.left) / rect.width)
      const ny = clamp01((clientY - rect.top) / rect.height)
      const next = quad.map((p, i) => (i === idx ? { x: nx, y: ny } : p)) as ScanQuad
      onChange(next)
    },
    [onChange, quad],
  )

  const handlePointerDown = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    tapLight()
    setDraggingIdx(idx)
    updatePointFromEvent(idx, e.clientX, e.clientY)
  }

  const handlePointerMove = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingIdx !== idx) return
    e.preventDefault()
    updatePointFromEvent(idx, e.clientX, e.clientY)
  }

  const handlePointerUp = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingIdx !== idx) return
    e.preventDefault()
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setDraggingIdx(null)
  }

  const pts = quad.map((p) => ({
    x: p.x * stageRect.width,
    y: p.y * stageRect.height,
  }))
  const polyPath = `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y} L ${pts[2].x} ${pts[2].y} L ${pts[3].x} ${pts[3].y} Z`
  const maskPath = `M 0 0 H ${stageRect.width} V ${stageRect.height} H 0 Z ${polyPath}`
  const strokeColor = convex ? '#30d158' : '#ff9f0a'
  const loupeOnRight = draggingIdx !== null && quad[draggingIdx].x < 0.5

  return (
    <div className="quad-crop">
      <div className="quad-crop__status-bar">
        <span
          className={`quad-crop__status-dot${
            !convex
              ? ' quad-crop__status-dot--warn'
              : quadDetected
                ? ' quad-crop__status-dot--ok'
                : ' quad-crop__status-dot--manual'
          }`}
        />
        <span className="quad-crop__status-text">
          {!convex
            ? '选区顶点存在交叉，请调整为标准四边形'
            : quadDetected
              ? '已自动框选卡片边缘，可拖动四角精准微调'
              : '未检测到清晰边框，请拖动四角对齐卡片'}
        </span>
      </div>

      <div className="quad-crop__viewport">
        <div
          ref={stageRef}
          className="quad-crop__stage"
          style={{
            aspectRatio: `${effectiveSize.width} / ${effectiveSize.height}`,
          }}
        >
          <canvas ref={imageCanvasRef} className="quad-crop__canvas" />

          <svg
            className="quad-crop__overlay"
            viewBox={`0 0 ${stageRect.width} ${stageRect.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={maskPath} fill="rgba(4, 6, 12, 0.58)" fillRule="evenodd" />
            <path
              d={polyPath}
              fill="rgba(48, 209, 88, 0.06)"
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            {/* 四边中点微标 */}
            {pts.map((p, i) => {
              const next = pts[(i + 1) % 4]
              const mx = (p.x + next.x) / 2
              const my = (p.y + next.y) / 2
              return (
                <circle
                  key={`mid-${i}`}
                  cx={mx}
                  cy={my}
                  r="3.2"
                  fill={strokeColor}
                  opacity="0.85"
                />
              )
            })}
          </svg>

          {quad.map((pt, idx) => (
            <button
              key={idx}
              type="button"
              className={`quad-crop__handle${draggingIdx === idx ? ' quad-crop__handle--active' : ''}${
                !convex ? ' quad-crop__handle--warn' : ''
              }`}
              style={{
                left: `${pt.x * 100}%`,
                top: `${pt.y * 100}%`,
              }}
              aria-label={`拖动调整${CORNER_LABELS[idx]}`}
              onPointerDown={(e) => handlePointerDown(idx, e)}
              onPointerMove={(e) => handlePointerMove(idx, e)}
              onPointerUp={(e) => handlePointerUp(idx, e)}
              onPointerCancel={(e) => handlePointerUp(idx, e)}
            >
              <span className="quad-crop__handle-dot" />
            </button>
          ))}

          {draggingIdx !== null && (
            <div
              className={`quad-crop__loupe${loupeOnRight ? ' quad-crop__loupe--right' : ''}`}
              aria-hidden="true"
            >
              <canvas ref={loupeCanvasRef} className="quad-crop__loupe-canvas" />
            </div>
          )}
        </div>
      </div>

      <div className="quad-crop__toolbar">
        <button
          type="button"
          className="quad-crop__tool-btn"
          onClick={() => {
            tapLight()
            onRotate()
          }}
        >
          <RotateIcon />
          <span>旋转 90°</span>
        </button>
        <button
          type="button"
          className="quad-crop__tool-btn"
          onClick={() => {
            tapLight()
            onReset()
          }}
        >
          <ResetIcon />
          <span>重置框选</span>
        </button>
        <button
          type="button"
          className="quad-crop__tool-btn"
          onClick={() => {
            tapLight()
            onFullFrame()
          }}
        >
          <FullFrameIcon />
          <span>全图</span>
        </button>
      </div>
    </div>
  )
}

function RotateIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 12a9 9 0 1 1-2.64-6.36L21 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21 3v5h-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ResetIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  )
}

function FullFrameIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="3.5"
        y="5"
        width="17"
        height="14"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  )
}

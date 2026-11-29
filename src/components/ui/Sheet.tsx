import {
  animate,
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { EASE_APPLE, REDUCED, SPRING } from '../../ui/motion'
import './Sheet.css'

/**
 * 底部弹层：
 * - 仅顶部拖拽把手与标题栏触发下拉关闭（dragListener={false} + useDragControls），
 *   彻底避免吞掉内部滚动与子元素拖拽（如排序手柄）。
 * - 遮罩入退场层与手势跟手层解耦，避免下拉关闭时遮罩反向拉黑。
 */
export function Sheet({
  open,
  title,
  onClose,
  leading,
  trailing,
  zIndex = 50,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  leading?: ReactNode
  trailing?: ReactNode
  zIndex?: number
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const dragControls = useDragControls()
  const dragY = useMotionValue(0)
  const scrimDragOpacity = useTransform(dragY, [0, 320], [1, 0.2])

  useEffect(() => {
    if (open) {
      dragY.stop()
      dragY.set(0)
    }
  }, [open, dragY])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="sheet-root"
          style={{ position: 'fixed', inset: 0, zIndex }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: EASE_APPLE }}
        >
          <motion.div
            className="sheet__scrim"
            style={{ zIndex, opacity: reduced ? 1 : scrimDragOpacity }}
            onClick={onClose}
          />
          <motion.div
            className="sheet"
            style={{ zIndex: zIndex + 1, y: reduced ? 0 : dragY }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduced ? { opacity: 0 } : { y: '100%' }}
            animate={reduced ? { opacity: 1 } : { y: 0 }}
            exit={reduced ? { opacity: 0 } : { y: '100%' }}
            transition={reduced ? REDUCED : SPRING}
            drag={reduced ? false : 'y'}
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 500 }}
            dragElastic={{ top: 0.04, bottom: 0.2 }}
            dragMomentum={false}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 720) {
                onClose()
              } else {
                void animate(dragY, 0, SPRING)
              }
            }}
          >
            <div
              className="sheet__drag-zone"
              onPointerDown={(e) => {
                if (reduced) return
                if ((e.target as HTMLElement).closest('button')) return
                dragControls.start(e)
              }}
            >
              <div className="sheet__grabber" aria-hidden="true" />
              <div className="sheet__head">
                <div style={{ minWidth: 64, textAlign: 'left' }}>
                  {leading ?? (
                    <button className="sheet__action sheet__action--muted" onClick={onClose}>
                      取消
                    </button>
                  )}
                </div>
                <h2 className="sheet__title">{title}</h2>
                <div style={{ minWidth: 64, textAlign: 'right' }}>{trailing}</div>
              </div>
            </div>
            <div className="sheet__body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

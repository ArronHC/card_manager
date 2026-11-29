import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { WrongPinError } from '../hooks/useVault'
import { notifyError, notifySuccess, tapLight } from '../ui/haptics'
import { REDUCED, SPRING_SNAPPY } from '../ui/motion'
import { Sheet } from './ui/Sheet'
import './ChangePinSheet.css'

const PIN_LENGTH = 6

type Stage = 'old' | 'new' | 'confirm'

export function ChangePinSheet({
  open,
  mode = 'change',
  onClose,
  onVerifyPin,
  onChangePin,
  onVerifiedForBiometric,
}: {
  open: boolean
  /** change: 修改 PIN 三步流程；verify-biometric: 验证当前 PIN 以开启生物识别 */
  mode?: 'change' | 'verify-biometric'
  onClose: () => void
  onVerifyPin: (pin: string) => Promise<boolean>
  onChangePin?: (oldPin: string, newPin: string) => Promise<void>
  onVerifiedForBiometric?: (pin: string) => Promise<void>
}) {
  const reduced = useReducedMotion()
  const [stage, setStage] = useState<Stage>('old')
  const [pin, setPin] = useState('')
  const [oldPin, setOldPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shake, setShake] = useState(0)
  const pinRef = useRef('')

  const resetInput = useCallback(() => {
    pinRef.current = ''
    setPin('')
  }, [])

  useEffect(() => {
    if (!open) return
    setStage('old')
    setOldPin('')
    setNewPin('')
    setBusy(false)
    setError('')
    resetInput()
  }, [open, mode, resetInput])

  const fail = useCallback(
    (msg: string) => {
      setError(msg)
      resetInput()
      setShake((n) => n + 1)
      notifyError()
    },
    [resetInput],
  )

  const submit = useCallback(
    async (value: string) => {
      if (stage === 'old') {
        setBusy(true)
        try {
          if (mode === 'verify-biometric') {
            if (onVerifiedForBiometric) {
              await onVerifiedForBiometric(value)
              notifySuccess()
              onClose()
            }
            return
          }
          const ok = await onVerifyPin(value)
          if (!ok) {
            fail('当前 PIN 不正确')
            return
          }
          setOldPin(value)
          resetInput()
          setError('')
          setStage('new')
          tapLight()
        } catch (err) {
          fail(err instanceof WrongPinError ? '当前 PIN 不正确' : (err instanceof Error ? err.message : '验证失败'))
        } finally {
          setBusy(false)
        }
        return
      }

      if (stage === 'new') {
        if (value === oldPin) {
          fail('新 PIN 不能与当前 PIN 相同')
          return
        }
        setNewPin(value)
        resetInput()
        setError('')
        setStage('confirm')
        tapLight()
        return
      }

      if (value !== newPin) {
        setStage('new')
        setNewPin('')
        fail('两次输入不一致，请重新输入新 PIN')
        return
      }

      if (!onChangePin) return
      setBusy(true)
      try {
        await onChangePin(oldPin, value)
        notifySuccess()
        onClose()
      } catch (err) {
        fail(err instanceof WrongPinError ? '当前 PIN 校验失败' : '修改 PIN 失败')
      } finally {
        setBusy(false)
      }
    },
    [
      stage,
      mode,
      oldPin,
      newPin,
      onVerifyPin,
      onChangePin,
      onVerifiedForBiometric,
      onClose,
      fail,
      resetInput,
    ],
  )

  const press = useCallback(
    (digit: string) => {
      if (busy || pinRef.current.length >= PIN_LENGTH) return
      tapLight()
      setError('')
      const next = pinRef.current + digit
      pinRef.current = next
      setPin(next)
      if (next.length === PIN_LENGTH) {
        setTimeout(() => void submit(next), 110)
      }
    },
    [busy, submit],
  )

  const backspace = useCallback(() => {
    if (busy || !pinRef.current) return
    tapLight()
    pinRef.current = pinRef.current.slice(0, -1)
    setPin(pinRef.current)
  }, [busy])

  const sheetTitle = mode === 'verify-biometric' ? '验证当前 PIN' : '修改 PIN'
  const prompt =
    mode === 'verify-biometric'
      ? '输入当前 6 位 PIN 后，再验证指纹/面容以开启'
      : stage === 'old'
        ? '请输入当前的 6 位 PIN'
        : stage === 'new'
          ? '请输入新的 6 位 PIN'
          : '请再次输入新 PIN 确认'

  return (
    <Sheet open={open} title={sheetTitle} onClose={onClose} zIndex={70}>
      <div className="pin-sheet">
        {mode === 'change' && (
          <div className="pin-sheet__steps" aria-hidden="true">
            <span className={`pin-sheet__step${stage === 'old' ? ' pin-sheet__step--active' : ' pin-sheet__step--done'}`}>1. 验证旧 PIN</span>
            <span className={`pin-sheet__step${stage === 'new' ? ' pin-sheet__step--active' : stage === 'confirm' ? ' pin-sheet__step--done' : ''}`}>2. 新 PIN</span>
            <span className={`pin-sheet__step${stage === 'confirm' ? ' pin-sheet__step--active' : ''}`}>3. 确认</span>
          </div>
        )}

        <p className="pin-sheet__prompt">{prompt}</p>

        <motion.div
          className="pin-dots pin-sheet__dots"
          key={shake}
          animate={shake > 0 && !reduced ? { x: [0, -10, 9, -7, 5, 0] } : undefined}
          transition={{ duration: 0.42 }}
        >
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <motion.span
              key={i}
              className={`pin-dot${i < pin.length ? ' pin-dot--filled' : ''}`}
              animate={{ scale: i < pin.length ? 1.12 : 1 }}
              transition={reduced ? REDUCED : SPRING_SNAPPY}
            />
          ))}
        </motion.div>

        <p className="lock__error pin-sheet__error">{busy ? '验证处理中…' : error}</p>

        <div className="pin-pad pin-sheet__pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <motion.button
              type="button"
              key={d}
              className="pin-key pin-sheet__key"
              onClick={() => press(d)}
              disabled={busy}
              whileTap={reduced ? undefined : { scale: 0.92 }}
              transition={SPRING_SNAPPY}
            >
              {d}
            </motion.button>
          ))}
          <span />
          <motion.button
            type="button"
            className="pin-key pin-sheet__key"
            onClick={() => press('0')}
            disabled={busy}
            whileTap={reduced ? undefined : { scale: 0.92 }}
            transition={SPRING_SNAPPY}
          >
            0
          </motion.button>
          <motion.button
            type="button"
            className="pin-key pin-key--plain pin-sheet__key"
            onClick={backspace}
            disabled={busy || !pin}
            whileTap={reduced ? undefined : { scale: 0.92 }}
            transition={SPRING_SNAPPY}
          >
            删除
          </motion.button>
        </div>
      </div>
    </Sheet>
  )
}

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { isBusy, onBusy } from './api'
import { NAME } from './config'

/** 몰림을 줄이려고 사람마다 어긋난 간격(5~15초)으로 다시 확인한다. */
const nextWait = (tries: number) => {
  if (tries <= 0) return 5 + Math.floor(Math.random() * 5)
  if (tries === 1) return 7 + Math.floor(Math.random() * 5)
  return 10 + Math.floor(Math.random() * 6)
}

/** 서버가 429·503으로 연달아 튕길 때 기존 화면과 입력 내용을 그대로 둔 채 위에 덮는 접속 대기 화면. */
export function WaitingScreen({ onRetry }: { onRetry: () => Promise<void> }) {
  const busy = useSyncExternalStore(onBusy, isBusy)
  const box = useRef<HTMLDialogElement>(null)
  const tries = useRef(0)
  const running = useRef(false)
  const [left, setLeft] = useState(6)
  const [checking, setChecking] = useState(false)
  const [cooling, setCooling] = useState(false)
  const coolTimer = useRef(0)

  const retry = useCallback(async () => {
    if (running.current) return
    running.current = true
    setChecking(true)
    setCooling(true)
    clearTimeout(coolTimer.current)
    coolTimer.current = window.setTimeout(() => setCooling(false), 2000)
    try {
      await onRetry()
    } finally {
      running.current = false
      setChecking(false)
      if (isBusy()) {
        tries.current += 1
        setLeft(nextWait(tries.current))
      }
    }
  }, [onRetry])

  useEffect(() => {
    const el = box.current
    if (!el) return
    if (busy) {
      tries.current = 0
      setLeft(nextWait(0))
      if (!el.open) el.showModal()
      el.querySelector('h2')?.focus()
    } else {
      setLeft(nextWait(0)) // 0인 채로 두면 다음에 다시 몰릴 때 창이 뜨자마자 기다리지 않고 한 번 더 묻는다
      if (el.open) el.close()
    }
  }, [busy])

  useEffect(() => {
    if (!busy) return
    const id = window.setInterval(() => {
      if (document.hidden || running.current) return
      setLeft((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(id)
  }, [busy])

  useEffect(() => {
    if (!busy || left !== 0) return
    const go = () => { if (!document.hidden && !running.current) void retry() }
    go()
    document.addEventListener('visibilitychange', go)
    return () => document.removeEventListener('visibilitychange', go)
  }, [busy, left, retry])

  useEffect(() => () => clearTimeout(coolTimer.current), [])

  return (
    <dialog
      ref={box}
      className="wait-screen"
      aria-label="접속 대기 중"
      aria-live="polite"
      onCancel={(e) => { if (busy) e.preventDefault() }}
      onClose={() => { if (isBusy() && !box.current?.open) box.current?.showModal() }} // 뒤로 가기를 연달아 누르면 브라우저가 onCancel을 건너뛰고 닫으므로, 아직 대기 중이면 다시 띄운다
    >
      <div className="wait-inner">
        <div className="wait-brand"><img src="/hansung-logo.png" alt="" width="40" height="35" /><span>{NAME}</span></div>
        <div className="wait-spin" aria-hidden="true" />
        <h2 tabIndex={-1}>잠시만 기다려 주세요</h2>
        <p className="wait-lead">지금 접속이 한꺼번에 몰려<br />차례로 다시 연결하고 있어요.</p>
        <p className="wait-count" role="status">
          {checking ? '연결 상태 확인 중…' : `약 ${left}초 뒤 자동으로 다시 연결해요`}
        </p>
        <p className="hint">적으시던 내용은 그대로 남아 있어요.<br />앞선 버튼 요청이 저장되지 않았을 수 있으니,<br />연결된 뒤 화면을 한 번 확인해 주세요.</p>
        <button type="button" className="main" disabled={checking || cooling} onClick={() => void retry()}>
          {checking ? '확인하는 중…' : '지금 다시 연결'}
        </button>
      </div>
    </dialog>
  )
}

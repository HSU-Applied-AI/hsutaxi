import { useEffect, useRef } from 'react'
import { day } from './api'
import { jump, lateReceipt } from './notices'
import { onSubmit, useApp } from './ui'
import { WAY } from './way'

/** 닫으면 이만큼 지나서 다시 띄운다. */
const AGAIN = 3600e3
const key = (email: string) => `nudged:${email}`

/** 선배와 연결되고 한 시간이 지나도록 영수증을 안 올린 학생에게만 띄우는 창. onGo는 요청 화면을 새로 연다. */
export function ReceiptNudge({ at, onGo }: { at: string; onGo: () => void }) {
  const { me, state: s, tick } = useApp(), box = useRef<HTMLDialogElement>(null), typing = useRef(false), closed = useRef(0)
  const r = lateReceipt(me, s), email = me?.email ?? ''
  /** 브라우저가 닫힘을 늦게 알려 주는 사이에 또 뜨지 않게, 띄울 때와 닫을 때 바로 적는다. */
  const mark = () => { closed.current = Date.now(); try { localStorage.setItem(key(email), String(closed.current)) } catch { /* 저장을 막아 둔 브라우저 */ } }
  const shut = () => { mark(); box.current?.close() }
  // 무언가 적거나 사진을 고르던 화면에는 끼어들지 않는다. 화면을 옮기면 다시 띄울 수 있다.
  useEffect(() => {
    typing.current = false
    const touch = (e: Event) => { if ((e.target as Element).closest?.('main form')) typing.current = true }, kinds = ['pointerdown', 'input', 'change']
    kinds.forEach((k) => document.addEventListener(k, touch, true))
    return () => kinds.forEach((k) => document.removeEventListener(k, touch, true))
  }, [at])
  useEffect(() => {
    if (!r || typing.current || document.querySelector('dialog[open]')) return
    let last = closed.current
    try { last = Math.max(last, Number(localStorage.getItem(key(email)))) } catch { /* 저장을 막아 둔 브라우저 */ }
    if (Date.now() - last < AGAIN || !box.current) return
    mark(); box.current.showModal(); box.current.querySelector('h2')?.focus() // 첫 단추에 테두리가 켜지지 않고, 화면 읽기는 제목부터 읽는다
  }, [r?.id, tick, at, email])
  if (!r) return null
  const title = r.returned ? '영수증을 다시 올려 주세요' : '택시에서 내렸다면 영수증을 올려 주세요'
  return (
    <dialog ref={box} aria-label={title} onClose={mark}>
      <form onSubmit={onSubmit(() => { shut(); jump.way = r.way; onGo() })}>
        <h2 tabIndex={-1} style={{ outline: 0 }}>{title}</h2>
        {me!.requests.length > 1 && <p className="hint">{WAY[r.way].name}</p>}
        <p>{r.returned ?? '영수증을 올려야 선배가 택시비를 보낼 수 있어요.'}</p>
        {r.way === 'home' && !r.returned && <p>총회 참석 사진도 함께 올려 주세요.</p>}
        <p className="hint">{day(s.proofCloseAt)}까지 안 올리면 연결이 풀려요</p>
        <div className="row end">
          <button type="button" className="ghost" onClick={shut}>나중에</button>
          <button className="main">지금 올리기</button>
        </div>
      </form>
    </dialog>
  )
}

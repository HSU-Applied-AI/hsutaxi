import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, type Me, type State } from './api'

type App = { state: State; me: Me; tick: number; reload: () => Promise<void>; say: (text: string, bad?: boolean) => void }
export const AppContext = createContext<App | null>(null)
export const useApp = () => useContext(AppContext)!

/** 서버에 일을 시키고 결과를 알린 뒤 화면을 새로 맞춘다. 성공하면 true. */
export function useRun() {
  const { reload, say } = useApp()
  const [busy, setBusy] = useState(false)
  const run = async (job: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    try { await job(); if (done) say(done); return true } catch (e) { say((e as Error).message, true); return false } finally { await reload(); setBusy(false) }
  }
  return { busy, run }
}

/** 목록을 불러온다. 화면이 새로 맞춰질 때마다 다시 읽는다. */
export function useGet<T>(path: string) {
  const { tick } = useApp()
  const [got, setGot] = useState<{ data?: T; error?: string }>({})
  useEffect(() => {
    let live = true
    api<T>('GET', path).then((data) => live && setGot({ data }), (e: Error) => live && setGot((old) => ({ ...old, error: e.message })))
    return () => { live = false }
  }, [path, tick])
  return got
}

export const digits = (v: unknown) => Number(String(v ?? '').replace(/\D/g, ''))
/** 화면의 시각은 기기 설정과 상관없이 한국 시간으로 적고 읽는다. */
export const toKst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 16)
export const fromKst = (v: string) => new Date(`${v}:00+09:00`).toISOString()

export const onSubmit = (job: (f: Record<string, FormDataEntryValue>) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  job(Object.fromEntries(new FormData(e.currentTarget)))
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span className="label">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>
}
export function MoneyInput({ name, value, max }: { name: string; value?: number; max?: number }) {
  const [v, setV] = useState(value ? value.toLocaleString('ko-KR') : '')
  return (
    <span className="money">
      <input name={name} required inputMode="numeric" autoComplete="off" maxLength={11} value={v} placeholder={max ? `최대 ${max.toLocaleString('ko-KR')}` : ''} onChange={(e) => { const n = digits(e.target.value); setV(n ? n.toLocaleString('ko-KR') : '') }} />
      <span>원</span>
    </span>
  )
}

export function Notice({ tone = 'plain', title, children }: { tone?: 'plain' | 'warn'; title?: string; children: ReactNode }) {
  return <div className={`notice ${tone}`}>{title && <strong>{title}</strong>}<div>{children}</div></div>
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>
}
export function Loading({ error }: { error?: string }) {
  return error ? <Notice tone="warn">{error}</Notice> : <p className="loading" role="status">불러오는 중…</p>
}

/** 되돌리기 어려운 일은 한 번 더 묻는다. children이 있으면 그 칸의 값을 넘겨준다. */
export function AskButton({ label, title, text, yes, kind = 'ghost', disabled, onYes, children }: {
  label: string; title: string; text?: ReactNode; yes: string; kind?: 'main' | 'ghost' | 'quiet' | 'danger'; disabled?: boolean; onYes: (f: Record<string, FormDataEntryValue>) => void; children?: ReactNode
}) {
  const box = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className={kind} disabled={disabled} onClick={() => box.current?.showModal()}>{label}</button>
      <dialog ref={box} aria-label={title} onClick={(e) => { if (e.target === box.current) box.current.close() }}>
        <form onSubmit={onSubmit((f) => { box.current?.close(); onYes(f) })}>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {children}
          <div className="row end">
            <button type="button" className="ghost" onClick={() => box.current?.close()}>닫기</button>
            <button className={kind === 'danger' ? 'danger' : 'main'}>{yes}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

export function ReportButton({ target, id }: { target: 'request' | 'ride'; id: string }) {
  const { busy, run } = useRun()
  return (
    <AskButton label="신고" kind="quiet" disabled={busy} title="무슨 일이 있었나요?" text="운영자만 봅니다. 상대에게는 알리지 않아요." yes="신고 보내기"
      onYes={(f) => run(() => api('POST', '/reports', { target, id, reason: f.reason }), '신고를 보냈어요. 운영자가 확인할게요.')}>
      <Field label="내용"><textarea name="reason" required minLength={2} maxLength={200} rows={3} /></Field>
    </AskButton>
  )
}

export function PhotoButton({ id }: { id: string }) {
  const { say } = useApp()
  const [url, setUrl] = useState('')
  const box = useRef<HTMLDialogElement>(null)
  const open = () => api<{ url: string }>('GET', `/requests/${id}/photo`).then((r) => { setUrl(r.url); box.current?.showModal() }, (e: Error) => say(e.message, true))
  return (
    <>
      <button type="button" className="ghost" onClick={open}>영수증 보기</button>
      <dialog ref={box} aria-label="영수증 사진" onClose={() => setUrl('')}>
        {url ? <img className="photo" src={url} alt="학생이 올린 택시 영수증" /> : <p>시연용 요청이라 사진이 없어요.</p>}
        <div className="row end"><button type="button" className="ghost" onClick={() => box.current?.close()}>닫기</button></div>
      </dialog>
    </>
  )
}

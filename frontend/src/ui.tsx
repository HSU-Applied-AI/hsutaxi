import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { api, clock, type Me, type State } from './api'
import { INSTAGRAM, PLACES } from './config'
import { openKakaoT } from './outside'
import { WAY, type Way } from './way'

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

/** 아이폰 기본 앱처럼 속이 찬 그림 */
const SHAPES: Record<string, string> = {
  home: 'M12 3.200 3.500 10.200V19.500a1.200 1.200 0 001.200 1.200h4.600v-6h5.400v6h4.600a1.200 1.200 0 001.200-1.200v-9.300z',
  car: 'M7 4.500h10a2 2 0 011.900 1.300l1.500 4.400A3 3 0 0122 12.800V18a1.500 1.500 0 01-3 0v-.800H5V18a1.500 1.500 0 01-3 0v-5.200a3 3 0 011.600-2.600l1.500-4.400A2 2 0 017 4.500zm.300 2.200L6.100 10h11.800l-1.200-3.300zM6.300 12.200a1.300 1.300 0 100 2.600 1.300 1.300 0 000-2.600zm11.400 0a1.300 1.300 0 100 2.600 1.300 1.300 0 000-2.600z',
  people: 'M8.500 11.500a3.600 3.600 0 100-7.200 3.600 3.600 0 000 7.200zM1.500 19.200c0-3.600 3-6.200 7-6.200s7 2.600 7 6.200c0 .500-.400.800-.900.800H2.400c-.500 0-.900-.300-.900-.800zM16.600 11.600a3 3 0 100-6 5.300 5.300 0 01-.700 5.900zM17.400 20h4.200c.500 0 .900-.300.900-.800 0-3.200-2.600-5.600-6-5.700a7.300 7.300 0 011.300 6.100z',
  heart: 'M12 20.600C5.500 16.200 2.500 12.700 2.500 9A5 5 0 017.500 4c1.900 0 3.500.900 4.500 2.500C13 4.900 14.600 4 16.500 4a5 5 0 015 5c0 3.700-3 7.200-9.500 11.600z',
  tune: 'M4 6.500h9.200a2.800 2.800 0 005.400 0H20a1 1 0 000-2h-1.400a2.800 2.800 0 00-5.400 0H4a1 1 0 000 2zM20 11h-9.200a2.800 2.800 0 00-5.400 0H4a1 1 0 000 2h1.400a2.800 2.800 0 005.400 0H20a1 1 0 000-2zM4 19.500h9.200a2.800 2.800 0 005.400 0H20a1 1 0 000-2h-1.400a2.800 2.800 0 00-5.400 0H4a1 1 0 000 2z',
  bell: 'M12 2.800a6.200 6.200 0 00-6.200 6.200v3.600l-1.600 3.100a1 1 0 00.900 1.500h13.800a1 1 0 00.900-1.500l-1.600-3.100V9A6.200 6.200 0 0012 2.800zM9.600 18.700a2.500 2.500 0 004.800 0z',
  person: 'M12 12a4.300 4.300 0 100-8.600A4.300 4.300 0 0012 12zM4 19.600c0-3.500 3.400-6 8-6s8 2.500 8 6c0 .600-.400 1-1 1H5c-.600 0-1-.400-1-1z',
}
export const Icon = ({ name }: { name: string }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path fillRule="evenodd" d={SHAPES[name]} /></svg>

export const InstagramBadge = () => (
  <span className="insta-badge" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="18" height="18" rx="5.2" stroke="currentColor" strokeWidth="2.1" />
      <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="2.1" />
      <circle cx="17.3" cy="6.7" r="1.25" fill="currentColor" />
    </svg>
  </span>
)

export function InstagramLink({ label = `인스타그램 DM ${INSTAGRAM.handle}` }: { label?: string }) {
  return <a className="insta-inline" href={INSTAGRAM.url} target="_blank" rel="noopener noreferrer">{label}</a>
}

export function InstagramRow({ title = '문의는 인스타그램 DM으로', text = '궁금한 점이나 오류 제보는 편하게 DM 보내 주세요' }: { title?: string; text?: string }) {
  return (
    <ul className="rows insta-rows">
      <li>
        <a href={INSTAGRAM.url} target="_blank" rel="noopener noreferrer">
          <InstagramBadge />
          <span>
            <strong className="insta-title">{title} <em className="insta-handle">{INSTAGRAM.handle}</em></strong>
            <small>{text}</small>
          </span>
        </a>
      </li>
    </ul>
  )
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

/** 한성대 근처에서만 고른다. */
export const PlaceSelect = ({ value = '' }: { value?: string }) => <select name="place" required defaultValue={value}><option value="" disabled>선택</option>{PLACES.map((s) => <option key={s}>{s}</option>)}</select>
/** 오는 길과 가는 길을 바꾼다. */
export const WaySwitch = ({ way, onPick }: { way: Way; onPick: (w: Way) => void }) => <Seg label="어느 길인가요?" value={way} items={{ come: WAY.come.name, home: WAY.home.name }} onPick={onPick} />
/** 둘 중 하나를 고르는 단추 */
export function Seg<T extends string>({ label, value, items, onPick }: { label: string; value: T; items: Record<T, string>; onPick: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {(Object.keys(items) as T[]).map((k) => <label key={k}><input type="radio" value={k} checked={value === k} onChange={() => onPick(k)} />{items[k]}</label>)}
    </div>
  )
}

export function Notice({ tone = 'plain', title, children }: { tone?: 'plain' | 'warn'; title?: string; children: ReactNode }) {
  return <div className={`notice ${tone}`}>{title && <strong>{title}</strong>}<div>{children}</div></div>
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><img src="/hansung-logo.png" alt="" /><strong>{title}</strong>{children && <p>{children}</p>}</div>
}
export function Loading({ error }: { error?: string }) {
  return error ? <Notice tone="warn">{error}</Notice> : <p className="loading" role="status">불러오는 중…</p>
}

/** 창이 바뀐 뒤 같은 자리를 연달아 눌러 뒤쪽 단추까지 누르는 경우만 막는다. */
let tapGuard: AbortController | undefined
export function guardTap(e: MouseEvent) {
  tapGuard?.abort()
  const remaining = 350 - (performance.now() - e.timeStamp)
  if (!e.detail || remaining <= 0) return // 키보드나 오래 걸린 사진 요청
  const guard = new AbortController()
  tapGuard = guard
  setTimeout(() => guard.abort(), remaining)
  document.addEventListener('click', (other) => {
    if (other.detail && Math.hypot(other.clientX - e.clientX, other.clientY - e.clientY) <= 16) {
      other.preventDefault(); other.stopPropagation()
    }
  }, { capture: true, once: true, signal: guard.signal })
}

/** 되돌리기 어려운 일은 한 번 더 묻는다. children이 있으면 그 칸의 값을 넘겨준다. */
export function AskButton({ label, title, text, yes, kind = 'ghost', disabled, onYes, children }: {
  label: string; title: string; text?: ReactNode; yes: string; kind?: 'main' | 'ghost' | 'quiet' | 'danger'; disabled?: boolean; onYes: (f: Record<string, FormDataEntryValue>) => void; children?: ReactNode
}) {
  const box = useRef<HTMLDialogElement>(null)
  const shut = (e: MouseEvent) => { guardTap(e); box.current?.close() }
  return (
    <>
      <button type="button" className={kind} disabled={disabled} onClick={(e) => { guardTap(e); box.current?.showModal() }}>{label}</button>
      <dialog ref={box} aria-label={title} onCancel={() => tapGuard?.abort()} onClick={(e) => { if (e.target === box.current) shut(e) }}>
        <form onSubmit={onSubmit((f) => { box.current?.close(); onYes(f) })}>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {children}
          <div className="row end">
            <button type="button" className="ghost" onClick={shut}>닫기</button>
            <button onClick={guardTap} className={kind === 'danger' ? 'danger' : 'main'}>{yes}</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

/** 방 안에서 신고할 때 고를 사람. at은 그 사람이 쓴 말의 시각이라, 고르는 사이 번호가 밀려도 엉뚱한 사람이 신고되지 않는다. */
export type Whom = { who: string; at?: string }
export function ReportButton({ target, id, whom }: { target: 'request' | 'ride'; id: string; whom?: Whom[] }) {
  const { busy, run } = useRun(), [pick, setPick] = useState(''), value = (w: Whom) => `${w.who}|${w.at ?? ''}`, chosen = whom?.find((w) => value(w) === pick)
  return (
    <AskButton label="신고" kind="quiet" disabled={busy} title="무슨 일이 있었나요?" text="운영자만 봐요. 상대에게는 알리지 않아요." yes="신고하기"
      onYes={(f) => run(() => api('POST', '/reports', { target, id, reason: f.reason, ...chosen }), '신고했어요')}>
      {whom && <Field label="누구를 신고하나요?" hint="방 대화에 보이는 이름이에요"><select required value={chosen ? pick : ''} onChange={(e) => setPick(e.target.value)}><option value="" disabled>선택</option>{whom.map((w) => <option key={value(w)} value={value(w)}>{w.who}</option>)}</select></Field>}
      <Field label="내용"><textarea name="reason" required minLength={2} maxLength={200} rows={3} /></Field>
    </AskButton>
  )
}

/** 카카오 T 앱을 연다. 앱이 없으면 아무 일도 안 일어나므로 잠시 뒤에도 이 화면이면 알려 준다. */
export function TaxiButton() {
  const { say } = useApp()
  const open = () => { openKakaoT(); setTimeout(() => { if (!document.hidden) say('카카오 T 앱이 있는지 확인해 주세요') }, 2000) }
  return <button type="button" className="ghost" onClick={open}>카카오 T 열기</button>
}
/** 탄 차를 가족이나 친구에게 보낸다. 적은 내용은 서버로 보내지 않는다. */
export function TellButton({ to }: { to: string }) {
  const { say } = useApp()
  const tell = (plate: string) => {
    const text = `${clock(new Date().toISOString())}에 ${plate ? `${plate} ` : ''}택시를 타고 ${to.replace(/\s*방[면향]$/, '')} 방향으로 가요. 도착하면 연락할게요.`
    const copy = () => navigator.clipboard.writeText(text).then(() => say('복사했어요. 붙여 넣어 보내 주세요.'), () => say('복사하지 못했어요', true))
    if (navigator.share) navigator.share({ text }).catch((e: Error) => { if (e.name !== 'AbortError') void copy() }); else void copy()
  }
  return (
    <AskButton label="가는 길 알리기" title="가는 길 알리기" text="가족이나 친구에게 보낼 문장을 만들어요. 택시 번호는 저장하지 않아요." yes="보내기" onYes={(f) => tell(String(f.plate).trim())}>
      <Field label="택시 번호 (선택)"><input name="plate" maxLength={14} placeholder="예: 서울 33바 1234" autoComplete="off" /></Field>
    </AskButton>
  )
}

export function PhotoButton({ id, what = 'photo', load }: { id: string; what?: 'photo' | 'attend'; /** 신고 확인 링크처럼 다른 길로 사진 주소를 받을 때 */ load?: () => Promise<{ url: string }> }) {
  const name = what === 'photo' ? '영수증' : '참석 사진'
  const { say } = useApp()
  const [url, setUrl] = useState('')
  const box = useRef<HTMLDialogElement>(null)
  const [loading, setLoading] = useState(false)
  const open = async (e: MouseEvent) => {
    if (loading || box.current?.open) return
    setLoading(true)
    try {
      const r = await (load ? load() : api<{ url: string }>('GET', `/requests/${id}/${what}`))
      if (!box.current || box.current.open) return
      box.current.showModal()
      setUrl(r.url)
      guardTap(e)
    } catch (err) { say((err as Error).message, true) }
    finally { setLoading(false) }
  }
  return (
    <>
      <button type="button" className="ghost" disabled={loading} onClick={open}>{name} 보기</button>
      <dialog ref={box} aria-label={name} onCancel={() => tapGuard?.abort()} onClose={() => { if (!box.current?.open) setUrl('') }}>
        {url ? <img className="photo" src={url} alt={`학생이 올린 ${name}`} onError={() => {
          tapGuard?.abort(); box.current?.close(); say('사진을 불러오지 못했어요. 다시 눌러 주세요.', true)
        }} /> : <p>시연용이라 사진이 없어요</p>}
        <div className="row end"><button type="button" className="ghost" onClick={(e) => { guardTap(e); box.current?.close() }}>닫기</button></div>
      </dialog>
    </>
  )
}

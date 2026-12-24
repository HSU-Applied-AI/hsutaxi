import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles.css'
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { api, type Me, type Role, type State } from './api'
import { DEMO, NAME, OPERATOR } from './config'
import { Admin } from './pages/Admin'
import { Alumni } from './pages/Alumni'
import { Home } from './pages/Home'
import { Join, Login } from './pages/Join'
import { Privacy, Terms } from './pages/Legal'
import { Rides } from './pages/Rides'
import { Student } from './pages/Student'
import { AppContext, Empty, Notice, useApp, useRun } from './ui'

const DemoBar = DEMO ? lazy(() => import('./DemoBar')) : null
const path = () => location.hash.replace(/^#/, '') || '/'

function App() {
  const [data, setData] = useState<{ state: State; me: Me } | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [at, setAt] = useState(path)
  const timer = useRef(0)

  const reload = useCallback(async () => {
    try {
      const [state, me] = await Promise.all([api<State>('GET', '/state'), api<Me>('GET', '/me')])
      setData({ state, me }); setError(''); setTick((n) => n + 1)
    } catch (e) { setError((e as Error).message) }
  }, [])
  const say = useCallback((text: string, bad?: boolean) => {
    setToast({ text, bad }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 5000)
  }, [])

  useEffect(() => {
    void reload()
    const move = () => { setAt(path()); scrollTo(0, 0) }
    const wake = () => { if (document.visibilityState === 'visible') void reload() }
    const every = setInterval(wake, 30_000)
    addEventListener('hashchange', move); document.addEventListener('visibilitychange', wake)
    return () => { clearInterval(every); removeEventListener('hashchange', move); document.removeEventListener('visibilitychange', wake) }
  }, [reload])

  if (!data) return <main className="page"><h1>{NAME}</h1>{error ? <><Notice tone="warn">{error}</Notice><button className="main" onClick={() => void reload()}>다시 불러오기</button></> : <p className="loading" role="status">불러오는 중…</p>}</main>
  return (
    <AppContext value={{ ...data, tick, reload, say }}>
      {DemoBar && <Suspense><DemoBar /></Suspense>}
      <Header at={at} />
      {error && <div className="offline" role="alert">{error}</div>}
      <main className={at === '/' ? '' : 'page'} key={data.me?.email ?? 'guest'}><Page at={at} /></main>
      <Footer />
      <div className={`toast ${toast?.bad ? 'bad' : ''}`} role="status" hidden={!toast}>{toast?.text}</div>
    </AppContext>
  )
}

/** 아래 메뉴 그림 */
const ICONS: Record<string, string> = {
  '/': 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  '/request': 'M3 17v-5l3-1 2-5h8l2 5 3 1v5zM6 11h12M10 6V3h4v3M6 17v3M18 17v3',
  '/rides': 'M8 11a3 3 0 100-6 3 3 0 000 6zM16 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-4 2-6 6-6s6 2 6 6M16 14c4 0 6 2 6 6',
  '/help': 'M12 20l-8-8a4.500 4.500 0 018-5 4.500 4.500 0 018 5z',
  '/admin': 'M4 6h16M4 12h16M4 18h16M8 4v4M15 10v4M10 16v4',
}

function Header({ at }: { at: string }) {
  const { me } = useApp(), { busy, run } = useRun(), role = me?.profile?.role
  const tabs: [string, string][] = [
    ['/', '처음'],
    ...(role === 'alumni' ? [] : [['/request', role ? '내 요청' : '택시비 요청'], ['/rides', '같이 타기']] as [string, string][]),
    ...(role === 'student' ? [] : [['/help', '후배 돕기']] as [string, string][]),
    ...(me?.admin ? [['/admin', '운영']] as [string, string][] : []),
  ]
  return (
    <header>
      <a className="brand" href="#/"><img src="/icon.svg" alt="" width="28" height="28" />{NAME}</a>
      <nav aria-label="메뉴">{tabs.map(([to, name]) => <a key={to} href={'#' + to} aria-current={at === to ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[to]} /></svg>{name}</a>)}</nav>
      {me ? <button className="account" disabled={busy} onClick={() => void run(() => api('POST', '/auth/logout'), '로그아웃했어요.')}>로그아웃</button> : <a className="account" href="#/login">로그인</a>}
    </header>
  )
}

/** 로그인 → 가입 → 역할 순서로 확인하고 맞는 화면을 연다. */
function Gate({ role, children }: { role?: Role; children: ReactNode }) {
  const { me } = useApp()
  if (!me) return <Login role={role} />
  if (!me.profile) return <Join want={role} />
  if (me.profile.banned) return <Empty title="이용이 제한된 계정이에요">잘못된 처리라고 생각하면 운영자에게 알려 주세요. {OPERATOR.contact}</Empty>
  if (role && me.profile.role !== role) return <Empty title={role === 'student' ? '재학생만 쓰는 화면이에요' : '선배만 쓰는 화면이에요'}>지금 계정은 {me.profile.role === 'student' ? '재학생' : '선배'}으로 가입되어 있어요.</Empty>
  return children
}

function Page({ at }: { at: string }) {
  const { me } = useApp()
  switch (at) {
    case '/': return <Home />
    case '/login': return <Gate><Empty title="로그인되어 있어요"><a href={me?.profile?.role === 'alumni' ? '#/help' : '#/request'}>내 화면으로 가기</a></Empty></Gate>
    case '/request': return <Gate role="student"><Student /></Gate>
    case '/rides': return <Gate role="student"><Rides /></Gate>
    case '/help': return <Gate role="alumni"><Alumni /></Gate>
    case '/admin': return me?.admin ? <Admin /> : <Empty title="없는 화면이에요"><a href="#/">처음으로</a></Empty>
    case '/terms': return <Terms />
    case '/privacy': return <Privacy />
    default: return <Empty title="없는 화면이에요"><a href="#/">처음으로</a></Empty>
  }
}

function Footer() {
  return (
    <footer>
      <p>학교나 총학생회가 운영하는 서비스가 아닙니다. 돈은 선배가 후배 계좌로 직접 보내고, {NAME}은 받거나 맡아 두지 않습니다.</p>
      <p>운영 {OPERATOR.name} · 문의 {OPERATOR.contact}</p>
      <p><a href="#/terms">이용약관</a><a href="#/privacy">개인정보처리방침</a></p>
    </footer>
  )
}

createRoot(document.getElementById('root')!).render(<App />)

import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles.css'
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { api, isBusy, setBusy, type ApiError, type Me, type Role, type State } from './api'
import { DEMO, NAME, OPERATOR } from './config'
import { todo, unread } from './notices'
import { Admin } from './pages/Admin'
import { Alerts } from './pages/Alerts'
import { Alumni } from './pages/Alumni'
import { Faq } from './pages/Faq'
import { Home } from './pages/Home'
import { Inquiries } from './pages/Inquiries'
import { Join, Login } from './pages/Join'
import { Privacy, Terms } from './pages/Legal'
import { My } from './pages/My'
import { Review } from './pages/Review'
import { Rides } from './pages/Rides'
import { Student } from './pages/Student'
import { ReceiptNudge } from './ReceiptNudge'
import { WaitingScreen } from './Waiting'
import { AppContext, Empty, Icon, InstagramLink, Notice, useApp } from './ui'
import { REVIEW, takeReturnHash } from './outside'

const DemoBar = DEMO ? lazy(() => import('./DemoBar')) : null
const path = () => location.hash.replace(/^#/, '') || '/'

function App() {
  const [data, setData] = useState<{ state: State; me: Me } | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [at, setAt] = useState(path)
  const [opened, setOpened] = useState(0)
  const timer = useRef(0)
  const signedIn = useRef(false)

  const reload = useCallback(async () => {
    try {
      const [state, me] = await Promise.all([api<State>('GET', '/state'), api<Me>('GET', '/me')])
      signedIn.current = !!me
      setData({ state, me }); setError(''); setBusy(false); setTick((n) => n + 1)
      if (me) {
        const back = takeReturnHash()
        if (back && (path() === '/login' || path() === '/')) location.hash = back
      }
    } catch (e) {
      const err = e as ApiError
      if (err.code !== 'BUSY' && isBusy()) setBusy(false)
      setError(err.message)
    }
  }, [])
  const say = useCallback((text: string, bad?: boolean) => {
    setToast({ text, bad }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 5000)
  }, [])

  useEffect(() => {
    void reload()
    const move = () => { setAt(path()); scrollTo(0, 0) }
    const wake = () => { if (document.visibilityState === 'visible' && !isBusy()) void reload() }
    const poll = () => { if (document.visibilityState === 'visible' && !isBusy() && signedIn.current) void reload() }
    const onPageShow = () => { if (!isBusy()) void reload() } // iOS 크롬·사파리 bfcache 복귀 시 세션 재확인
    const every = setInterval(poll, 20_000)
    addEventListener('hashchange', move); document.addEventListener('visibilitychange', wake); addEventListener('pageshow', onPageShow)
    return () => { clearInterval(every); removeEventListener('hashchange', move); document.removeEventListener('visibilitychange', wake); removeEventListener('pageshow', onPageShow) }
  }, [reload])

  if (!data) return (
    <>
      <main className="page"><h1>{NAME}</h1>{error ? <><Notice tone="warn">{error}</Notice><button className="main" onClick={() => void reload()}>다시 시도</button></> : <p className="loading" role="status">불러오는 중…</p>}</main>
      <WaitingScreen onRetry={reload} />
    </>
  )
  return (
    <AppContext value={{ ...data, tick, reload, say }}>
      {DemoBar && <Suspense><DemoBar /></Suspense>}
      <Header at={at} />
      {error && <div className="offline" role="alert">{error}</div>}
      <main className="page" key={at + (data.me?.email ?? '') + opened}><Page at={at} /></main>
      <Tabs at={at} />
      <ReceiptNudge at={at} onGo={() => { location.hash = '/request'; setOpened((n) => n + 1) }} />
      <WaitingScreen onRetry={reload} />
      <div className={`toast ${toast?.bad ? 'bad' : ''}`} role="status" hidden={!toast}>{toast?.text}</div>
    </AppContext>
  )
}

function Header({ at }: { at: string }) {
  const { me } = useApp(), fresh = at !== '/alerts' && unread(me)
  return (
    <header>
      <a className="brand" href="#/"><img src="/hansung-logo.png" alt="" width="34" height="30" />{NAME}</a>
      {me?.profile && <a className="round" href="#/alerts" aria-label={fresh ? '새 알림이 있어요' : '알림'}><Icon name="bell" />{fresh && <i className="dot" />}</a>}
      <a className="round" href="#/me" aria-label="내 정보"><Icon name="person" /></a>
    </header>
  )
}

function Tabs({ at }: { at: string }) {
  const { me } = useApp(), role = me?.profile?.role, due = todo(me)?.to
  const tabs: [string, string, string][] = [
    ['/', '홈', 'home'],
    ...(role === 'alumni' ? [] : [['/request', role ? '내 요청' : '요청', 'car'], ['/rides', '같이 타기', 'people']] as [string, string, string][]),
    ...(role === 'student' ? [] : [['/help', '후배 돕기', 'heart']] as [string, string, string][]),
    ...(me?.admin ? [['/admin', '운영', 'tune']] as [string, string, string][] : []),
  ]
  return <nav aria-label="메뉴">{tabs.map(([to, name, icon]) => <a key={to} href={'#' + to} aria-current={at === to ? 'page' : undefined}><span className="tab-ic"><Icon name={icon} />{to === due && <i className="dot" />}</span><span>{name}{to === due && <b className="sr"> 할 일 있음</b>}</span></a>)}</nav>
}

/** 로그인 → 가입 → 역할 순서로 확인하고 맞는 화면을 연다. */
function Gate({ role, children }: { role?: Role; children: ReactNode }) {
  const { me } = useApp()
  if (!me) return <Login role={role} />
  if (!me.profile) return <Join want={role} />
  if (me.profile.banned) return <Empty title="이용이 제한된 계정이에요">문의는 <InstagramLink label={OPERATOR.contact} />로 보내 주세요</Empty>
  if (role && me.profile.role !== role) return <Empty title={role === 'student' ? '재학생만 쓸 수 있어요' : '선배만 쓸 수 있어요'}>지금은 {me.profile.role === 'student' ? '재학생' : '선배'} 계정이에요. <a href="#/me">로그아웃이나 탈퇴는 내 정보에서</a></Empty>
  return children
}

function Page({ at }: { at: string }) {
  const { me } = useApp(), link = REVIEW.exec(at)
  if (link) return me ? <Review id={link[1]!} code={link[2]!} /> : <Login />
  switch (at) {
    case '/': return <Home />
    case '/login': return <Gate><Empty title="이미 로그인했어요"><a href={me?.profile?.role === 'alumni' ? '#/help' : '#/request'}>계속하기</a></Empty></Gate>
    case '/request': return <Gate role="student"><Student /></Gate>
    case '/rides': return <Gate role="student"><Rides /></Gate>
    case '/help': return <Gate role="alumni"><Alumni /></Gate>
    case '/me': return <My />
    case '/alerts': return <Gate><Alerts /></Gate>
    case '/faq': return <Faq />
    case '/inquiries': return <Inquiries />
    case '/admin': return me?.admin ? <Admin /> : <Empty title="없는 화면이에요"><a href="#/">홈으로</a></Empty>
    case '/terms': return <Terms />
    case '/privacy': return <Privacy />
    default: return <Empty title="없는 화면이에요"><a href="#/">홈으로</a></Empty>
  }
}

createRoot(document.getElementById('root')!).render(<App />)

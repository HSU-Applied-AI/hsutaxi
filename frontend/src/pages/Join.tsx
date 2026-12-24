import { useEffect, useRef, useState } from 'react'
import { api, type Role } from '../api'
import { CONSENT_VERSION, DEMO, GOOGLE_CLIENT_ID, NAME, SCHOOL_DOMAIN } from '../config'
import { Field, Notice, onSubmit, useApp, useRun } from '../ui'

type Google = { accounts: { id: { initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void; renderButton(el: HTMLElement, o: object): void } } }
let script: Promise<Google> | undefined
const loadGoogle = () => (script ??= new Promise<Google>((ok, no) => {
  const el = document.createElement('script')
  el.src = 'https://accounts.google.com/gsi/client'; el.async = true
  el.onload = () => ok((window as unknown as { google: Google }).google)
  el.onerror = () => { script = undefined; no(new Error('구글 로그인을 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.')) }
  document.head.append(el)
}))

export function Login({ role }: { role?: Role }) {
  const { say } = useApp(), { run } = useRun()
  const box = useRef<HTMLDivElement>(null), login = useRef<(c: string) => void>(() => {})
  login.current = (credential) => void run(() => api('POST', '/auth/google', { credential }))
  useEffect(() => {
    if (DEMO) return
    loadGoogle().then((g) => {
      if (!box.current) return
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => login.current(r.credential) })
      g.accounts.id.renderButton(box.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'ko', width: 300 })
    }, (e: Error) => say(e.message, true))
  }, [say])
  return (
    <div className="narrow login">
      <img className="bugi big" src="/bugi.svg" alt="" />
      <h1>{role === 'alumni' ? '후배를 도우려면 로그인해 주세요' : role === 'student' ? '학교 계정으로 로그인해 주세요' : '로그인'}</h1>
      <p>{role === 'alumni' ? '학교 계정이 없으면 개인 구글 계정으로 로그인해도 돼요.' : role === 'student' ? `재학생 확인에 @${SCHOOL_DOMAIN} 구글 계정을 써요.` : `재학생은 @${SCHOOL_DOMAIN} 계정으로, 선배는 아무 구글 계정으로나 로그인할 수 있어요.`}</p>
      {DEMO ? <Notice title="시연 화면이에요">맨 위에서 재학생이나 선배를 고르면 로그인한 화면이 나와요.</Notice> : <div ref={box} className="google" />}
    </div>
  )
}

export function Join({ want }: { want?: Role }) {
  const { me } = useApp(), { busy, run } = useRun()
  const school = !!me?.school
  const [year, setYear] = useState(''), [dept, setDept] = useState('')
  const [role, setRole] = useState<Role>(school && want !== 'alumni' ? 'student' : 'alumni')
  return (
    <div className="narrow">
      <h1>처음 오셨네요</h1>
      <p>{me?.email} 계정으로 가입해요. 가입한 뒤에는 역할을 바꿀 수 없어요.</p>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/profile', { role, name: f.name, studentNo: String(f.studentNo).trim(), dept: f.dept, consent: CONSENT_VERSION }), '가입했어요.').then((ok) => { if (ok) location.hash = role === 'student' ? '/request' : '/help' }))}>
        <fieldset className="choice">
          <legend>누구신가요?</legend>
          <label><input type="radio" name="role" checked={role === 'student'} disabled={!school} onChange={() => setRole('student')} /><span><strong>재학생</strong>택시비를 요청하고 같이 탈 사람을 찾아요</span></label>
          <label><input type="radio" name="role" checked={role === 'alumni'} onChange={() => setRole('alumni')} /><span><strong>선배</strong>원할 때 후배의 택시비를 도와요</span></label>
        </fieldset>
        {!school && <Notice>재학생으로 가입하려면 로그아웃한 뒤 @{SCHOOL_DOMAIN} 계정으로 다시 로그인해 주세요.</Notice>}
        <Field label="이름"><input name="name" required minLength={2} maxLength={20} autoComplete="name" /></Field>
        {role === 'student' ? (
          <>
            <Field label="학번"><input key="no" name="studentNo" required inputMode="numeric" pattern="\d{2,10}" maxLength={10} autoComplete="off" title="숫자 2~10자리" /></Field>
            <Field label="학과나 트랙"><input key="track" name="dept" required minLength={2} maxLength={30} autoComplete="off" /></Field>
            <p className="hint">이름·학번·학과는 운영에 문제가 생겼을 때만 운영자가 확인해요. 상대에게는 보이지 않아요.</p>
          </>
        ) : (
          <>
            <div className="pair year">
              <Field label="몇 학번인가요?"><span className="money"><input name="studentNo" required inputMode="numeric" pattern="\d{2}" maxLength={2} autoComplete="off" title="입학 연도 두 자리" placeholder="예: 18" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /><span>학번</span></span></Field>
              <Field label="어느 과인가요?"><input name="dept" required minLength={2} maxLength={30} autoComplete="off" placeholder="예: 경영학부" value={dept} onChange={(e) => setDept(e.target.value)} /></Field>
            </div>
            <Notice title={`후배에게는 ‘${year || '○○'}학번 ${dept.trim() || '○○학과'} 선배’로 보여요`}>맡은 후배에게만 보이고, 이름은 보이지 않아요.</Notice>
          </>
        )}
        <label className="check"><input type="checkbox" required /><span><a href="#/terms" target="_blank">이용약관</a>과 <a href="#/privacy" target="_blank">개인정보 수집·이용</a>에 동의합니다.</span></label>
        <label className="check"><input type="checkbox" required /><span>만 14세 이상이고, {role === 'student' ? '지금 한성대에 다니고 있습니다' : '한성대를 졸업했거나 다닌 적이 있습니다'}.</span></label>
        <button className="main wide" disabled={busy}>{NAME} 시작하기</button>
      </form>
    </div>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Role } from '../api'
import { InApp, inApp } from '../InApp'
import { CONSENT_VERSION, DEMO, GOOGLE_CLIENT_ID, NAME, PURGE_DATE, SCHOOL_DOMAIN } from '../config'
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
    if (DEMO || inApp) return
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
      {DEMO ? <Notice title="시연 화면이에요">맨 위에서 재학생이나 선배를 고르면 로그인한 화면이 나와요.</Notice> : inApp ? <InApp /> : <div ref={box} className="google" />}
    </div>
  )
}

export function Join({ want }: { want?: Role }) {
  const { me } = useApp(), { busy, run } = useRun()
  const school = !!me?.school
  const [role, setRole] = useState<Role>(school && want !== 'alumni' ? 'student' : 'alumni')
  return (
    <div className="narrow">
      <h1>처음 오셨네요</h1>
      <p>{me?.email} 계정으로 가입해요. 가입한 뒤에는 역할을 바꿀 수 없어요.</p>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/profile', { role, name: f.name, studentNo: String(f.studentNo).trim(), dept: f.dept, consent: CONSENT_VERSION, agreed: Object.keys(f).filter((k) => f[k] === 'agree') }), '가입했어요.').then((ok) => { if (ok) location.hash = role === 'student' ? '/request' : '/help' }))}>
        <fieldset className="choice">
          <legend>누구신가요?</legend>
          <label><input type="radio" name="role" checked={role === 'student'} disabled={!school} onChange={() => setRole('student')} /><span><strong>재학생</strong>택시비를 요청하고 같이 탈 사람을 찾아요</span></label>
          <label><input type="radio" name="role" checked={role === 'alumni'} onChange={() => setRole('alumni')} /><span><strong>선배</strong>후배 한 명을 맡아 택시비를 보내요</span></label>
        </fieldset>
        {!school && <Notice>재학생으로 가입하려면 로그아웃한 뒤 @{SCHOOL_DOMAIN} 계정으로 다시 로그인해 주세요.</Notice>}
        <Field label="이름"><input name="name" required minLength={2} maxLength={20} autoComplete="name" /></Field>
        <Field label="학번" hint={role === 'alumni' ? '기억나지 않으면 입학 연도 두 자리만 적어도 돼요.' : undefined}><input name="studentNo" required inputMode="numeric" pattern="\d{2,10}" maxLength={10} autoComplete="off" title="숫자 2~10자리" /></Field>
        <Field label="학과나 트랙"><input name="dept" required minLength={2} maxLength={30} autoComplete="off" /></Field>
        <p className="hint">이름·학번·학과는 운영에 문제가 생겼을 때만 운영자가 확인해요. 상대 화면에는 나오지 않아요.{role === 'student' && ' 다만 나중에 적는 계좌의 예금주 이름은 맡아 준 선배에게 보여요.'}</p>
        <Agree name="terms" title="이용약관에 동의합니다"><a href="#/terms" target="_blank">이용약관 읽기</a></Agree>
        <Agree name="privacy" title="개인정보 수집·이용에 동의합니다">
          항목: 구글 계정 식별값, 메일 주소, 이름, 학번, 학과, 역할{role === 'student' && ', 가는 동네, 택시비, 영수증 사진, 계좌 정보, 택시 방 내용'}, 신고 내용. 목적: 로그인, 회원 확인, 택시비 연결, 신고 처리. 보관: {PURGE_DATE}까지{role === 'student' && '(계좌 정보는 입금을 확인하면 바로 지워요)'}. <a href="#/privacy" target="_blank">자세히</a>
        </Agree>
        <Agree name="sensitive" title="민감정보 처리에 동의합니다">
          항목: {role === 'student' ? '학생총회에 참석한다는 사실' : '학생총회에 참석한 후배를 도운 내역'}. 정치적 견해를 짐작하게 하는 정보로 볼 수 있어 따로 여쭤봐요. 목적: 택시비 연결. 보관: {PURGE_DATE}까지. 안건에 대한 찬반이나 투표 여부는 묻지 않아요.
        </Agree>
        {role === 'student' && <Agree name="share" title="선배에게 정보를 제공하는 데 동의합니다">
          받는 사람: 가입한 선배(가는 동네, 금액, 요청 시각, 영수증 등록 여부)와 내 요청을 맡은 선배 한 명(영수증 사진, 은행, 계좌번호, 예금주까지). 목적: 요청 확인과 직접 송금. 보관: 입금을 확인할 때까지.
        </Agree>}
        <p className="hint">동의하지 않을 수 있지만, 이 정보 없이는 연결할 수 없어 가입할 수 없어요.</p>
        <label className="check"><input type="checkbox" required /><span>만 14세 이상이고, {role === 'student' ? '지금 한성대에 다니고 있습니다' : '한성대를 졸업했거나 다닌 적이 있습니다'}.</span></label>
        <button className="main wide" disabled={busy}>{NAME} 시작하기</button>
      </form>
    </div>
  )
}

const Agree = ({ name, title, children }: { name: string; title: string; children: ReactNode }) => (
  <label className="check"><input type="checkbox" name={name} value="agree" required /><span><strong>{title}</strong><small className="hint">{children}</small></span></label>
)

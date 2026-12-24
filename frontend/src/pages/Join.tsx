import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Role } from '../api'
import { CONSENT_VERSION, DEMO, GOOGLE_CLIENT_ID, NAME, PURGE_DATE, SCHOOL_DOMAIN } from '../config'
import { inApp, openOutside } from '../outside'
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
  const { say } = useApp(), { run } = useRun(), app = inApp()
  const box = useRef<HTMLDivElement>(null), login = useRef<(c: string) => void>(() => {})
  login.current = (credential) => void run(() => api('POST', '/auth/google', { credential }))
  useEffect(() => {
    if (DEMO || app) return
    loadGoogle().then((g) => {
      if (!box.current) return
      g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => login.current(r.credential) })
      g.accounts.id.renderButton(box.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'ko', width: 300 })
    }, (e: Error) => say(e.message, true))
  }, [say, app])
  return (
    <div className="narrow login">
      <img className="bugi big" src="/bugi.svg" alt="" />
      <h1>{role === 'alumni' ? '후배를 도우려면 로그인해 주세요' : role === 'student' ? '학교 계정으로 로그인해 주세요' : '로그인'}</h1>
      <p>{role === 'alumni' ? '학교 계정이 없으면 개인 구글 계정으로 로그인해도 돼요.' : role === 'student' ? `재학생 확인에 @${SCHOOL_DOMAIN} 구글 계정을 써요.` : `재학생은 @${SCHOOL_DOMAIN} 계정으로, 선배는 아무 구글 계정으로나 로그인할 수 있어요.`}</p>
      {app ? <Outside app={app} /> : DEMO ? <Notice title="시연 화면이에요">맨 위에서 재학생이나 선배를 고르면 로그인한 화면이 나와요.</Notice> : <div ref={box} className="google" />}
    </div>
  )
}

/** 앱 안 브라우저에서는 구글 로그인이 막혀서, 단추 대신 밖에서 여는 방법을 보여 준다. */
function Outside({ app }: { app: 'kakao' | 'other' }) {
  const { say } = useApp()
  const copy = () => navigator.clipboard.writeText(location.href).then(() => say('주소를 복사했어요. 사파리나 크롬에 붙여 넣어 주세요.'), () => say('복사하지 못했어요. 화면의 메뉴에서 다른 브라우저로 열어 주세요.', true))
  return (
    <>
      <Notice title="여기서는 로그인할 수 없어요">{app === 'kakao' ? '카카오톡 안에서는 구글 로그인이 막혀요. 아래를 누르면 휴대폰의 기본 브라우저로 열려요.' : '앱 안에서 열린 화면에서는 구글 로그인이 막혀요. 메뉴(⋯)에서 ‘브라우저로 열기’를 누르거나, 주소를 복사해 사파리나 크롬에서 열어 주세요.'}</Notice>
      {app === 'kakao' && <button className="main wide" onClick={openOutside}>기본 브라우저로 열기</button>}
      <button className={app === 'kakao' ? 'quiet' : 'main wide'} onClick={() => void copy()}>주소 복사하기</button>
    </>
  )
}

type Consent = { key: string; name: ReactNode; about?: [string, ReactNode][] }
/** 동의는 종류마다 따로 받고, 그 자리에서 왜·무엇을·언제까지 쓰는지 알린다(개인정보 보호법 제15조·제17조·제22조·제23조).
    보관 기간, 민감정보, 받는 사람은 굵게 적는다. key는 서버의 MUST_AGREE와 같아야 한다. */
const until = <strong>{PURGE_DATE}까지</strong>
const consents = (role: Role): Consent[] => role === 'student' ? [
  { key: 'terms', name: <><a href="#/terms" target="_blank">이용약관</a>에 동의해요</> },
  { key: 'privacy', name: <><a href="#/privacy" target="_blank">개인정보 수집·이용</a>에 동의해요</>, about: [
    ['왜', '로그인, 재학생 확인, 선배와 연결, 신고 처리'], ['무엇을', '이름, 학번, 학부나 트랙, 메일, 오는 길인지 가는 길인지, 타고 내리는 곳, 택시비, 영수증 사진, 계좌'], ['언제까지', <>{until}. 계좌는 입금을 확인하면 바로 지워요</>]] },
  { key: 'attend', name: '민감정보 이용에 동의해요', about: [
    ['왜', '총회에 오가는 학생을 돕는 일이라서'], ['무엇을', <><strong>총회에 참석한다는 사실과 참석 사진</strong>. 찬반이나 투표는 묻지 않아요</>], ['언제까지', <>{until}. 참석 사진은 입금을 확인하면 바로 지워요</>]] },
  { key: 'share', name: '선배에게 정보를 주는 데 동의해요', about: [
    ['누구에게', <><strong>가입한 선배</strong>에게 오는 길인지 가는 길인지, 타고 내리는 곳, 금액, 올린 시각을, <strong>맡은 선배 한 명</strong>에게 영수증 사진, 참석 사진, 은행, 계좌번호, 예금주를 보여요</>], ['왜', <strong>요청 확인과 송금</strong>], ['언제까지', <strong>입금을 확인할 때까지</strong>]] },
  { key: 'age', name: '만 14세 이상이고, 지금 한성대에 다니고 있어요' },
] : [
  { key: 'terms', name: <><a href="#/terms" target="_blank">이용약관</a>에 동의해요</> },
  { key: 'privacy', name: <><a href="#/privacy" target="_blank">개인정보 수집·이용</a>에 동의해요</>, about: [
    ['왜', '로그인, 후배와 연결, 신고 처리'], ['무엇을', '이름, 학번, 메일, 맡은 요청, 미리 정한 금액'], ['언제까지', until]] },
  { key: 'share', name: '후배에게 정보를 주는 데 동의해요', about: [
    ['누구에게', <><strong>맡은 후배</strong>에게 학번(입학 연도)과 학교 계정을 썼는지를 보여요</>], ['왜', <strong>누가 돕는지 알려 주려고</strong>], ['언제까지', until]] },
  { key: 'age', name: '만 14세 이상이고, 한성대를 졸업했거나 다닌 적이 있어요' },
]

export function Join({ want }: { want?: Role }) {
  const { me } = useApp(), { busy, run } = useRun()
  const school = !!me?.school
  const [year, setYear] = useState('')
  const [role, setRole] = useState<Role>(school && want !== 'alumni' ? 'student' : 'alumni')
  const [agreed, setAgreed] = useState<string[]>([])
  const items = consents(role), all = items.every((x) => agreed.includes(x.key))
  const pick = (r: Role) => { setRole(r); setAgreed([]) } // 역할마다 동의할 내용이 다르다
  return (
    <div className="narrow">
      <h1>처음 오셨네요</h1>
      <p>{me?.email} 계정으로 가입해요. 가입한 뒤에는 역할을 바꿀 수 없어요.</p>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/profile', { role, name: f.name, studentNo: String(f.studentNo).trim(), dept: f.dept, consent: CONSENT_VERSION, agreed }), '가입했어요.').then((ok) => { if (ok) location.hash = role === 'student' ? '/request' : '/help' }))}>
        <fieldset className="choice">
          <legend>누구신가요?</legend>
          <label><input type="radio" name="role" checked={role === 'student'} disabled={!school} onChange={() => pick('student')} /><span><strong>재학생</strong>택시비를 요청하고 같이 탈 사람을 찾아요</span></label>
          <label><input type="radio" name="role" checked={role === 'alumni'} onChange={() => pick('alumni')} /><span><strong>선배</strong>원할 때 후배의 택시비를 도와요</span></label>
        </fieldset>
        {!school && <Notice>재학생으로 가입하려면 로그아웃한 뒤 @{SCHOOL_DOMAIN} 계정으로 다시 로그인해 주세요.</Notice>}
        <Field label="이름"><input name="name" required minLength={2} maxLength={20} autoComplete="name" /></Field>
        {role === 'student' ? (
          <>
            <Field label="학번"><input key="no" name="studentNo" required inputMode="numeric" pattern="\d{2,10}" maxLength={10} autoComplete="off" title="숫자 2~10자리" /></Field>
            <Field label="학부나 트랙"><input key="track" name="dept" required minLength={2} maxLength={30} autoComplete="off" /></Field>
            <p className="hint">이름·학번·트랙은 운영에 문제가 생겼을 때만 운영자가 확인해요. 선배에게는 보이지 않지만, 나중에 적는 예금주 이름은 맡은 선배에게 보여요.</p>
          </>
        ) : (
          <>
            <Field label="몇 학번인가요?"><span className="money year"><input name="studentNo" required inputMode="numeric" pattern="\d{2}" maxLength={2} autoComplete="off" title="입학 연도 두 자리" placeholder="예: 18" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /><span>학번</span></span></Field>
            <Notice title={`후배에게는 ‘${year || '○○'}학번 선배 부기’로 보여요`}>맡은 후배에게만 보여요. 앱에는 이름이 나오지 않지만, 송금하면 후배 통장에 찍힐 수 있어요.</Notice>
          </>
        )}
        <fieldset className="agree">
          <legend>확인하고 동의해 주세요</legend>
          <label className="check all"><input type="checkbox" checked={all} onChange={() => setAgreed(all ? [] : items.map((x) => x.key))} /><span><strong>모두 동의</strong></span></label>
          {items.map(({ key: k, name, about }) => (
            <div key={role + k}>
              <label className="check"><input type="checkbox" required checked={agreed.includes(k)} onChange={() => setAgreed(agreed.includes(k) ? agreed.filter((x) => x !== k) : [...agreed, k])} /><span>{name}</span></label>
              {about && <dl>{about.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>}
            </div>
          ))}
          <p className="hint">동의하지 않아도 돼요. 다만 이 정보가 없으면 {role === 'student' ? '선배' : '후배'}와 이어 드릴 수 없어서 가입할 수 없어요.</p>
        </fieldset>
        <button className="main wide" disabled={busy}>{NAME} 시작하기</button>
      </form>
    </div>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Me, type Role } from '../api'
import { CONSENT_VERSION, DEMO, GOOGLE_CLIENT_ID, INSTAGRAM, PURGE_DATE, SCHOOL_DOMAIN } from '../config'
import { clearReturnHash, inApp, inTelegram, isIos, isIosChrome, openOutside, safeReturnHash, saveReturnHash, takeReturnHash } from '../outside'
import { Field, InstagramLink, Notice, onSubmit, useApp, useRun } from '../ui'

type UxMode = 'popup' | 'redirect'
type Google = { accounts: { id: { initialize(o: { client_id: string; callback?: (r: { credential: string }) => void; ux_mode?: UxMode; login_uri?: string }): void; renderButton(el: HTMLElement, o: object): void } } }
let script: Promise<Google> | undefined
const loadGoogle = () => (script ??= new Promise<Google>((ok, no) => {
  const el = document.createElement('script')
  el.src = 'https://accounts.google.com/gsi/client'; el.async = true
  el.onload = () => ok((window as unknown as { google: Google }).google)
  el.onerror = () => { script = undefined; no(new Error('구글 로그인을 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.')) }
  document.head.append(el)
}))

export function Login({ role }: { role?: Role }) {
  const { say, reload } = useApp(), { run } = useRun(), app = inApp()
  const ios = isIos(), iosChrome = isIosChrome()
  const defaultMode: UxMode = ios && !iosChrome ? 'redirect' : 'popup'
  const [mode, setMode] = useState<UxMode>(defaultMode)
  const [switched, setSwitched] = useState(false)
  const box = useRef<HTMLDivElement>(null), login = useRef<(c: string) => void>(() => {})
  const [failed] = useState(() => new URLSearchParams(location.search).get('login') === 'fail')
  useEffect(() => {
    if (failed) history.replaceState(null, '', location.pathname + location.hash)
  }, [failed]) // 새로고침하면 안내가 사라진다

  const switchToRedirect = (reason?: string) => {
    saveReturnHash(location.hash.slice(1))
    setMode('redirect')
    setSwitched(true)
    if (reason) say(reason, true)
  }

  login.current = (credential) => {
    saveReturnHash(location.hash.slice(1))
    let sessionMissing = false
    void run(async () => {
      await api('POST', '/auth/google', { credential })
      const me = await api<Me>('GET', '/me')
      if (!me) {
        sessionMissing = true
        throw new Error('로그인 상태를 확인하지 못했어요. 다시 시도해 주세요.')
      }
      const back = takeReturnHash()
      await reload()
      if (back && location.hash !== '#' + back) location.hash = back
    }).then((ok) => {
      if (!ok) {
        if (mode === 'popup' && ios && sessionMissing) switchToRedirect('로그인 세션이 유지되지 않아 페이지 이동 방식으로 바꿨어요.')
        else clearReturnHash()
      }
    })
  }

  useEffect(() => {
    if (DEMO || app || !box.current) return
    const targetHash = safeReturnHash(location.hash.slice(1))
    saveReturnHash(targetHash)
    const el = box.current
    el.innerHTML = ''
    loadGoogle().then((g) => {
      if (!box.current) return
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        ux_mode: mode,
        ...(mode === 'redirect'
          ? { login_uri: `${location.origin}/api/auth/google/callback` }
          : { callback: (r) => login.current(r.credential) }),
      })
      g.accounts.id.renderButton(box.current, {
        theme: 'filled_blue',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        locale: 'ko',
        width: 300,
        state: targetHash || '/login',
      }) // state는 redirect 방식에서 로그인한 뒤 돌아올 화면
    }, (e: Error) => {
      if (mode === 'popup' && ios) switchToRedirect('팝업 로그인을 불러오지 못했어요. 페이지 이동 방식으로 바꿨어요.')
      else say(e.message, true)
    })
  }, [say, app, mode, ios])
  return (
    <div className="narrow login">
      <img className="bugi big" src="/hansung-logo.png" alt="" />
      <h1>로그인</h1>
      <p>{role === 'alumni' ? '학교 계정이 없으면 개인 구글 계정도 돼요' : role === 'student' ? `@${SCHOOL_DOMAIN} 구글 계정으로 로그인해 주세요` : `재학생은 @${SCHOOL_DOMAIN}, 선배는 아무 구글 계정이나 돼요`}</p>
      {failed && <Notice tone="warn" title="로그인하지 못했어요">다시 한 번 눌러 주세요</Notice>}
      {switched && <Notice title="페이지 이동 방식으로 바꿨어요">팝업이 차단됐을 수 있어요. 버튼을 다시 눌러 주세요.</Notice>}
      {app ? <Outside app={app} /> : DEMO ? <Notice title="시연 화면">맨 위에서 역할을 골라 보세요</Notice> : (
        <>
          <p className="hint">구글 로그인에는 구글의 국외 서버가 사용될 수 있어요. <a href="#/privacy" target="_blank" rel="noopener">개인정보처리방침</a></p>
          <div ref={box} className="google" />
          {mode === 'popup' && ios && (
            <button type="button" className="quiet" onClick={() => switchToRedirect()}>
              창이 안 열리나요? 페이지 이동으로 로그인
            </button>
          )}
          {inTelegram() && <p className="hint">로그인이 안 되면 메뉴에서 사파리나 크롬으로 열어 주세요</p>}
        </>
      )}
      {role !== 'alumni' && (
        <Notice title="학교 메일 비밀번호를 잊으셨나요?">
          <a href="https://mail.hansung.ac.kr/" target="_blank" rel="noopener noreferrer">mail.hansung.ac.kr</a> → 비번찾기 → 웹메일<br />
          아이디에 학번을 입력하고 이름·휴대폰 인증 후 새 비밀번호를 설정하면 Gmail로 자동 이동해요.
        </Notice>
      )}
      <p className="hint login-help">로그인·이용 문의는 <InstagramLink label={`인스타그램 DM (${INSTAGRAM.handle})`} /></p>
    </div>
  )
}

/** 앱 안 브라우저에서는 구글 로그인이 막혀서, 단추 대신 밖에서 여는 방법을 보여 준다. */
function Outside({ app }: { app: 'kakao' | 'other' }) {
  const { say } = useApp()
  const copy = () => navigator.clipboard.writeText(location.href).then(() => say('복사했어요. 사파리나 크롬에 붙여 넣어 주세요.'), () => say('복사하지 못했어요. 메뉴에서 다른 브라우저로 열어 주세요.', true))
  return (
    <>
      <Notice title="다른 브라우저에서 열어 주세요">{app === 'kakao' ? '카카오톡 안에서는 구글 로그인이 안 돼요' : '앱 안에서는 구글 로그인이 안 돼요. 메뉴(⋯)에서 ‘브라우저로 열기’를 누르거나, 주소를 복사해 사파리나 크롬에서 열어 주세요.'}</Notice>
      {app === 'kakao' && <button className="main wide" onClick={openOutside}>브라우저로 열기</button>}
      <button className={app === 'kakao' ? 'quiet' : 'main wide'} onClick={() => void copy()}>주소 복사</button>
    </>
  )
}

type Consent = { key: string; name: ReactNode; about?: [string, ReactNode][] }
/** 동의는 종류마다 따로 받고, 그 자리에서 목적·항목·보관 기간을 알린다(개인정보 보호법 제15조·제17조·제22조·제23조).
    보관 기간, 민감정보, 받는 사람은 굵게 적는다. key는 서버의 MUST_AGREE와 같아야 한다. */
const until = <strong>{PURGE_DATE}까지</strong>
const consents = (role: Role, outside: boolean): Consent[] => role === 'student' ? [
  { key: 'terms', name: <><a href="#/terms" target="_blank">이용약관</a> 동의</> },
  { key: 'privacy', name: <><a href="#/privacy" target="_blank">개인정보 수집·이용</a> 동의</>, about: [
    ['목적', '로그인과 재학생 확인, 택시비 연결·송금, 알림, 합승, 신고 처리, 동의 확인'], ['항목', '구글 계정 식별값·메일·학교 계정 여부, 이름, 학번, 학부나 트랙, 역할, 이동 방향과 장소, 택시비, 영수증 사진, 은행·계좌번호·예금주, 합승 방·참여 정보, 방 안 대화, 오픈채팅 주소(적은 경우), 감사 인사, 신고와 동의 내역'], ['보관 기간', <>{until}. 계좌와 영수증 사진은 입금을 확인하면 삭제를 시작해요. 계좌는 분쟁이 없으면 송금 표시 3일 뒤 열람도 막아요</>]] },
  { key: 'attend', name: '민감정보 수집·이용 및 제공 동의', about: [
    ['목적', '총회에 오가는 학생인지 확인하고, 참석 사진이 필요한 경우 맡은 선배에게 확인받기'], ['항목', <><strong>총회에 참석한다는 사실과 참석 사진</strong>. 찬반이나 투표는 묻지 않아요</>], ['받는 사람', <>참석 사진이 필요한 경우 <strong>맡은 선배 한 명</strong>에게 확인을 위해 보여요. 입금 확인 또는 취소 뒤에는 볼 수 없어요</>], ['보관 기간', <>{until}. 참석 사진은 입금을 확인하면 열람을 막고 삭제를 시작해요</>]] },
  { key: 'share', name: '선배에게 정보 제공 동의', about: [
    ['받는 사람', <><strong>가입한 선배</strong>에게 오는 길인지 가는 길인지, 타고 내리는 곳, 금액, 올린 시각, 영수증을 올렸는지를, <strong>맡은 선배 한 명</strong>에게 영수증 사진, 은행, 계좌번호, 예금주와 학생이 남긴 감사 인사를 보여요</>], ['목적', <strong>요청 확인과 송금</strong>], ['열람 기간', <>대기 목록은 대기하는 동안, 사진은 입금 확인 또는 취소 전까지, 계좌는 입금 확인이나 열람 기한 만료 전까지예요. 진행 내역과 감사 인사는 {until} 보여요</>]] },
  { key: 'age', name: '만 14세 이상이고, 지금 한성대 재학생이에요' },
] : [
  { key: 'terms', name: <><a href="#/terms" target="_blank">이용약관</a> 동의</> },
  { key: 'privacy', name: <><a href="#/privacy" target="_blank">개인정보 수집·이용</a> 동의</>, about: [
    ['목적', '로그인, 후배와 연결, 알림, 한마디 게시, 신고 처리, 동의 확인'], ['항목', `구글 계정 식별값·메일·학교 계정 여부, 이름, 역할, ${outside ? '학교 이름(적은 경우), ' : '입학 연도, '}맡은 요청, 미리 정한 금액과 사람 수, 한마디(선택), 신고와 동의 내역`], ['보관 기간', until]] },
  { key: 'share', name: '후배에게 정보 제공 동의', about: [
    ['받는 사람', <><strong>맡은 후배</strong>에게 {outside ? '학교 이름(적은 경우)과 학교 계정을 썼는지를' : '학번(입학 연도)과 학교 계정을 썼는지를'} 보여요</>], ['목적', <strong>누가 돕는지 안내</strong>], ['보관 기간', until]] },
  { key: 'age', name: outside ? '만 14세 이상이에요' : '만 14세 이상이고, 한성대를 졸업했거나 다닌 적이 있어요' },
]

export function Join({ want }: { want?: Role }) {
  const { me } = useApp(), { busy, run } = useRun()
  const school = !!me?.school
  const [year, setYear] = useState('')
  const [role, setRole] = useState<Role>(school && want !== 'alumni' ? 'student' : 'alumni')
  const [agreed, setAgreed] = useState<string[]>([])
  const [outside, setOutside] = useState(false) // 한성대를 다니지 않은 후원자
  const items = consents(role, outside), all = items.every((x) => agreed.includes(x.key))
  const pick = (r: Role) => { setRole(r); setAgreed([]) } // 역할마다 동의할 내용이 다르다
  const change = (look: string) => <button type="button" className={look} disabled={busy} onClick={() => void run(() => api('POST', '/auth/logout'))}>다른 계정으로 로그인</button>
  // 택시비를 요청하러 온 사람에게 선배 가입 칸을 바로 보여 주면 모르고 선배로 가입한다. 역할은 나중에 못 바꾼다.
  if (want === 'student' && !school) return (
    <div className="narrow login">
      <img className="bugi big" src="/hansung-logo.png" alt="" />
      <h1>학교 계정이 아니에요</h1>
      <p>지금은 {me?.email}이에요. 재학생은 @{SCHOOL_DOMAIN} 계정으로 로그인해 주세요.</p>
      {change('main wide')}
      <a className="button ghost wide" href="#/help">선배로 가입하기</a>
    </div>
  )
  return (
    <div className="narrow">
      <h1>가입</h1>
      <p>{me?.email}</p>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/profile', { role, name: f.name, studentNo: f.studentNo === undefined ? undefined : String(f.studentNo).trim(), dept: f.dept, univ: f.univ ? String(f.univ).trim() || undefined : undefined, consent: CONSENT_VERSION, agreed }), '가입했어요').then((ok) => { if (ok) location.hash = role === 'student' ? '/request' : '/help' }))}>
        <fieldset className="choice">
          <legend>재학생인가요, 선배인가요?</legend>
          <label><input type="radio" name="role" checked={role === 'student'} disabled={!school} onChange={() => pick('student')} /><span><strong>재학생</strong>택시비 요청, 같이 타기</span></label>
          <label><input type="radio" name="role" checked={role === 'alumni'} onChange={() => pick('alumni')} /><span><strong>선배</strong>원할 때 후배 돕기</span></label>
        </fieldset>
        <p className="hint">가입한 뒤에는 바꿀 수 없어요</p>
        {!school && !outside && <Notice title="재학생인가요?"><p>@{SCHOOL_DOMAIN} 계정으로 다시 로그인해 주세요</p>{change('ghost')}</Notice>}
        <Field label="이름"><input name="name" required minLength={2} maxLength={20} autoComplete="name" /></Field>
        {role === 'student' ? (
          <>
            <Field label="학번"><input key="no" name="studentNo" required inputMode="numeric" pattern="\d{2,10}" maxLength={10} autoComplete="off" title="숫자 2~10자리" /></Field>
            <Field label="학부나 트랙"><input key="track" name="dept" required minLength={2} maxLength={30} autoComplete="off" /></Field>
            <p className="hint">문제가 생겼을 때 운영자만 확인해요. 단, 계좌의 예금주 이름은 맡은 선배에게 보여요.</p>
          </>
        ) : (
          <>
            <label className="check"><input type="checkbox" checked={outside} onChange={() => { setOutside(!outside); setAgreed([]) }} /><span>한성대를 다닌 적이 없어요</span></label>
            {outside && !school && <Field label="학교 이름 (선택)" hint="한성대가 아니면 적어 주세요. 본인이 입력한 값으로 표시돼요"><input name="univ" maxLength={20} autoComplete="off" /></Field>}
            {!outside && <Field label="입학 연도" hint="2018년에 입학했으면 18"><span className="money year"><input name="studentNo" required inputMode="numeric" pattern="\d{2}" maxLength={4} autoComplete="off" title="입학 연도 두 자리" placeholder="예: 18" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').replace(/^(?:19|20)(\d\d)$/, '$1'))} /><span>학번</span></span></Field>}
            <Notice title={outside ? '맡은 후배에게 ‘익명의 선배님’으로 보여요' : `맡은 후배에게 ‘${/^\d\d$/.test(year) ? year : '○○'}학번 선배 부기’로 보여요`}>송금하면 후배 통장에 이름이 찍힐 수 있어요</Notice>
          </>
        )}
        <fieldset className="agree">
          <legend>약관 동의</legend>
          <label className="check all"><input type="checkbox" checked={all} onChange={() => setAgreed(all ? [] : items.map((x) => x.key))} /><span><strong>전체 동의</strong></span></label>
          {items.map(({ key: k, name, about }) => (
            <div key={role + k}>
              <label className="check"><input type="checkbox" required checked={agreed.includes(k)} onChange={() => setAgreed(agreed.includes(k) ? agreed.filter((x) => x !== k) : [...agreed, k])} /><span>{name}</span></label>
              {about && <dl>{about.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>}
            </div>
          ))}
          <p className="hint">각 필수 항목의 동의를 거부할 수 있어요. 거부하면 가입할 수 없어요. 한마디와 다른 학교 이름은 적지 않아도 돼요.</p>
        </fieldset>
        <button className="main wide" disabled={busy}>가입하기</button>
      </form>
    </div>
  )
}

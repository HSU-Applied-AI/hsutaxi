import { api } from '../api'
import { OPERATOR, PURGE_DATE } from '../config'
import { AskButton, useApp, useRun } from '../ui'

export function My() {
  const { me } = useApp(), { busy, run } = useRun(), p = me?.profile
  const linked = !!me?.requests.some((r) => ['claimed', 'receipt', ...(p?.role === 'student' ? ['sent'] : [])].includes(r.status))
  return (
    <>
      <h1>내 정보</h1>
      <section className="card who">
        <span className="face"><img src="/bugi.svg" alt="" /></span>
        <div><strong>{p?.name ?? (me ? '가입 전이에요' : '로그인 전이에요')}</strong><p className="hint">{p ? `${p.role === 'student' ? '재학생' : '선배'} · ${p.year ? `${p.year}학번` : p.dept}` : me ? me.email : '로그인하면 요청하거나 도울 수 있어요'}</p></div>
      </section>
      {!p && <a className="button main wide" href={me ? '#/request' : '#/login'}>{me ? '가입하기' : '로그인'}</a>}
      <ul className="rows">
        {p && <li><span>계정</span><span className="value">{me!.email}</span></li>}
        {p && <li><a href="#/alerts">알림</a></li>}
        <li><a href="#/faq">자주 묻는 질문</a></li>
        <li><a href="#/terms">이용약관</a></li>
        <li><a href="#/privacy">개인정보처리방침</a></li>
      </ul>
      <ul className="rows">
        <li><span>운영</span><span className="value">{OPERATOR.name}</span></li>
        <li><span>문의</span><span className="value">{OPERATOR.contact}</span></li>
      </ul>
      {me && <button className="plate" disabled={busy} onClick={() => void run(() => api('POST', '/auth/logout'), '로그아웃했어요.')}>로그아웃</button>}
      {p && (
        <div className="leave">
          <AskButton label="탈퇴하기" kind="quiet" disabled={busy || linked} title="탈퇴할까요?" yes="탈퇴하기"
            text={`이름, 학번, 메일과 기다리던 요청을 바로 지워요. 택시비를 두 번 받는 일을 막으려고 이미 받았다는 표시만 ${PURGE_DATE}까지 남겨요.`}
            onYes={() => void run(() => api('POST', '/leave'), '탈퇴했어요. 이용해 주셔서 고맙습니다.').then((ok) => { if (ok) location.hash = '/' })} />
          {linked && <p className="hint">이어진 요청이 끝난 뒤에 탈퇴할 수 있어요.</p>}
        </div>
      )}
    </>
  )
}

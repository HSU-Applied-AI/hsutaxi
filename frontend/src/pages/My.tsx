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
        <span className="face"><img src="/hansung-logo.png" alt="" /></span>
        <div><strong>{p?.name ?? (me ? '가입 전' : '로그인해 주세요')}</strong>{me && <p className="hint">{p ? `${p.role === 'student' ? '재학생' : '선배'} · ${p.year ? `${p.year}학번` : p.dept ?? '익명의 선배님'}${p.univ ? ` · ${p.univ} (본인 입력)` : ''}` : me.email}</p>}</div>
      </section>
      {!p && <a className="button main wide" href="#/login">{me ? '가입하기' : '로그인'}</a>}
      <ul className="rows">
        {p && <li><span>계정</span><span className="value">{me!.email}</span></li>}
        {p && <li><a href="#/alerts">알림</a></li>}
        <li><a href="#/faq">자주 묻는 질문</a></li>
        <li><a href="#/terms">이용약관</a></li>
        <li><a href="#/privacy">개인정보처리방침</a></li>
      </ul>
      <ul className="rows">
        <li><span>운영</span><span className="value">{OPERATOR.name}</span></li>
        {OPERATOR.contact && <li><span>문의</span><span className="value">{OPERATOR.contact}</span></li>}
      </ul>
      {me && <button className="plate" disabled={busy} onClick={() => void run(() => api('POST', '/auth/logout'), '로그아웃했어요')}>로그아웃</button>}
      {p && (
        <div className="leave">
          <AskButton label="탈퇴" kind="quiet" disabled={busy || linked} title="탈퇴할까요?" yes="탈퇴하기"
            text={`이름, 학번, 메일, 사진을 바로 지우고 기다리던 요청은 내려요. 요청 기록과 받았다는 표시는 누구 것인지 바로 알 수 없게 바꿔 ${PURGE_DATE}까지 남겨요.`}
            onYes={() => void run(() => api('POST', '/leave'), '탈퇴했어요').then((ok) => { if (ok) location.hash = '/' })} />
          {linked && <p className="hint">진행 중인 요청이 끝나면 탈퇴할 수 있어요</p>}
        </div>
      )}
    </>
  )
}

import { api } from '../api'
import { OPERATOR } from '../config'
import { useApp, useRun } from '../ui'

export function My() {
  const { me } = useApp(), { busy, run } = useRun(), p = me?.profile
  return (
    <>
      <h1>내 정보</h1>
      <section className="card who">
        <span className="face"><img src="/bugi.svg" alt="" /></span>
        <div><strong>{p?.name ?? (me ? '가입 전이에요' : '로그인 전이에요')}</strong><p className="hint">{p ? `${p.role === 'student' ? '재학생' : '선배'} · ${p.year ? `${p.year}학번 ` : ''}${p.dept}` : me ? me.email : '로그인하면 요청하거나 도울 수 있어요'}</p></div>
      </section>
      {!p && <a className="button main wide" href={me ? '#/request' : '#/login'}>{me ? '가입하기' : '로그인'}</a>}
      <ul className="rows">
        {p && <li><span>계정</span><span className="value">{me!.email}</span></li>}
        <li><a href="#/terms">이용약관</a></li>
        <li><a href="#/privacy">개인정보처리방침</a></li>
      </ul>
      <ul className="rows">
        <li><span>운영</span><span className="value">{OPERATOR.name}</span></li>
        <li><span>문의</span><span className="value">{OPERATOR.contact}</span></li>
      </ul>
      {me && <button className="plate" disabled={busy} onClick={() => void run(() => api('POST', '/auth/logout'), '로그아웃했어요.')}>로그아웃</button>}
    </>
  )
}

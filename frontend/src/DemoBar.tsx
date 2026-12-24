import { become, persona, type Persona } from './demo'
import { useApp } from './ui'

const PEOPLE: [Persona, string, string][] = [['guest', '로그인 전', '/'], ['student', '재학생', '/request'], ['alumni', '선배', '/help'], ['new', '가입 전', '/request'], ['admin', '운영자', '/admin']]

/** 서버 없이 열었을 때만 나온다. 역할을 바꿔 가며 화면을 눌러 본다. */
export default function DemoBar() {
  const { reload } = useApp()
  const pick = (p: Persona, to: string) => { become(p); location.hash = to; void reload() }
  return (
    <div className="demo">
      <div className="demo-head">
        <strong>시연 모드</strong>
        <span>가상 데이터로 화면 미리보기</span>
      </div>
      <div className="demo-tabs" role="group" aria-label="볼 역할">{PEOPLE.map(([p, name, to]) => <button key={p} aria-pressed={persona() === p} onClick={() => pick(p, to)}>{name}</button>)}</div>
    </div>
  )
}

import { api, day, won, type Admin as Data, type Report } from '../api'
import { AskButton, Empty, Field, Loading, MoneyInput, PhotoButton, digits, fromKst, onSubmit, toKst, useGet, useRun } from '../ui'

const AGAINST = { student: '요청한 학생', sponsor: '맡은 선배', host: '방을 만든 학생' }

export function Admin() {
  const { data: d, error } = useGet<Data>('/admin'), { busy, run } = useRun()
  if (!d) return <Loading error={error} />
  const save = (f: Record<string, FormDataEntryValue>, paused: boolean) => api('PUT', '/admin/settings', {
    openAt: fromKst(String(f.openAt)), closeAt: fromKst(String(f.closeAt)), proofCloseAt: fromKst(String(f.proofCloseAt)), perPerson: digits(f.perPerson), totalCap: digits(f.totalCap), paused,
  })
  const { openAt, closeAt, proofCloseAt, perPerson, totalCap, paused } = d
  return (
    <>
      <div className="head"><h1>운영</h1>
        <AskButton label={paused ? '다시 열기' : '모두 멈추기'} kind={paused ? 'main' : 'danger'} disabled={busy} title={paused ? '다시 열까요?' : '새 요청과 연결을 멈출까요?'} text={paused ? undefined : '이미 연결된 건의 영수증과 송금 확인은 계속돼요.'} yes={paused ? '열기' : '멈추기'}
          onYes={() => void run(() => api('PUT', '/admin/settings', { openAt, closeAt, proofCloseAt, perPerson, totalCap, paused: !paused }), paused ? '다시 열었어요.' : '멈췄어요.')} />
      </div>
      <dl className="stats">
        <div><dt>기다리는 후배</dt><dd>{d.waiting}명</dd></div>
        <div><dt>선배와 연결</dt><dd>{d.linked}명</dd></div>
        <div><dt>입금 확인</dt><dd>{d.done}명 · {won(d.doneSum)}</dd></div>
        <div><dt>맡기로 한 금액</dt><dd>{won(d.used)} / {won(d.totalCap)}</dd><progress max={d.totalCap || 1} value={d.used} aria-label="전체 한도 중 쓴 몫" /></div>
      </dl>

      <section>
        <h2>신고 <span className="count">{d.reports.length}건</span></h2>
        {d.reports.length === 0 ? <Empty title="처리할 신고가 없어요" /> : <ul className="cards">{d.reports.map((r) => <Item key={r.id} r={r} />)}</ul>}
      </section>

      <section className="narrow">
        <h2>시간과 한도</h2>
        <form className="card" onSubmit={onSubmit((f) => void run(() => save(f, paused), '저장했어요.'))}>
          <Field label="여는 시각"><input type="datetime-local" name="openAt" required defaultValue={toKst(openAt)} /></Field>
          <Field label="새 요청 마감"><input type="datetime-local" name="closeAt" required defaultValue={toKst(closeAt)} /></Field>
          <Field label="영수증 마감"><input type="datetime-local" name="proofCloseAt" required defaultValue={toKst(proofCloseAt)} /></Field>
          <Field label="한 사람 한도" hint="최대 50,000원"><MoneyInput name="perPerson" value={perPerson} /></Field>
          <Field label="전체 한도" hint="최대 9,900,000원. 기부금품 등록 기준인 1천만 원보다 낮게 막아 두었어요."><MoneyInput name="totalCap" value={totalCap} /></Field>
          <button className="main" disabled={busy}>저장</button>
        </form>
      </section>
    </>
  )
}

function Item({ r }: { r: Report }) {
  const { busy, run } = useRun(), who = AGAINST[r.against]
  const act = (action: 'skip' | 'hide' | 'ban', done: string) => () => void run(() => api('POST', `/admin/reports/${r.id}`, { action }), done)
  return (
    <li className="card">
      <div className="head"><strong>{r.area ?? '지워진 글'}</strong><span className="hint">{day(r.createdAt)}</span></div>
      <p>{r.reason}</p>
      <p className="hint">신고 대상: {who}</p>
      <div className="row">
        {r.hasPhoto && <PhotoButton id={r.targetId} />}{r.hasAttend && <PhotoButton id={r.targetId} what="attend" />}
        <button className="ghost" disabled={busy} onClick={act('skip', '그대로 두었어요.')}>문제없음</button>
        <AskButton label={r.against === 'sponsor' ? '연결 끊기' : '글 내리기'} disabled={busy} title={r.against === 'sponsor' ? '선배와의 연결을 끊을까요?' : '글을 내릴까요?'} text={r.against === 'sponsor' ? '학생 요청은 남고 다른 선배를 기다리게 돼요.' : undefined} yes="확인" onYes={act('hide', '처리했어요.')} />
        <AskButton label="이용 막기" kind="danger" disabled={busy} title={`${who}의 이용을 막을까요?`} text="이 계정은 더는 쓸 수 없어요. 이 화면에서는 되돌릴 수 없어요." yes="막기" onYes={act('ban', '이용을 막았어요.')} />
      </div>
    </li>
  )
}

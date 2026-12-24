import { api, day, won, type Admin as Data, type Report } from '../api'
import { sponsorName } from '../notices'
import { AskButton, Empty, Field, Loading, MoneyInput, PhotoButton, digits, fromKst, onSubmit, toKst, useGet, useRun } from '../ui'

const AGAINST = { student: '요청한 학생', sponsor: '맡은 선배', host: '방을 만든 학생' }

export function Admin() {
  const { data: d, error } = useGet<Data>('/admin'), { busy, run } = useRun()
  if (!d) return <Loading error={error} />
  const save = (f: Record<string, FormDataEntryValue>, paused: boolean) => api('PUT', '/admin/settings', {
    openAt: fromKst(String(f.openAt)), closeAt: fromKst(String(f.closeAt)), proofCloseAt: fromKst(String(f.proofCloseAt)), perPerson: digits(f.perPerson), totalCap: digits(f.totalCap), paused, rev: d.rev,
  })
  const { openAt, closeAt, proofCloseAt, perPerson, totalCap, paused } = d
  return (
    <>
      <div className="head"><h1>운영</h1>
        <AskButton label={paused ? '다시 열기' : '모두 멈추기'} kind={paused ? 'main' : 'danger'} disabled={busy} title={paused ? '다시 열까요?' : '새 요청과 연결을 멈출까요?'} text={paused ? undefined : '연결된 건은 그대로 진행돼요'} yes={paused ? '열기' : '멈추기'}
          onYes={() => void run(() => api('PUT', '/admin/settings', { paused: !paused, rev: d.rev }), paused ? '다시 열었어요' : '멈췄어요')} />
      </div>
      <dl className="stats">
        <div><dt>기다리는 후배</dt><dd>{d.waiting}명</dd></div>
        <div><dt>연결된 후배</dt><dd>{d.linked}명</dd></div>
        <div><dt>입금 확인</dt><dd>{d.done}명 · {won(d.doneSum)}</dd></div>
        <div><dt>맡기로 한 금액</dt><dd>{won(d.used)} / {won(d.totalCap)}</dd><progress max={d.totalCap || 1} value={d.used} aria-label="전체 한도 중 쓴 몫" /></div>
      </dl>

      <section>
        <h2>신고 <span className="count">{d.reports.length}건</span></h2>
        {d.reports.length === 0 ? <Empty title="처리할 신고가 없어요" /> : <ul className="cards">{d.reports.map((r) => <Item key={r.id} r={r} />)}</ul>}
      </section>

      {d.cheers.length > 0 && (
        <section>
          <h2>선배 한마디 <span className="count">{d.cheers.length}건</span></h2>
          <ul className="list">{d.cheers.map((c) => (
            <li key={c.id}>
              <div><strong>{c.text}</strong><span className="hint">{sponsorName({ sponsorYear: c.year })}</span></div>
              <AskButton label="내리기" disabled={busy} title="이 한마디를 내릴까요?" text="첫 화면에서 사라지고, 그 선배는 이 후원에 다시 쓸 수 없어요" yes="내리기" onYes={() => void run(() => api('POST', `/admin/cheers/${c.id}`), '내렸어요')} />
            </li>
          ))}</ul>
        </section>
      )}

      <section className="narrow">
        <h2>시간과 한도</h2>
        <form className="card" onSubmit={onSubmit((f) => void run(() => save(f, paused), '저장했어요'))}>
          <Field label="여는 시각"><input type="datetime-local" name="openAt" required defaultValue={toKst(openAt)} /></Field>
          <Field label="새 요청 마감"><input type="datetime-local" name="closeAt" required defaultValue={toKst(closeAt)} /></Field>
          <Field label="영수증 마감"><input type="datetime-local" name="proofCloseAt" required defaultValue={toKst(proofCloseAt)} /></Field>
          <Field label="1인 한도" hint="최대 50,000원"><MoneyInput name="perPerson" value={perPerson} /></Field>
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
        <button className="ghost" disabled={busy} onClick={act('skip', '그대로 뒀어요')}>문제없음</button>
        <AskButton label={r.against === 'sponsor' ? '연결 끊기' : '글 내리기'} disabled={busy} title={r.against === 'sponsor' ? '선배와의 연결을 끊을까요?' : '글을 내릴까요?'} text={r.against === 'sponsor' ? '학생은 다른 선배를 다시 기다려요' : undefined} yes="확인" onYes={act('hide', '처리했어요')} />
        <AskButton label="이용 막기" kind="danger" disabled={busy} title={`${who}의 이용을 막을까요?`} text="이 화면에서는 되돌릴 수 없어요" yes="막기" onYes={act('ban', '이용을 막았어요')} />
      </div>
    </li>
  )
}

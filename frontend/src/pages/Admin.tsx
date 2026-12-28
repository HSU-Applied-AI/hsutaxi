import { useState } from 'react'
import { api, day, won, type Admin as Data, type Report } from '../api'
import { sponsorName } from '../notices'
import { AskButton, Empty, Field, Loading, MoneyInput, PhotoButton, digits, fromKst, onSubmit, toKst, useGet, useRun } from '../ui'

export const AGAINST = { student: '요청한 학생', sponsor: '맡은 선배', host: '방을 만든 학생', guest: '방에 들어온 학생' }
export const against = (r: Pick<Report, 'against' | 'whom'>) => AGAINST[r.against] + (r.against === 'guest' && r.whom ? ` (${r.whom})` : '')
/** 신고된 뒤 방장이 바뀔 수 있다. 서버는 지금 방장이면 방을 닫고 아니면 그 사람만 내보내므로, 단추도 지금 역할로 고른다. */
const role = (r: Report) => (r.target === 'ride' && r.area ? (r.whom === '방장' ? 'host' : 'guest') : r.against)
/** 신고된 글이나 사람을 치우는 단추: 이름, 묻는 말, 덧붙이는 말 */
const HIDE = { sponsor: ['연결 끊기', '선배와의 연결을 끊을까요?', '학생은 다른 선배를 다시 기다려요'], guest: ['방에서 내보내기', '이 사람만 방에서 내보낼까요?', '이 방에 쓴 말이 지워지고 다시 못 들어와요. 방은 그대로 있어요.'], student: ['글 내리기', '글을 내릴까요?'], host: ['방 닫기', '방을 닫을까요?', '들어온 사람도 모두 나가고 대화도 지워져요'] }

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
        <div><dt>선배 송금 표시</dt><dd>{d.sentCount ?? 0}건 · {won(d.sentSum ?? 0)}</dd></div>
        <div><dt>입금 확인</dt><dd>{d.done}명 · {won(d.doneSum)}</dd></div>
        <div><dt>맡기로 한 금액</dt><dd>{won(d.used)} / {won(d.totalCap)}</dd><progress max={d.totalCap || 1} value={d.used} aria-label="전체 한도 중 쓴 몫" /></div>
      </dl>

      {d.stages && (
        <section>
          <h2>진행 단계별 현황</h2>
          <dl className="stage-grid card">
            <div><dt>대기</dt><dd>{d.stages.open.count}건</dd><small>{won(d.stages.open.sum)}</small></div>
            <div><dt>영수증 대기</dt><dd>{d.stages.claimed.count}건</dd><small>{won(d.stages.claimed.sum)}</small></div>
            <div><dt>송금 대기</dt><dd>{d.stages.receipt.count}건</dd><small>{won(d.stages.receipt.sum)}</small></div>
            <div><dt>송금 표시</dt><dd>{d.stages.sent.count}건</dd><small>{won(d.stages.sent.sum)}</small></div>
            <div><dt>입금 확인</dt><dd>{d.stages.done.count}건</dd><small>{won(d.stages.done.sum)}</small></div>
            <div><dt>취소됨</dt><dd>{d.stages.cancelled.count}건</dd><small>{won(d.stages.cancelled.sum)}</small></div>
          </dl>
          <p className="hint">가입 {d.members ?? '-'}명(재학생 {d.students ?? '-'} · 선배 {d.alumni ?? '-'}) · 미리 돕기 {d.offers ?? 0}건(최대 {won(d.offerMaxSum ?? 0)})</p>
        </section>
      )}

      <section>
        <h2>문의 게시판 <span className="count">대기 {d.inquiriesWaiting ?? 0}건</span></h2>
        <ul className="rows"><li><a href="#/inquiries"><span><strong>문의 확인·답변하기</strong><small>{d.inquiriesWaiting ? `답변을 기다리는 문의가 ${d.inquiriesWaiting}건 있어요` : '새 문의가 올라오면 여기에 표시돼요'}</small></span></a></li></ul>
      </section>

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

/** 은행 기록이 아니라 두 사람이 누른 시각이다. */
export function Progress({ p, against }: { p: NonNullable<Report['progress']>; against: Report['against'] }) {
  return (
    <>
      <p>금액 {won(p.amount)}</p>
      {p.sentAt && <p>선배가 보냈다고 함: {day(p.sentAt)}</p>}
      {p.missingAt && <p>학생이 안 들어왔다고 함: {day(p.missingAt)}</p>}
      {p.missingAt && <p>선배가 다시 확인함: {p.resentAt ? day(p.resentAt) : '아직 답 없음'}</p>}
      {p.switched && <p>{p.status === 'done' ? '선배를 바꾼 뒤 입금을 확인했어요. 두 번 받았을 수 있어요.' : '안 들어왔다고 해서 선배를 바꾼 적이 있어요.'}</p>}
      {p.switched && against === 'sponsor' && <p>아래 버튼은 학생이 아니라 신고된 선배에게 적용돼요.</p>}
      <p className="hint">두 사람이 누른 기록이에요. 실제 입금 여부는 알 수 없어요.</p>
    </>
  )
}

function Item({ r }: { r: Report }) {
  const { busy, run } = useRun(), who = against(r), [hide, askHide, more] = HIDE[role(r)]
  const [reply, setReply] = useState('')
  const act = (action: 'skip' | 'hide' | 'ban', done: string) => () => {
    const trimmed = reply.trim()
    void run(() => api('POST', `/admin/reports/${r.id}`, trimmed ? { action, reply: trimmed } : { action }), done)
  }
  return (
    <li className="card">
      <div className="head"><strong>{r.area ?? '지워진 글'}</strong><span className="hint">{day(r.createdAt)}</span></div>
      <p>{r.reason}</p>
      <p className="hint">신고 대상: {who}</p>
      {r.progress && <Progress p={r.progress} against={r.against} />}
      {r.canReply === false ? <p className="hint">신고한 사람을 알 수 없어 답장을 보낼 수 없어요.</p> : <Field label="신고자에게 답장 (선택)" hint="처리 버튼을 누르면 신고자 알림으로 함께 전달돼요">
        <input value={reply} onChange={(e) => setReply(e.target.value)} maxLength={300} placeholder="예: 안내 감사합니다. 3시간이 지나면 다른 선배 찾기를 눌러 주세요." />
      </Field>}
      <div className="row">
        {r.hasPhoto && <PhotoButton id={r.targetId} />}{r.hasAttend && <PhotoButton id={r.targetId} what="attend" />}
        <button className="ghost" disabled={busy} onClick={act('skip', '그대로 뒀어요')}>문제없음</button>
        <AskButton label={hide!} disabled={busy} title={askHide!} text={more} yes="확인" onYes={act('hide', '처리했어요')} />
        <AskButton label="이용 막기" kind="danger" disabled={busy} title={`${who}의 이용을 막을까요?`} text="이 화면에서는 되돌릴 수 없어요" yes="막기" onYes={act('ban', '이용을 막았어요')} />
      </div>
    </li>
  )
}

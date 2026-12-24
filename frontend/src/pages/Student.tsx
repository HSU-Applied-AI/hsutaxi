import { useEffect, useState } from 'react'
import { api, day, toJpeg, uploadPhoto, won, type Req } from '../api'
import { Taxi } from '../Scene'
import { AskButton, Empty, Field, MoneyInput, PhotoButton, ReportButton, digits, onSubmit, useApp, useRun } from '../ui'

const STEPS = ['요청', '연결', '영수증', '송금', '완료']
const stepOf = (r: Req) => ({ open: 0, claimed: 1, receipt: 2, sent: 3, done: 4 })[r.status]

export function Student() {
  const { me } = useApp(), r = me!.requests[0]
  return <div className="narrow">{r ? <Mine r={r} /> : <Ask />}</div>
}

function Ask() {
  const { state: s } = useApp(), { busy, run } = useRun()
  if (s.paused) return <Empty title="잠시 멈춰 두었어요">운영자가 다시 열면 요청할 수 있어요.</Empty>
  if (s.now < s.openAt) return <Empty title="아직 열기 전이에요">{day(s.openAt)}부터 요청할 수 있어요.</Empty>
  if (s.now > s.closeAt) return <Empty title="새 요청은 마감했어요">{day(s.closeAt)}에 닫혔어요.</Empty>
  return (
    <>
      <h1>택시비 요청하기</h1>
      <p>선배에게는 동네와 금액만 보여요. 한 사람이 한 번만 올릴 수 있어요.</p>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/requests', { area: f.area, estimate: digits(f.estimate), attending: true }), '요청을 올렸어요.'))}>
        <Field label="가는 동네" hint="동까지만 적어 주세요. 자세한 주소는 적지 마세요."><input name="area" required minLength={2} maxLength={20} placeholder="예: 노원구 상계동" autoComplete="off" /></Field>
        <Field label="예상 택시비" hint="택시 앱에서 학교부터 집까지 찍어 보고 적어 주세요. 이 금액보다 더 받을 수는 없어요."><MoneyInput name="estimate" max={s.perPerson} /></Field>
        <label className="check"><input type="checkbox" required /><span>총회에 참석하고, 끝난 뒤 실제로 택시를 타고 집에 갈 거예요.</span></label>
        <button className="main wide" disabled={busy}>요청 올리기</button>
      </form>
    </>
  )
}

function Mine({ r }: { r: Req }) {
  const { state: s } = useApp(), { busy, run } = useRun(), now = stepOf(r)
  const cancel = <AskButton label="요청 취소" kind="quiet" disabled={busy} title="요청을 취소할까요?" text={r.status === 'claimed' ? '맡아 준 선배와의 연결도 끊어져요.' : '취소한 뒤에는 처음부터 다시 올려야 해요.'} yes="취소하기" onYes={() => void run(() => api('POST', `/requests/${r.id}/cancel`), '요청을 취소했어요.')} />
  return (
    <>
      <section className="live">
        <div className="head"><h1>{r.area}</h1><span className="won">{won(r.amount ?? r.estimate)}</span></div>
        <ol className="track" aria-label="진행 상황">
          {STEPS.map((name, i) => <li key={name} className={i < now ? 'past' : ''} aria-current={i === now ? 'step' : undefined}>{name}</li>)}
          <li className="car" style={{ left: `${10 + now * 20}%` }} aria-hidden="true"><svg viewBox="-4 -12 178 98"><g transform="translate(170) scale(-1 1)"><Taxi /></g></svg></li>
        </ol>
      </section>

      {r.status === 'open' && (
        <section className="card center">
          <img className="bugi" src="/bugi-side.svg" alt="" />
          <h2>선배를 찾고 있어요</h2>
          <p>{r.hasPhoto ? '올린 영수증은 그대로 있어요. 새 선배가 맡으면 바로 보내 줄 수 있어요.' : '선배가 맡으면 이 화면이 바뀌어요. 연결되지 않을 수도 있으니, 막차가 있다면 먼저 타세요.'}</p>
          {!r.hasPhoto && cancel}
        </section>
      )}
      {r.status === 'claimed' && (
        <>
          <section className="card">
            <h2>선배가 맡았어요. 조심히 들어가세요</h2>
            <p>집에 도착하면 아래에 영수증과 계좌를 올려 주세요. {day(s.proofCloseAt)}까지 올려야 해요.</p>
            <Sponsor r={r} />
          </section>
          <Receipt r={r} />
          <div className="row">{cancel}<ReportButton target="request" id={r.id} /></div>
        </>
      )}
      {r.status === 'receipt' && (
        <section className="card">
          <h2>선배가 보낼 차례예요</h2>
          <p>선배가 영수증을 보고 {r.bank} {r.account}(으)로 {won(r.amount!)}을 보내요.</p>
          <Sponsor r={r} />
          <div className="row">
            <PhotoButton id={r.id} />
            {r.canRematch && <AskButton label="다른 선배 찾기" disabled={busy} title="다른 선배를 찾을까요?" text="지금 선배와의 연결을 끊고 다시 목록에 올려요. 혹시 이미 입금됐는지 통장을 먼저 확인해 주세요." yes="다시 올리기" onYes={() => void run(() => api('POST', `/requests/${r.id}/rematch`), '다시 목록에 올렸어요.')} />}
            <ReportButton target="request" id={r.id} />
          </div>
          {!r.canRematch && <p className="hint">12시간이 지나도 안 오면 다른 선배를 찾을 수 있어요.</p>}
        </section>
      )}
      {r.status === 'sent' && (
        <section className="card">
          <h2>통장을 확인해 주세요</h2>
          <Sponsor r={r} />
          <p>선배가 {won(r.amount!)}을 보냈다고 했어요. 입금을 확인하면 계좌 정보를 바로 지워요.</p>
          <form onSubmit={onSubmit((f) => void run(() => api('POST', `/requests/${r.id}/confirm`, { thanks: f.thanks }), '확인했어요. 계좌 정보를 지웠어요.'))}>
            <Field label="선배에게 한마디 (안 적어도 돼요)" hint="이름이나 연락처는 적지 마세요."><textarea name="thanks" maxLength={100} rows={2} /></Field>
            <button className="main wide" disabled={busy}>입금됐어요</button>
          </form>
          <p className="hint">돈이 안 들어왔으면 누르지 말고 신고해 주세요.</p>
          <ReportButton target="request" id={r.id} />
        </section>
      )}
      {r.status === 'done' && (
        <section className="card center">
          <img className="bugi" src="/bugi.svg" alt="" />
          <h2>잘 도착해서 다행이에요</h2>
          <p>{sponsorName(r)}가 {won(r.amount!)}을 보내 줬어요. 계좌 정보는 지웠어요.</p>
          {r.thanks && <blockquote>{r.thanks}</blockquote>}
        </section>
      )}
    </>
  )
}

const sponsorName = (r: Req) => (r.sponsorYear && r.sponsorDept ? `${r.sponsorYear}학번 ${r.sponsorDept} 선배` : '선배')
/** 맡은 선배를 학번과 학과로만 보여 준다. */
const Sponsor = ({ r }: { r: Req }) => (
  <div className="sponsor">
    <span className="face"><img src="/bugi.svg" alt="" /></span>
    <div><strong>{sponsorName(r)}</strong><p className="hint">{r.sponsorSchool ? '학교 계정으로 로그인했어요. 학번과 학과는 본인이 적은 내용이에요.' : '학번과 학과는 본인이 적은 내용이에요.'}</p></div>
  </div>
)

function Receipt({ r }: { r: Req }) {
  const { say } = useApp(), { busy, run } = useRun()
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])
  const pick = (file?: File) => { if (file) toJpeg(file).then((blob) => setPhoto({ blob, url: URL.createObjectURL(blob) }), (e: Error) => say(e.message, true)) }
  const send = async (f: Record<string, FormDataEntryValue>) => {
    await uploadPhoto(r.id, photo!.blob)
    await api('POST', `/requests/${r.id}/receipt`, { actual: digits(f.actual), bank: f.bank, account: f.account, holder: f.holder })
  }
  return (
    <form className="card" onSubmit={onSubmit((f) => { if (photo) void run(() => send(f), '영수증을 올렸어요.'); else say('영수증 사진을 먼저 골라 주세요.', true) })}>
      <h2>집에 도착했나요?</h2>
      <div className="field">
        <span className="label">영수증 사진</span>
        <label className="pick">
          <input type="file" accept="image/*" aria-label="영수증 사진" onChange={(e) => pick(e.target.files?.[0])} />
          {photo ? <><img className="preview" src={photo.url} alt="올릴 영수증 미리보기" />다른 사진 고르기</> : '사진 고르기'}
        </label>
        <span className="hint">택시 앱의 이용 내역을 캡처해도 돼요. 집 주소와 카드번호는 가리고 올려 주세요.</span>
      </div>
      <Field label="실제로 낸 택시비" hint={`요청한 ${won(r.estimate)}보다 많이 나왔어도 ${won(r.estimate)}까지만 받아요.`}><MoneyInput name="actual" /></Field>
      <div className="pair">
        <Field label="은행"><input name="bank" required minLength={2} maxLength={20} placeholder="예: 국민은행" autoComplete="off" /></Field>
        <Field label="예금주"><input name="holder" required minLength={2} maxLength={20} autoComplete="off" /></Field>
      </div>
      <Field label="계좌번호" hint="맡아 준 선배에게만 보이고, 입금을 확인하면 지워져요."><input name="account" required inputMode="numeric" pattern="[\d\s\-]{8,24}" title="숫자 8~16자리" autoComplete="off" /></Field>
      <button className="main wide" disabled={busy}>{busy ? '올리는 중…' : '영수증 올리기'}</button>
    </form>
  )
}

import { api, clock, day, won, type OpenReq, type Req } from '../api'
import { PLACE_DONGS } from '../config'
import { AskButton, Empty, Field, Loading, MoneyInput, Notice, PhotoButton, ReportButton, digits, useApp, useGet, useRun } from '../ui'
import { WAY, spot } from '../way'

export function Alumni() {
  const { me, state: s } = useApp(), mine = me!.requests, p = me!.profile!
  const { data, error } = useGet<OpenReq[]>('/requests'), { busy, run } = useRun()
  const closed = s.now > s.proofCloseAt
  return (
    <>
      <h1>후배 돕기</h1>
      {mine.length > 0 && <section><h2>내가 맡은 후배</h2><ul className="cards">{mine.map((r) => <Claimed key={r.id} r={r} />)}</ul></section>}
      {!s.paused && !closed && <Offer />}
      <section>
        <h2>기다리는 후배 {data && <span className="count">{data.length}명</span>}</h2>
        <p>맡으면 후배가 도착해 영수증을 올린 뒤 계좌가 보여요. 그때 직접 보내면 됩니다.</p>
        {s.paused && <Notice tone="warn">운영자가 잠시 멈춰 두었어요. 새로 맡을 수는 없지만, 이미 맡은 건은 그대로 진행해 주세요.</Notice>}
        {closed && <Notice>후원이 끝났어요. 고맙습니다.</Notice>}
        {!data ? <Loading error={error} /> : data.length === 0 ? <Empty title="지금 기다리는 후배가 없어요">기다리지 않아도 돼요. 위에서 미리 올려 두면 새 요청과 저절로 이어져요.</Empty> : (
          <ul className="list">{data.map((r) => (
            <li key={r.id}>
              <div><strong>{r.area}</strong><span className="hint">{WAY[r.way].name}<br />{spot(r)}<br />{r.arrived ? '도착해서 영수증까지 올렸어요' : `${clock(r.createdAt)}에 올림`}</span></div>
              <span className="won">{won(r.amount)}</span>
              <AskButton label="맡기" kind="main" disabled={busy || s.paused || closed} title={`${r.area} 후배를 맡을까요?`} yes="맡을게요"
                text={`${r.arrived ? '' : '최대 '}${won(r.amount)}을 후배 계좌로 직접 보내게 돼요. ${r.arrived ? '계좌가 바로 보여요.' : '실제 요금이 더 적으면 그만큼만 보내요.'} 후배에게는 ‘${p.year}학번 선배 부기’로 보여요.`}
                onYes={() => void run(() => api('POST', `/requests/${r.id}/claim`), '후배를 맡았어요. 고맙습니다.')} />
            </li>
          ))}</ul>
        )}
      </section>
    </>
  )
}

/** 기다리는 후배가 없어도 먼저 도움을 올려 둔다. */
function Offer() {
  const { me, state: s } = useApp(), { busy, run } = useRun(), o = me!.offer
  if (o) return (
    <section className="card offer">
      <h2>미리 도울게요 켜짐</h2>
      <p>한 사람에게 최대 {won(o.max)}, 앞으로 {o.left}명까지 저절로 이어져요. 이어지면 알려 드려요.</p>
      <div className="row"><AskButton label="그만두기" disabled={busy} title="미리 돕기를 끌까요?" text="이미 이어진 후배는 그대로예요." yes="끄기" onYes={() => void run(() => api('POST', '/offer/cancel'), '미리 돕기를 껐어요.')} /></div>
    </section>
  )
  return (
    <section className="card offer">
      <h2>미리 도울게요</h2>
      <p>얼마까지 도울지 올려 두면, 금액이 맞는 후배와 저절로 이어져요.</p>
      <div className="row">
        <AskButton label="올려 두기" kind="main" disabled={busy} title="얼마까지 도울까요?" text="지금 기다리는 후배 중에 맞는 사람이 있으면 바로 이어져요. 돈은 후배가 영수증을 올린 뒤에 직접 보내요." yes="올려 두기"
          onYes={(f) => void run(() => api('POST', '/offer', { max: digits(f.max), count: Number(f.count) }), '올려 두었어요. 고맙습니다.')}>
          <Field label="한 사람에게 최대"><MoneyInput name="max" max={s.perPerson} /></Field>
          <Field label="몇 명까지"><select name="count" defaultValue="1">{[1, 2, 3].map((n) => <option key={n} value={n}>{n}명</option>)}</select></Field>
        </AskButton>
      </div>
    </section>
  )
}

const reasons = (r: Req) => [...(r.kind === 'other' ? ['날짜나 금액이 안 보여요'] : [`${WAY[r.way].did} 곳이나 시각이 안 보여요`, `한성대 근처에서 ${WAY[r.way].did} 택시가 아니에요`]), ...(r.hasAttend ? ['참석 사진이 총회장이 아닌 것 같아요'] : []), '사진이 잘 안 보여요', '금액이 영수증과 달라요', '택시 영수증이 아니에요', '계좌로 보낼 수 없다고 나와요', '다른 이유가 있어요']

function Claimed({ r }: { r: Req }) {
  const { say, state: s } = useApp(), { busy, run } = useRun()
  const release = <AskButton label="그만 맡기" kind="quiet" disabled={busy} title="이 후배를 그만 맡을까요?" text="다시 목록에 올라가 다른 선배를 기다리게 돼요. 이미 돈을 보냈다면 누르지 마세요." yes="그만 맡기" onYes={() => void run(() => api('POST', `/requests/${r.id}/release`), '연결을 끊었어요.')} />
  const copy = () => navigator.clipboard.writeText(`${r.bank} ${r.account}`).then(() => say('계좌를 복사했어요.'), () => say('복사하지 못했어요. 길게 눌러 직접 복사해 주세요.', true))
  return (
    <li className="card">
      <div className="head"><strong>{r.area}</strong><span className="won">{won(r.amount ?? r.estimate)}</span></div>
      <p className="hint">{WAY[r.way].name} · {spot(r)}</p>
      {r.status === 'claimed' && <><p>{r.returned ? `영수증을 돌려보냈어요. 이유: ${r.returned}` : `후배가 ${WAY[r.way].end}에 도착해 영수증을 올리면 계좌가 보여요.`}</p><p className="hint">{day(s.proofCloseAt)}까지 안 올리면 연결이 저절로 풀려요.</p><div className="row">{release}</div></>}
      {r.status === 'receipt' && (
        <>
          <dl className="bank"><div><dt>은행</dt><dd>{r.bank}</dd></div><div><dt>계좌번호</dt><dd>{r.account}</dd></div><div><dt>예금주</dt><dd>{r.holder}</dd></div></dl>
          <p>영수증을 확인하고 은행 앱에서 {won(r.amount!)}을 보낸 다음 ‘보냈어요’를 눌러 주세요.</p>
          <ul className="checks"><li>{r.kind === 'other' ? '종이 영수증이나 이체 내역에는 타고 내린 곳이 안 나와요. 총회 날짜와 금액, 참석 사진이 맞는지 봐 주세요.' : `${r.place}에서 ${WAY[r.way].rode} 했어요. ${WAY[r.way].did} 곳이 한성대 근처(${PLACE_DONGS})인지, 총회 날 탄 택시인지 봐 주세요.`}</li><li>후배 통장에 내 이름이 찍힐 수 있어요. 알리고 싶지 않으면 은행 앱에서 ‘받는 분 통장 표시’를 바꿔 주세요.</li></ul>
          <div className="row">
            <AskButton label="보냈어요" kind="main" disabled={busy} title="정말 보냈나요?" text={`${r.holder} 님에게 ${won(r.amount!)}을 보낸 뒤에 눌러 주세요. 누르면 되돌릴 수 없어요.`} yes="보냈어요" onYes={() => void run(() => api('POST', `/requests/${r.id}/sent`), '후배에게 알렸어요.')} />
            <button type="button" className="ghost" onClick={() => void copy()}>계좌 복사</button>
            <PhotoButton id={r.id} />
            {r.hasAttend && <PhotoButton id={r.id} what="attend" />}
          </div>
          <div className="row">
            <AskButton label="영수증 돌려보내기" kind="quiet" disabled={busy} title="왜 돌려보내나요?" text="후배가 이유를 보고 고쳐서 다시 올려요. 이미 돈을 보냈다면 누르지 마세요." yes="돌려보내기" onYes={(f) => void run(() => api('POST', `/requests/${r.id}/return`, { reason: [f.reason, String(f.memo).trim()].filter(Boolean).join(' · ') }), '후배에게 알렸어요.')}>
              <Field label="이유"><select name="reason">{reasons(r).map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="덧붙일 말 (안 적어도 돼요)"><input name="memo" maxLength={60} autoComplete="off" /></Field>
            </AskButton>
            {release}<ReportButton target="request" id={r.id} /></div>
        </>
      )}
      {r.status === 'sent' && <p>보냈다고 알렸어요. 후배가 입금을 확인하면 끝나요.</p>}
      {r.status === 'done' && <><p>후배가 입금을 확인했어요. 고맙습니다.</p>{r.thanks && <blockquote>{r.thanks}</blockquote>}</>}
    </li>
  )
}

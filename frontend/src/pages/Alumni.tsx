import { api, clock, day, won, type OpenReq, type Req } from '../api'
import { AskButton, Empty, Loading, Notice, PhotoButton, ReportButton, useApp, useGet, useRun } from '../ui'

export function Alumni() {
  const { me, state: s } = useApp(), mine = me!.requests
  const { data, error } = useGet<OpenReq[]>('/requests'), { busy, run } = useRun()
  const closed = s.now > s.proofCloseAt
  return (
    <>
      <h1>후배 돕기</h1>
      {mine.length > 0 && <section><h2>내가 맡은 후배</h2><ul className="cards">{mine.map((r) => <Claimed key={r.id} r={r} />)}</ul></section>}
      <section>
        <h2>기다리는 후배 {data && <span className="count">{data.length}명</span>}</h2>
        <p>맡으면 후배가 집에 도착해 영수증을 올린 뒤 계좌가 보여요. 그때 직접 보내면 됩니다. 원하지 않으면 맡지 않아도 돼요.</p>
        <Notice title="돈은 후배 계좌로만 보내 주세요">운영자는 돈을 받지 않고, 모금 계좌도 없어요. 다른 계좌로 보내 달라는 연락은 사칭이에요. 송금하면 후배 통장에 내 이름이 찍힐 수 있으니, 알리고 싶지 않으면 은행 앱에서 ‘받는 분 통장 표시’를 바꿔 주세요.</Notice>
        {s.paused && <Notice tone="warn">운영자가 잠시 멈춰 두었어요. 새로 맡을 수는 없지만, 이미 맡은 건은 그대로 진행해 주세요.</Notice>}
        {closed && <Notice>후배 돕기가 끝났어요. 고맙습니다.</Notice>}
        {!data ? <Loading error={error} /> : data.length === 0 ? <Empty title="지금 기다리는 후배가 없어요">새 요청이 올라오면 여기에 나와요. 30초마다 새로 불러와요.</Empty> : (
          <ul className="list">{data.map((r) => (
            <li key={r.id}>
              <div><strong>{r.area}</strong><span className="hint">{r.arrived ? '집에 도착해서 영수증까지 올렸어요' : `${clock(r.createdAt)}에 올림`}</span></div>
              <span className="won">{won(r.amount)}</span>
              <AskButton label="맡기" kind="main" disabled={busy || s.paused || closed} title={`${r.area} 후배를 맡을까요?`} yes="맡을게요"
                text={`${r.arrived ? '' : '최대 '}${won(r.amount)}을 후배 계좌로 직접 보내게 돼요. ${r.arrived ? '계좌가 바로 보여요.' : '실제 요금이 더 적으면 그만큼만 보내요.'}`}
                onYes={() => void run(() => api('POST', `/requests/${r.id}/claim`), '후배를 맡았어요. 고맙습니다.')} />
            </li>
          ))}</ul>
        )}
      </section>
    </>
  )
}

function Claimed({ r }: { r: Req }) {
  const { say, state: s } = useApp(), { busy, run } = useRun()
  const release = <AskButton label="그만 맡기" kind="quiet" disabled={busy} title="이 후배를 그만 맡을까요?" text="다시 목록에 올라가 다른 선배를 기다리게 돼요. 이미 돈을 보냈다면 누르지 마세요." yes="그만 맡기" onYes={() => void run(() => api('POST', `/requests/${r.id}/release`), '연결을 끊었어요.')} />
  const copy = () => navigator.clipboard.writeText(`${r.bank} ${r.account}`).then(() => say('계좌를 복사했어요.'), () => say('복사하지 못했어요. 길게 눌러 직접 복사해 주세요.', true))
  return (
    <li className="card">
      <div className="head"><strong>{r.area}</strong><span className="won">{won(r.amount ?? r.estimate)}</span></div>
      {r.status === 'claimed' && <><p>후배가 집에 가는 중이에요. 영수증을 올리면 계좌가 보여요. 후배는 {day(s.proofCloseAt)}까지 올릴 수 있어요.</p><div className="row">{release}</div></>}
      {r.status === 'receipt' && (
        <>
          <dl className="bank"><div><dt>은행</dt><dd>{r.bank}</dd></div><div><dt>계좌번호</dt><dd>{r.account}</dd></div><div><dt>예금주</dt><dd>{r.holder}</dd></div></dl>
          <p>영수증을 확인하고 은행 앱에서 {won(r.amount!)}을 보낸 다음 ‘보냈어요’를 눌러 주세요.</p>
          <div className="row">
            <AskButton label="보냈어요" kind="main" disabled={busy} title="정말 보냈나요?" text={`${r.holder} 님에게 ${won(r.amount!)}을 보낸 뒤에 눌러 주세요. 누르면 되돌릴 수 없어요.`} yes="보냈어요" onYes={() => void run(() => api('POST', `/requests/${r.id}/sent`), '후배에게 알렸어요.')} />
            <button type="button" className="ghost" onClick={() => void copy()}>계좌 복사</button>
            <PhotoButton id={r.id} />
          </div>
          <div className="row">{release}<ReportButton target="request" id={r.id} /></div>
        </>
      )}
      {r.status === 'sent' && <p>보냈다고 알렸어요. 후배가 입금을 확인하면 끝나요.</p>}
      {r.status === 'done' && <><p>후배가 입금을 확인했어요. 고맙습니다.</p>{r.thanks && <blockquote>{r.thanks}</blockquote>}</>}
    </li>
  )
}

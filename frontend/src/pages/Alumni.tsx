import { ago, api, day, won, type OpenReq, type Req } from '../api'
import { PLACE_DONGS } from '../config'
import { AskButton, Empty, Field, Loading, MoneyInput, Notice, PhotoButton, ReportButton, digits, useApp, useGet, useRun } from '../ui'
import { sponsorName } from '../notices'
import { WAY } from '../way'

export function Alumni() {
  const { me, state: s } = useApp(), mine = me!.requests
  const active = mine.filter((r) => r.status !== 'done'), finished = mine.filter((r) => r.status === 'done')
  const { data, error } = useGet<OpenReq[]>('/requests'), { busy, run } = useRun()
  const beforeOpen = s.now < s.openAt, closed = s.now > s.proofCloseAt, away = !!me!.profile!.away
  return (
    <>
      <h1>후배 돕기</h1>
      <ul className="rows">
        <li>
          <label className="switch">
            <span>
              <strong>{away ? '자러 감 (쉬는 중)' : '깨어 있음'}</strong>
              <small>{away ? '매칭된 후배에게 자러 갔으니 잠시 기다려 달라고 표시 중이에요' : '자러 가실 때 켜 두면 매칭된 후배가 안심하고 기다릴 수 있어요'}</small>
            </span>
            <input type="checkbox" role="switch" checked={away} disabled={busy} onChange={() => void run(() => api('POST', '/away', { away: !away }), away ? '깨어 있음 상태로 바꿨어요' : '자러 감 상태로 바꿨어요')} />
          </label>
        </li>
      </ul>
      {beforeOpen && <Notice title={`${day(s.openAt)}부터 후원할 수 있어요`}>아직 요청이 열리지 않았어요. 미리 돕기를 켜 두시면 시작 시각 이후 맞는 후배와 바로 연결돼요.</Notice>}
      {active.length > 0 && <section><h2>내가 맡은 후배</h2><ul className="cards">{active.map((r) => <Claimed key={r.id} r={r} />)}</ul></section>}
      {!s.paused && !closed && <Offer />}
      <section>
        <h2>기다리는 후배 {data && <span className="count">{data.length}명</span>}</h2>
        <p>후배가 영수증을 올리면 계좌로 직접 보내요</p>
        {s.paused && <Notice tone="warn">잠시 멈췄어요. 맡은 건은 그대로 진행돼요.</Notice>}
        {closed && <Notice>이번 후원은 끝났어요</Notice>}
        {!data ? <Loading error={error} /> : data.length === 0 ? <Empty title={beforeOpen ? '아직 요청 시작 전이에요' : '기다리는 후배가 없어요'}>{beforeOpen ? `${day(s.openAt)}부터 후배 요청이 올라와요` : !s.paused && !closed && !me!.offer && '미리 돕기를 켜 두면 새 요청과 바로 연결돼요'}</Empty> : (
          <ul className="list">{data.map((r) => (
            <li key={r.id}>
              <div><strong>{r.area}</strong><span className="hint">{WAY[r.way].name}<br />{r.place} · {r.arrived ? '영수증 있음' : ago(r.createdAt, s.now)}</span></div>
              <span className="won">{won(r.amount)}</span>
              <AskButton label="맡기" kind="main" disabled={busy || s.paused || closed || beforeOpen} title={`${r.area} 후배를 맡을까요?`} yes="맡기"
                text={r.arrived ? `${won(r.amount)}을 후배 계좌로 직접 보내요. 계좌는 바로 보여요.` : `최대 ${won(r.amount)}을 후배 계좌로 직접 보내요. 실제 요금이 더 적으면 그만큼만 보내요.`}
                onYes={() => void run(() => api('POST', `/requests/${r.id}/claim`), '후배와 연결됐어요')} />
            </li>
          ))}</ul>
        )}
      </section>
      {finished.length > 0 && (
        <section>
          <details>
            <summary><strong>완료한 후원 {finished.length}건</strong></summary>
            <ul className="cards">{finished.map((r) => <Claimed key={r.id} r={r} />)}</ul>
          </details>
        </section>
      )}
    </>
  )
}

/** 기다리는 후배가 없어도 먼저 도움을 올려 둔다. */
function Offer() {
  const { me, state: s } = useApp(), { busy, run } = useRun(), o = me!.offer
  if (o) return (
    <section className="card offer">
      <h2>미리 돕기 켜짐</h2>
      <p>1명당 최대 {won(o.max)} · {o.left}명 남음</p>
      <div className="row"><AskButton label="끄기" disabled={busy} title="미리 돕기를 끌까요?" text="이미 연결된 후배는 그대로예요" yes="끄기" onYes={() => void run(() => api('POST', '/offer/cancel'), '미리 돕기를 껐어요')} /></div>
    </section>
  )
  return (
    <section className="card offer">
      <h2>미리 돕기</h2>
      <p>금액을 정해 두면 맞는 후배와 바로 연결돼요</p>
      <div className="row">
        <AskButton label="미리 돕기 켜기" kind="main" disabled={busy} title="얼마까지 도울까요?" text="맞는 후배가 있으면 바로 연결돼요. 돈은 후배가 영수증을 올린 뒤 직접 보내요." yes="켜기"
          onYes={(f) => void run(() => api('POST', '/offer', { max: digits(f.max), count: Number(f.count) }), '미리 돕기를 켰어요')}>
          <Field label="1명당 최대 금액"><MoneyInput name="max" max={s.perPerson} /></Field>
          <Field label="인원" hint="몇 명이든 도울 수 있어요"><input name="count" required inputMode="numeric" pattern="0*[1-9][0-9]*" maxLength={4} placeholder="예: 5" title="1부터 숫자로 적어 주세요" autoComplete="off" /></Field>
        </AskButton>
      </div>
    </section>
  )
}

const reasons = (r: Req) => ['계좌로 송금이 안 돼요 (계좌번호·예금주 오류)', ...(r.kind === 'other' ? ['날짜나 금액이 안 보여요'] : [`${WAY[r.way].did} 곳이나 시각이 안 보여요`, `한성대 근처에서 ${WAY[r.way].did} 택시가 아니에요`]), ...(r.hasAttend ? ['참석 사진이 총회장이 아닌 것 같아요'] : []), '사진이 흐려요', '금액이 영수증과 달라요', '택시 영수증이 아니에요', '기타']

function Claimed({ r }: { r: Req }) {
  const { say, state: s } = useApp(), { busy, run } = useRun()
  const release = <AskButton label="연결 취소" kind="quiet" disabled={busy} title="연결을 취소할까요?" text="후배는 다른 선배를 다시 기다려요. 이미 보냈다면 누르지 마세요." yes="연결 취소" onYes={() => void run(() => api('POST', `/requests/${r.id}/release`), '연결을 끊었어요')} />
  const copy = () => navigator.clipboard.writeText(`${r.bank} ${r.account}`).then(() => say('계좌를 복사했어요'), () => say('복사하지 못했어요. 길게 눌러 복사해 주세요.', true))
  const bank = <dl className="bank"><div><dt>은행</dt><dd>{r.bank}</dd></div><div><dt>계좌번호</dt><dd>{r.account}</dd></div><div><dt>예금주</dt><dd>{r.holder}</dd></div></dl>
  return (
    <li className="card">
      <div className="head"><strong>{r.area || WAY[r.way].name}</strong><span className="won">{won(r.amount ?? r.estimate)}</span></div>
      {r.place && <p className="hint">{WAY[r.way].name} · {r.place}</p>}
      {r.status === 'claimed' && <><p>{r.returned ? `영수증을 돌려보냈어요. 이유: ${r.returned}` : '후배가 영수증을 올리면 계좌가 보여요'}</p><p className="hint">{day(s.proofCloseAt)}까지 안 올리면 연결이 풀려요</p><div className="row">{release}</div></>}
      {r.status === 'receipt' && (
        <>
          <Notice title="도와주셔서 감사합니다, 선배님">오늘 받은 마음, 언젠가 저희도 후배에게 잇겠습니다.<br />보내시기 전에 영수증만 한번 잘 확인해 주세요.</Notice>
          {bank}
          {s.now <= s.proofCloseAt && <Notice tone="warn" title="계좌번호가 틀리거나 영수증이 이상한가요?">아래 ‘영수증·계좌 수정 요청’을 누르면 후배에게 바로 메일·알림이 가서 수정할 수 있어요.</Notice>}
          <p>{won(r.amount!)}을 보낸 뒤 ‘송금 완료’를 눌러 주세요</p>
          <ul className="checks"><li>{r.kind === 'other' ? '종이 영수증이나 친구에게 보낸 이체 내역이에요. 총회 날짜와 금액, 참석 사진이 맞는지 봐 주세요.' : `${WAY[r.way].did} 곳이 한성대 근처(${PLACE_DONGS})인지, 총회 날 탄 택시인지 봐 주세요`}</li><li>같이 탄 경우 영수증엔 택시 전체 요금이 나올 수 있어요. 후배가 요청한 {won(r.amount!)}만 보내 주시면 됩니다.</li><li>후배 통장에 이름이 찍힐 수 있어요. 은행 앱의 ‘받는 분 통장 표시’에서 바꿀 수 있어요.</li></ul>
          <div className="row">
            <AskButton label="송금 완료" kind="main" disabled={busy} title={`${r.holder} 님에게 ${won(r.amount!)}을 보냈나요?`} text="누르면 되돌릴 수 없어요" yes="송금 완료" onYes={(f) => void run(async () => { await api('POST', `/requests/${r.id}/sent`); if (String(f.cheer).trim()) await api('POST', `/requests/${r.id}/cheer`, { cheer: f.cheer }) }, '후배에게 알렸어요')}>
              <CheerField />
            </AskButton>
            <button type="button" className="ghost" onClick={() => void copy()}>계좌 복사</button>
            <PhotoButton id={r.id} />
            {r.hasAttend && <PhotoButton id={r.id} what="attend" />}
          </div>
          <div className="row">
            {s.now <= s.proofCloseAt && <AskButton label="영수증·계좌 수정 요청" kind="ghost" disabled={busy} title="후배에게 다시 요청할까요?" text="연결은 그대로 유지되고, 후배에게 메일과 사이트 알림이 바로 가요. 이미 보냈다면 누르지 마세요." yes="수정 요청 보내기" onYes={(f) => void run(() => api('POST', `/requests/${r.id}/return`, { reason: [f.reason, String(f.memo).trim()].filter(Boolean).join(' · ') }), '후배에게 알렸어요')}>
              <Field label="이유"><select name="reason">{reasons(r).map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="덧붙일 말 (선택)"><input name="memo" maxLength={60} placeholder="예: 계좌번호 한 자리가 빠진 것 같아요" autoComplete="off" /></Field>
            </AskButton>}
            {release}<ReportButton target="request" id={r.id} /></div>
        </>
      )}
      {r.status === 'sent' && !r.missingAt && <><p>후배의 입금 확인을 기다리고 있어요</p><MyCheer r={r} /></>}
      {r.status === 'sent' && r.missingAt && (
        <>
          <Notice tone="warn" title="후배에게 돈이 안 들어왔대요">{r.resentAt ? '다시 확인했다고 알렸어요. 후배가 통장을 보고 있어요.' : '계좌와 이체 내역을 다시 확인해 주세요. 이미 보냈다면 두 번 보내지 마세요.'}</Notice>
          {r.bank ? bank : <p className="hint">보관 기간이 지나 계좌를 지웠어요</p>}
          <div className="row">
            {!r.resentAt && <AskButton label="다시 확인했어요" kind="main" disabled={busy} title="이체 내역을 확인했나요?" text="후배에게 통장을 다시 봐 달라고 알려요" yes="다시 확인했어요" onYes={() => void run(() => api('POST', `/requests/${r.id}/resent`), '후배에게 알렸어요')} />}
            {r.bank && <button type="button" className="ghost" onClick={() => void copy()}>계좌 복사</button>}
            <ReportButton target="request" id={r.id} />
          </div>
        </>
      )}
      {r.status === 'done' && <><p>후배가 입금을 확인했어요</p>{r.thanks && <blockquote>{r.thanks}</blockquote>}<MyCheer r={r} /></>}
    </li>
  )
}

/** 첫 화면에 모두에게 보이는 글이라, 어디에 어떤 이름으로 나가는지 쓰는 자리에서 알린다. */
function CheerField({ value }: { value?: string }) {
  const { me } = useApp()
  return <Field label="선배 한마디 (선택)" hint={`후배가 입금을 확인하면 첫 화면에 ‘${sponsorName({ sponsorYear: me!.profile!.year })}’ 이름으로 모두에게 보여요. 이름이나 연락처는 적지 마세요.`}><textarea name="cheer" maxLength={60} rows={2} defaultValue={value} placeholder="예: 늦은 밤까지 고생했어요" /></Field>
}
function MyCheer({ r }: { r: Req }) {
  const { busy, run } = useRun()
  if (r.cheerOff) return <p className="hint">운영자가 한마디를 내렸어요</p>
  return (
    <>
      {r.cheer && <p>내 한마디 <q>{r.cheer}</q></p>}
      <div className="row"><AskButton key={r.cheer} label={r.cheer ? '한마디 고치기' : '한마디 남기기'} disabled={busy} title="선배 한마디" text={r.cheer && '비우고 저장하면 지워져요'} yes="저장" onYes={(f) => void run(() => api('POST', `/requests/${r.id}/cheer`, { cheer: f.cheer }), String(f.cheer).trim() ? '한마디를 저장했어요' : '한마디를 지웠어요')}><CheerField value={r.cheer} /></AskButton></div>
    </>
  )
}

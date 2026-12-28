import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, clock, day, share, toJpeg, uploadPhoto, won, type Kind, type Req, type Ride, type State } from '../api'
import { BANKS } from '../config'
import { jump, sponsorDid, sponsorName } from '../notices'
import { WAY, type Way } from '../way'
import { Taxi } from '../Scene'
import { RideTile, WHO } from './Rides'
import { AskButton, Empty, Field, Icon, Loading, MoneyInput, Notice, PhotoButton, PlaceSelect, ReportButton, Seg, TaxiButton, TellButton, digits, guardTap, onSubmit, useApp, useGet, useRun } from '../ui'

const STEPS = ['요청', '연결', '영수증', '송금', '완료']
const stepOf = (r: Req) => ({ open: 0, claimed: 1, receipt: 2, sent: 3, done: 4 })[r.status]

export function Student() {
  const { me, state: s } = useApp(), all = me!.requests, of = (w: Way) => all.find((x) => x.way === w)
  // 지금 할 일이 있는 길, 진행 중인 길 순서로 먼저 연다. 없으면 어디로 가는지부터 고른다.
  const [way, setWay] = useState<Way | null>(() => jump.way ?? (all.find((r) => r.status === 'sent' || r.status === 'claimed') ?? all.find((r) => r.status !== 'done'))?.way ?? null)
  useEffect(() => { jump.way = undefined }, [])
  const go = (w: Way | null) => { setWay(w); scrollTo(0, 0) }
  const shut = closed(s)
  if (!way) return <div className="narrow"><h1>택시비 요청</h1>{shut && !all.length ? shut : <Choose of={of} open={!shut} onPick={go} />}</div>
  const r = of(way), other: Way = way === 'home' ? 'come' : 'home'
  if (!r) return <div className="narrow"><div className="row"><button type="button" className="ghost" onClick={() => go(null)}>← 다시 고르기</button></div><h1>{WAY[way].start}</h1>{shut ?? <Ask key={way} way={way} />}</div>
  return (
    <div className="narrow">
      <h1>택시비 요청</h1>
      <Mine key={r.id} r={r} />
      {(of(other) || !shut) && <div className="tiles one"><WayTile way={other} r={of(other)} onPick={go} /></div>}
    </div>
  )
}

/** 요청을 받지 않는 때의 안내. 받고 있으면 없음 */
function closed(s: State) {
  if (s.paused) return <Empty title="잠시 멈췄어요">다시 열리면 요청할 수 있어요</Empty>
  if (s.now < s.openAt) return <Empty title="가입은 끝났어요">택시비 요청과 선배 매칭은 {day(s.openAt)}부터 할 수 있어요</Empty>
  if (s.now > s.closeAt) return <Empty title="요청이 마감됐어요">{day(s.closeAt)}까지 받았어요</Empty>
  return null
}

/** 들어오면 가장 먼저 보이는 화면. 큰 단추 두 개만 두고, 적을 칸은 고른 뒤에 보여 준다. */
function Choose({ of, open, onPick }: { of: (w: Way) => Req | undefined; open: boolean; onPick: (w: Way) => void }) {
  const { state: s } = useApp()
  return (
    <>
      <p>어디로 가나요?</p>
      <div className="tiles one">{(['home', 'come'] as const).filter((w) => open || of(w)).map((w) => <WayTile key={w} way={w} r={of(w)} blue={w === 'home'} onPick={onPick} />)}</div>
      {open && <p className="hint">한 번씩, 각각 {won(s.perPerson)}까지 받을 수 있어요</p>}
    </>
  )
}
function WayTile({ way, r, blue, onPick }: { way: Way; r?: Req; blue?: boolean; onPick: (w: Way) => void }) {
  return <button type="button" className={`tile ${blue ? 'blue' : ''}`} onClick={() => onPick(way)}><Icon name={way === 'home' ? 'home' : 'car'} /><strong>{WAY[way].start}</strong><span>{r ? `${r.status === 'done' ? '받았어요' : '진행 중이에요'} · 눌러서 보기` : WAY[way].when}</span></button>
}

function Ask({ way }: { way: Way }) {
  const { state: s } = useApp(), { busy, run } = useRun()
  const { data: rides, error } = useGet<Ride[]>('/rides'), ride = rides?.find((x) => x.joined && x.way === way), part = ride?.fare && Math.min(share(ride.fare, ride.people), s.perPerson)
  const [fill, setFill] = useState(0), [asking, setAsking] = useState(way !== 'home'), w = WAY[way]
  // 집에 갈 때는 같이 타기부터 권한다. 이미 방에 있거나 방 목록을 못 읽으면 바로 요청 칸을 보여 준다.
  // 한 번 연 요청 칸은 닫지 않는다. 적는 사이 방이 닫히거나 목록이 다시 읽혀도 적던 것이 지워지면 안 된다.
  if (!asking && (error || rides?.some((x) => x.joined))) setAsking(true)
  if (!asking) return rides ? <Together rooms={rides.filter((x) => x.way === 'home' && x.departAt > s.now && x.people < 4)} onAlone={() => { setAsking(true); scrollTo(0, 0) }} /> : <Loading />
  const place = <Field label={w.place} hint={`다른 곳에서 ${w.did} 택시는 안 돼요`}><PlaceSelect /></Field>
  const area = <Field label={w.area} hint="선배에게 보여요. 동까지만 적어 주세요."><input name="area" required minLength={2} maxLength={20} placeholder="예: 노원구 상계동" autoComplete="off" /></Field>
  return (
    <>
      <form onSubmit={onSubmit((f) => void run(() => api('POST', '/requests', { way, place: f.place, area: f.area, estimate: digits(f.estimate), attending: true }), '요청했어요').then((ok) => { if (ok) scrollTo(0, 0) }))}>
        {way === 'home' ? <>{place}{area}</> : <>{area}{place}</>}
        <Field label="예상 택시비" hint="택시 앱 예상 요금을 적어 주세요. 같이 탄다면 전체가 아니라 내 몫만 적어 주세요 (예: 24,000원 ÷ 4명 = 6,000원). 이 금액까지만 받을 수 있어요."><MoneyInput key={fill} name="estimate" value={fill} max={s.perPerson} /></Field>
        {!!part && fill !== part && <button type="button" className="ghost" onClick={() => setFill(part)}>같이 타기 내 몫 {won(part)} 넣기</button>}
        <Bring way={way} />
        <label className="check"><input type="checkbox" required /><span>{w.promise}</span></label>
        <p className="hint">안건 찬반과 상관없어요. 투표 내용은 묻지 않아요.</p>
        <button className="main wide" disabled={busy}>요청하기</button>
      </form>
    </>
  )
}

/** 집에 가는 택시비를 적기 전에 같은 방향끼리 타기를 먼저 권한다. 혼자 가도 똑같이 요청할 수 있다. */
function Together({ rooms, onAlone }: { rooms: Ride[]; onAlone: () => void }) {
  return (
    <section className="card together">
      <Icon name="people" />
      <h2>같은 방향이면 같이 타요</h2>
      <p>택시비를 나누면 선배 한 명이 더 많은 후배를 도울 수 있어요.</p>
      {rooms.length > 0 && (
        <>
          <p className="count">지금 들어갈 수 있는 방 {rooms.length}개</p>
          <ul>{rooms.slice(0, 3).map((r) => <li key={r.id}><strong>{r.area}</strong><span>{r.who !== 'any' && `${WHO[r.who]} · `}{clock(r.departAt)} · {r.people}/4명</span></li>)}</ul>
        </>
      )}
      <a className="button main wide" href="#/rides">{rooms.length ? '같이 탈 방 고르기' : '같이 탈 방 만들기'}</a>
      <button type="button" className="ghost wide" onClick={onAlone}>혼자 타고 요청하기</button>
    </section>
  )
}

/** 택시에서 내린 뒤 올릴 것. 요청하기 전과 선배를 기다리는 동안 보여 준다. 올리는 칸은 선배와 연결돼야 나온다. */
const Bring = ({ way, waiting }: { way: Way; waiting?: boolean }) => (
  <Notice title="택시에서 내리면 영수증을 꼭 올려 주세요">
    <p>{waiting ? '선배와 연결되면 여기에 올리는 칸이 나와요.' : '영수증을 올려야 선배가 택시비를 보낼 수 있어요.'}</p>
    <p>카카오&nbsp;T 이용기록 캡처가 가장 좋아요.</p>
    <p>{way === 'home' ? <><b>총회 참석 사진</b>도 필요해요. 총회장에서 찍어 두세요.</> : <>종이 영수증이면 <b>총회 참석 사진</b>도 필요해요.</>}</p>
  </Notice>
)

function Mine({ r }: { r: Req }) {
  const { state: s } = useApp(), { busy, run } = useRun(), now = stepOf(r), w = WAY[r.way], come = r.way === 'come'
  const afterProof = s.now > s.proofCloseAt
  const cancel = <AskButton label="요청 취소" kind="quiet" disabled={busy} title="요청을 취소할까요?" text={r.status === 'claimed' || r.status === 'receipt' ? '통장에 입금되지 않았는지 먼저 확인해 주세요. 취소하면 선배와의 연결도 끊겨요.' : undefined} yes="요청 취소" onYes={() => void run(() => api('POST', `/requests/${r.id}/cancel`), '요청을 취소했어요')} />
  return (
    <>
      <section className="live">
        <p className="from">{come ? r.area : r.place}에서</p>
        <div className="head"><h2>{come ? r.place : r.area}</h2><span className="won">{won(r.amount ?? r.estimate)}</span></div>
        <ol className="track" aria-label="진행 상황">
          {STEPS.map((name, i) => <li key={name} className={i < now ? 'past' : ''} aria-current={i === now ? 'step' : undefined}>{name}</li>)}
          <li className="car" style={{ left: `${10 + now * 20}%` }} aria-hidden="true"><svg viewBox="-4 -12 178 98"><g transform="translate(170) scale(-1 1)"><Taxi mirrored /></g></svg></li>
        </ol>
      </section>

      {!come && !r.hasPhoto && (r.status === 'open' || r.status === 'claimed') && <RideTile />}

      {r.status === 'open' && (
        <section className="card center">
          <img className="bugi" src="/hansung-logo.png" alt="" />
          <h2>{r.reopenedAt ? '다른 선배를 찾고 있어요' : '선배를 찾고 있어요'}</h2>
          <p>{r.hasPhoto ? '올린 영수증은 그대로 있어요' : come ? '연결이 안 될 수도 있어요' : '연결이 안 될 수도 있어요. 막차가 있다면 먼저 타세요.'}</p>
          {!r.hasPhoto && <Bring way={r.way} waiting />}
          {r.hasPhoto && !afterProof ? <p className="hint">영수증 마감 뒤에 취소할 수 있어요</p> : cancel}
        </section>
      )}
      {r.status === 'claimed' && (
        <>
          <section className="card">
            <h2>{r.returned ? '영수증을 다시 올려 주세요' : '선배와 연결됐어요'}</h2>
            {r.returned ? <Notice tone="warn" title="돌려보낸 이유">{r.returned}</Notice> : <p>{w.end}에 도착하면 영수증과 계좌를 올려 주세요</p>}
            <Sponsor r={r} />
            {!r.returned && <div className="row"><TaxiButton /><TellButton to={come ? '한성대' : r.area} /></div>}
            {!come && !r.returned && <Notice title="총회 참석 사진을 찍어 두세요">영수증과 함께 올려야 해요</Notice>}
            <p className="hint">{day(s.proofCloseAt)}까지 안 올리면 연결이 풀려요</p>
          </section>
          <Receipt r={r} />
          <div className="row">{(!r.hasPhoto || afterProof) && cancel}<ReportButton target="request" id={r.id} /></div>
        </>
      )}
      {r.status === 'receipt' && (
        <section className="card">
          <h2>송금을 기다리고 있어요</h2>
          <p>선배가 영수증을 보고 {won(r.amount!)}을 보내요</p>
          <p className="hint">받을 계좌 {r.bank} {r.account}</p>
          <Sponsor r={r} />
          <div className="row">
            {afterProof && cancel}
            <PhotoButton id={r.id} />
            {r.hasAttend && <PhotoButton id={r.id} what="attend" />}
            {r.canRematch && <AskButton label="다른 선배 찾기" disabled={busy} title="다른 선배를 찾을까요?" text="지금 선배와의 연결은 끊겨요. 이미 입금됐는지 먼저 확인해 주세요." yes="다른 선배 찾기" onYes={() => void run(() => api('POST', `/requests/${r.id}/rematch`), '다른 선배를 찾고 있어요')} />}
            <ReportButton target="request" id={r.id} />
          </div>
          {!r.canRematch && !afterProof && <p className="hint">3시간이 지나도 입금이 없으면 다른 선배를 찾을 수 있어요</p>}
        </section>
      )}
      {r.status === 'sent' && (
        <section className="card">
          <h2>입금을 확인해 주세요</h2>
          <Sponsor r={r} />
          <p>선배가 {won(r.amount!)}을 보냈다고 알렸어요. 입금을 확인하면 계좌 정보를 삭제하고 {r.hasAttend ? '영수증과 참석 사진을' : '영수증 사진을'} 바로 가린 뒤 삭제해요.</p>
          <p className="hint">선배가 보냈다고 알린 뒤 1시간 동안 ‘안 들어왔어요’나 신고가 없으면 자동으로 입금 확인 처리해요.</p>
          <form onSubmit={onSubmit((f) => void run(() => api('POST', `/requests/${r.id}/confirm`, { thanks: f.thanks }), '입금을 확인했고, 계좌와 사진 열람을 막았어요.'))}>
            <Field label="선배에게 한마디 (선택)" hint="이름이나 연락처는 적지 마세요 · 입금 확인 뒤에도 한 번 남길 수 있어요"><textarea name="thanks" maxLength={100} rows={2} placeholder="예: 늦은 시간 도와주셔서 감사합니다!" /></Field>
            <button className="main wide" disabled={busy}>입금 확인</button>
          </form>
          {r.missingAt && <Notice tone="warn" title={r.resentAt ? '선배가 송금을 다시 확인했어요' : '선배에게 다시 확인해 달라고 했어요'}>{
            r.canRematch ? '아직도 안 들어왔다면 다른 선배를 찾을 수 있어요'
              : r.missedBefore || s.now > s.proofCloseAt ? '운영자가 확인하고 있어요'
              : `${r.resentAt ? '통장을 한 번 더 봐 주세요. ' : ''}30분이 지나도 안 들어오면 다른 선배를 찾을 수 있어요`}</Notice>}
          {!r.bank && <p className="hint">보관 기간이 지나 계좌를 지웠어요</p>}
          <div className="row">
            {!r.missingAt && <AskButton label="안 들어왔어요" disabled={busy} title="통장에 안 들어왔나요?" text="선배에게 다시 확인해 달라고 하고, 운영자에게도 알려요" yes="안 들어왔어요" onYes={() => void run(() => api('POST', `/requests/${r.id}/missing`), '선배와 운영자에게 알렸어요')} />}
            {r.canRematch && <AskButton label="다른 선배 찾기" disabled={busy} title="다른 선배를 찾을까요?" text="지금 선배와의 연결은 끊겨요. 이미 입금됐는지 먼저 확인해 주세요." yes="다른 선배 찾기" onYes={() => void run(() => api('POST', `/requests/${r.id}/rematch`), '다른 선배를 찾고 있어요')} />}
            <ReportButton target="request" id={r.id} />
          </div>
        </section>
      )}
      {r.status === 'done' && (
        <section className="card center">
          <img className="bugi" src="/hansung-logo.png" alt="" />
          <h2>택시비를 받았어요</h2>
          <p>{sponsorDid(r)} {won(r.amount!)}을 보냈어요</p>
          {r.autoDone && <p className="hint">1시간 동안 신고가 없어 자동으로 입금 확인 처리됐어요.</p>}
          {r.thanks ? <blockquote>{r.thanks}</blockquote> : (
            <form onSubmit={onSubmit((f) => void run(() => api('POST', `/requests/${r.id}/thanks`, { thanks: f.thanks }), '선배에게 한마디를 전했어요'))}>
              <Field label="선배에게 한마디 남기기" hint="한 번만 남길 수 있어요 · 이름이나 연락처는 적지 마세요"><textarea name="thanks" required maxLength={100} rows={2} placeholder="예: 늦은 시간 도와주셔서 감사합니다!" /></Field>
              <button className="ghost wide" disabled={busy}>한마디 남기기</button>
            </form>
          )}
        </section>
      )}
    </>
  )
}

const Sponsor = ({ r }: { r: Req }) => (
  <>
    <div className="sponsor">
      <span className="face"><img src="/hansung-logo.png" alt="" /></span>
      <div><strong>{sponsorName(r)}</strong><p className="hint">{[r.sponsorUniv && `${r.sponsorUniv} (본인 입력)`, r.sponsorSchool && '학교 계정으로 로그인', r.sponsorYear ? '학번은 본인이 입력' : !r.sponsorSchool && '학교 밖에서 도와주는 분이에요'].filter(Boolean).join(' · ')}</p></div>
    </div>
    {r.sponsorAway && <Notice title="매칭된 선배님이 지금은 자러 가셨어요">확인과 송금이 조금 늦어질 수 있으니 걱정하지 말고 잠시 기다려 주세요. 영수증을 올린 뒤 3시간이 지나도 입금이 없으면 다른 선배 찾기도 가능해요.</Notice>}
  </>
)

type Shot = { blob: Blob; url: string } | null
function Pick({ label, hint, shot, onPick }: { label: string; hint: ReactNode; shot: Shot; onPick: (s: Shot) => void }) {
  const { say } = useApp()
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url) }, [shot])
  const pick = (file?: File) => { if (file) toJpeg(file).then((blob) => onPick({ blob, url: URL.createObjectURL(blob) }), (e: Error) => say(e.message, true)) }
  return (
    <div className="field">
      <span className="label">{label}</span>
      <label className="pick">
        <input type="file" accept="image/*" aria-label={label} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
        {shot ? <><img className="preview" src={shot.url} alt={`올릴 ${label} 미리보기`} />다른 사진 선택</> : '사진 선택'}
      </label>
      <span className="hint">{hint}</span>
    </div>
  )
}

/** 집으로 가는 길은 늘 참석 사진을 받는다. 학교로 오는 길은 내린 곳이 안 보이는 영수증(종이 영수증·이체 내역)일 때만 받는다. 서버의 needAttend와 같다. */
type ProofKind = Kind | 'transfer'
function Receipt({ r }: { r: Req }) {
  const { say } = useApp(), { busy, run } = useRun(), w = WAY[r.way]
  const [kind, setKind] = useState<ProofKind>(r.kind ?? 'app'), [photo, setPhoto] = useState<Shot>(null), [attend, setAttend] = useState<Shot>(null)
  const [pending, setPending] = useState<Record<string, FormDataEntryValue> | null>(null)
  const apiKind: Kind = kind === 'app' ? 'app' : 'other'
  const need = r.way === 'home' || apiKind === 'other', form = useRef<HTMLFormElement>(null), confirmBox = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (jump.way === r.way) form.current?.scrollIntoView() }, [r.way]) // 알림 창에서 ‘지금 올리기’로 왔다
  const send = async (f: Record<string, FormDataEntryValue>) => {
    if (photo) await uploadPhoto(r.id, 'photo', photo.blob)
    if (need && attend) await uploadPhoto(r.id, 'attend', attend.blob)
    await api('POST', `/requests/${r.id}/receipt`, { kind: apiKind, actual: digits(f.actual), bank: f.bank, account: f.account, holder: f.holder })
  }
  const submit = (f: Record<string, FormDataEntryValue>) => {
    if (!photo && !r.hasPhoto) say(kind === 'transfer' ? '이체 내역 사진을 골라 주세요' : '영수증 사진을 골라 주세요', true)
    else if (need && !attend && !r.hasAttend) say('총회 참석 사진을 골라 주세요', true)
    else { setPending(f); confirmBox.current?.showModal() }
  }
  const closeConfirm = () => { confirmBox.current?.close(); setPending(null) }
  const confirmSend = () => {
    if (!pending) return
    const f = pending
    closeConfirm()
    void run(() => send(f), '영수증을 올렸어요')
  }
  return (
    <>
      <form ref={form} id="receipt" className="card" onSubmit={onSubmit(submit)}>
        <h2>{r.returned ? '다시 올리기' : '영수증 올리기'}</h2>
        <Seg label="영수증 종류" value={kind} items={{ app: '택시 앱 기록', other: '종이 영수증', transfer: '친구에게 보낸 이체 내역' }} onPick={(k) => { setKind(k); if (k === 'app' && r.way === 'come') setAttend(null) }} />
        <Pick label={kind === 'transfer' ? '이체 내역 사진' : '영수증 사진'} shot={photo} onPick={setPhoto} hint={<>{r.hasPhoto && <>전에 올린 사진이 있어요. 바꿀 때만 골라 주세요.<br /></>}{kind === 'app'
          ? <>카카오 T 이용기록처럼 <strong>{w.did} 곳, 시각, 금액</strong>이 보여야 해요. 집 주소와 카드번호는 가려 주세요.</>
          : kind === 'transfer'
          ? <>결제한 친구에게 내 몫을 보낸 <strong>이체 내역(날짜·금액)</strong> 화면을 올려 주세요.</>
          : <><strong>날짜와 금액</strong>이 보여야 해요. 카드번호는 가려 주세요.</>}</>} />
        {need && <Pick label="총회 참석 사진" shot={attend} onPick={setAttend} hint={r.hasAttend ? '전에 올린 사진이 있어요. 바꿀 때만 골라 주세요.' : '총회장이나 입장 확인표를 얼굴 없이 찍어 주세요. 입금을 확인하면 지워져요.'} />}
        <Field label="실제로 낸 택시비" hint={`같이 탔다면 전체 요금이 아니라 내가 낸 몫만 적어 주세요 · ${won(r.estimate)}까지 받을 수 있어요`}><MoneyInput name="actual" value={r.amount} /></Field>
        <div className="pair">
          <Field label="은행"><select name="bank" required defaultValue={r.bank ?? ''}><option value="" disabled>선택</option>{BANKS.map((b) => <option key={b}>{b}</option>)}</select></Field>
          <Field label="예금주"><input name="holder" required minLength={2} maxLength={20} defaultValue={r.holder} autoComplete="off" /></Field>
        </div>
        <Field label="계좌번호" hint="맡은 선배에게만 보이고, 입금을 확인하면 지워져요"><input name="account" required inputMode="numeric" pattern="(?:[\s\-]*\d){8,16}[\s\-]*" defaultValue={r.account} autoComplete="off" onInput={(e) => e.currentTarget.setCustomValidity('')} onInvalid={(e) => { if (!e.currentTarget.validity.valueMissing) e.currentTarget.setCustomValidity('계좌번호는 숫자 8~16자리로 적어 주세요') }} /></Field>
        <button className="main wide" disabled={busy} onClick={guardTap}>{busy ? '올리는 중…' : '올리기'}</button>
      </form>
      <dialog ref={confirmBox} aria-label="계좌번호가 정확한가요?" onCancel={() => setPending(null)} onClick={(e) => { if (e.target === confirmBox.current) { guardTap(e); closeConfirm() } }}>
        <form onSubmit={(e) => { e.preventDefault(); confirmSend() }}>
          <h2>계좌번호가 정확한가요?</h2>
          <p>계좌번호에 오타가 있으면 선배님이 송금할 수 없어요. 마지막으로 한 번만 확인해 주세요.</p>
          {pending && (
            <div className="confirm-account">
              <span>{String(pending.bank)} · 예금주 {String(pending.holder)}</span>
              <strong>{String(pending.account)}</strong>
              <span>요청 금액 {won(Math.min(digits(pending.actual), r.estimate))}</span>
            </div>
          )}
          <div className="row end">
            <button type="button" className="ghost" onClick={(e) => { guardTap(e); closeConfirm() }}>다시 고치기</button>
            <button type="submit" className="main" disabled={busy} onClick={guardTap}>맞아요, 올리기</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

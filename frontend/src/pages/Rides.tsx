import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, clock, day, isBusy, share, won, type ApiError, type Line, type Ride, type Talks } from '../api'
import { AskButton, Empty, Field, Icon, Loading, MoneyInput, Notice, PlaceSelect, ReportButton, TaxiButton, TellButton, WaySwitch, digits, fromKst, onSubmit, toKst, useApp, useGet, useRun, type Whom } from '../ui'
import { WAY, type Way } from '../way'

export const WHO = { any: '누구나', women: '여학생끼리', men: '남학생끼리' }
/** 시각만 받아 가장 가까운 앞날로 바꾼다. 자정을 넘겨도 날짜를 고를 필요가 없다. */
const nextTime = (hm: string, now: string) => {
  const today = fromKst(`${toKst(now).slice(0, 10)}T${hm}`)
  return today > now ? today : new Date(Date.parse(today) + 86400e3).toISOString()
}

/** 첫 화면과 집에 가는 요청 화면에서 같이 타기로 보내는 큰 단추. 방을 만들 수 있는 동안만 보인다. */
export function RideTile() {
  const { me, state: s } = useApp()
  if (s.paused || s.now < s.openAt || s.now > s.closeAt) return null
  return <a className="tile wide" href="#/rides"><Icon name="people" /><strong>집에 갈 때 같이 타기</strong><span>같은 방향끼리 최대 4명 · 택시비를 나눠 내요</span>{me?.profile?.role === 'student' && <RideNow />}</a>
}
/** 지금 들어갈 수 있는 방. 목록은 재학생만 볼 수 있어서 따로 뗐다. 방이 없으면 아무것도 안 보인다. */
function RideNow() {
  const { state: s } = useApp(), all = useGet<Ride[]>('/rides').data
  const n = all?.filter((r) => r.way === 'home' && r.departAt > s.now && r.people < 4).length
  // 한 사람은 한 방에만 들어간다. 학교로 오는 방이나 막 떠난 방에 있어도 다른 방에는 못 들어간다.
  const mine = all?.find((r) => r.joined)
  if (mine) return <span className="tag">{(mine.talks ?? 0) > readTalks(mine.id) ? '참여 중인 방에 새 대화가 있어요' : '참여 중인 방이 있어요'}</span>
  return n ? <span className="tag">지금 들어갈 수 있는 방 {n}개</span> : null
}

export function Rides() {
  const { me, state: s } = useApp(), { data, error } = useGet<Ride[]>('/rides'), { busy, run } = useRun()
  const [making, setMaking] = useState(false), [q, setQ] = useState(''), [picked, setPicked] = useState<Way>(), [time, setTime] = useState('')
  const open = !s.paused && s.now >= s.openAt && s.now <= s.closeAt, mine = data?.find((r) => r.joined), way = picked ?? mine?.way ?? 'home', come = way === 'come', here = data?.filter((r) => r.joined || r.way === way)
  const words = q.trim().split(/\s+/), shown = here?.filter((r) => r.joined || words.every((w) => `${r.area} ${r.meet}`.includes(w)))
  const asked = me?.requests.find((r) => r.way === way) // 이미 요청한 길이면 적은 동네와 타는 곳을 미리 채운다
  return (
    <>
      <h1>같이 타기</h1>
      <p>같은 방향끼리 최대 4명까지 타요 · 택시비는 각자 내 몫만 따로 요청해요</p>
      <WaySwitch way={way} onPick={setPicked} />
      {!open && <Notice>{s.paused ? '잠시 멈췄어요' : s.now < s.openAt ? `${day(s.openAt)}부터 방을 만들 수 있어요` : '방 만들기는 마감됐어요'}</Notice>}
      {open && data && !mine && !making && <button className="main" onClick={() => setMaking(true)}>방 만들기</button>}
      {making && !mine && (
        <form className="card narrow" onSubmit={onSubmit((f) => void run(() => api('POST', '/rides', { way, area: f.area, meet: come ? f.meet : `${f.place} ${String(f.spot).trim()}`.trim(), departAt: nextTime(String(f.time), s.now), who: f.who, chat: String(f.chat).trim() || undefined, fare: digits(f.fare) }), '방을 만들었어요').then((ok) => { if (ok) setMaking(false) }))}>
          <h2>방 만들기</h2>
          <Field label={come ? '출발 방향' : '가는 방향'} hint="다른 학생에게 보여요. 동까지만 적어 주세요."><input key={way} name="area" defaultValue={asked?.area} required minLength={2} maxLength={20} placeholder="예: 노원·도봉 방면" autoComplete="off" /></Field>
          {come ? <Field label="만날 곳" hint="집 주소는 적지 마세요"><input name="meet" required minLength={2} maxLength={30} placeholder="예: 노원역 3번 출구" autoComplete="off" /></Field>
            : <Field label="만날 곳"><PlaceSelect value={asked?.place} /></Field>}
          <div className={come ? undefined : 'pair'}>
            {!come && <Field label="자세한 위치"><input name="spot" maxLength={14} placeholder="예: 2번 출구" autoComplete="off" /></Field>}
            <Field label="출발 시각" hint={time ? `예정: ${day(nextTime(time, s.now))}` : '지난 시각은 다음 날로 잡혀요'}><input name="time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          </div>
          <Field label="예상 요금" hint="택시 앱에 나온 전체 요금을 적어 주세요"><MoneyInput name="fare" /></Field>
          <Field label="같이 탈 사람"><select name="who" defaultValue="any">{Object.entries(WHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="오픈채팅 주소 (선택)" hint="없어도 돼요. 방을 만들면 그 안에서 바로 대화할 수 있어요."><input name="chat" type="url" maxLength={199} pattern="https://open\.kakao\.com/.+" title="https://open.kakao.com/ 으로 시작하는 주소" placeholder="https://open.kakao.com/o/…" autoComplete="off" /></Field>
          <div className="row end"><button type="button" className="ghost" onClick={() => setMaking(false)}>닫기</button><button className="main" disabled={busy}>만들기</button></div>
        </form>
      )}
      {here && here.length > 1 && !making && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="동네 검색" aria-label="동네 검색" enterKeyHint="search" />}
      {!here || !shown ? <Loading error={error} /> : here.length === 0 ? <Empty title="아직 방이 없어요">{open && !mine && '첫 방을 만들면 같은 방향 학생이 들어올 수 있어요'}</Empty> : shown.length === 0 ? <Empty title="검색 결과가 없어요" /> : (
        <ul className="cards">{[...shown].sort((a, b) => Number(b.joined) - Number(a.joined)).map((r) => {
          const left = r.departAt <= s.now
          return (
            <li key={r.id} className={`card ${r.joined ? 'mine' : ''}`}>
              <div className="head"><strong>{r.area}</strong><span className="won">{clock(r.departAt)}</span></div>
              <p>{r.joined && `${WAY[r.way].name} · `}{r.meet} · {WHO[r.who]}{r.joined && (r.host ? ' · 내가 만든 방' : ' · 참여 중')}</p>
              <p className="seats" aria-label={`네 자리 중 ${r.people}명`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < r.people ? 'on' : ''} />)}<span>{r.people}/4명</span></p>
              {!!r.fare && <Fare fare={r.fare} people={r.people} joined={r.joined} />}
              {r.joined && <Notice title="같이 탈 때 택시비 요청 방법">각자 <b>내가 낼 몫만</b> 요청해 주세요. 도착 후 결제한 분은 <b>택시 영수증</b>을, 같이 탄 분은 <b>친구에게 보낸 이체 내역</b>을 올리면 각자 계좌로 지원받아요.</Notice>}
              {r.joined && <Talk id={r.id} people={r.people} host={r.host} />}
              <div className="row">
                {r.chat && <a className="button ghost" href={r.chat} target="_blank" rel="noreferrer">오픈채팅 열기</a>}
                {r.joined && open && !me?.requests.some((x) => x.way === r.way) && <a className="button main" href="#/request">내 몫 요청하기</a>}
                {r.joined && <><TaxiButton /><TellButton to={r.way === 'come' ? '한성대' : r.area} /></>}
                {r.joined && (!r.host || r.people > 1) && <AskButton label="나가기" kind="quiet" disabled={busy} title="방에서 나갈까요?" text={r.host ? `남은 사람 중 한 명이 방장이 돼요.${r.chat ? ' 오픈채팅 방장도 먼저 넘겨 주세요.' : ''}` : undefined} yes="나가기" onYes={() => void run(() => api('POST', `/rides/${r.id}/leave`), '방에서 나왔어요')} />}
                {r.host && <AskButton label="방 닫기" kind="quiet" disabled={busy} title="방을 닫을까요?" text={r.people > 1 ? '들어온 사람도 모두 나가고 대화도 지워져요. 방 대화에 먼저 알려 주세요.' : undefined} yes="방 닫기" onYes={() => void run(() => api('POST', `/rides/${r.id}/close`), '방을 닫았어요')} />}
                {!r.joined && <button className="ghost" disabled={busy || !open || !!mine || left || r.people >= 4} onClick={() => void run(() => api('POST', `/rides/${r.id}/join`), '방에 들어왔어요')}>{left ? '출발함' : r.people >= 4 ? '마감' : '참여하기'}</button>}
                {!r.joined && <ReportButton target="ride" id={r.id} />}
              </div>
            </li>
          )
        })}</ul>
      )}
      <p className="hint">성별은 확인하지 않아요. 불편하면 타지 말고 신고해 주세요. 위험하면 112에 전화하세요.</p>
    </>
  )
}

/** 이 기기에서 어디까지 읽었는지. 새 대화가 있는지 첫 화면에 알려 줄 때만 쓴다. */
const readKey = (id: string) => `talk:${id}`
const readTalks = (id: string) => { try { return Number(localStorage.getItem(readKey(id))) || 0 } catch { return 0 } }
const markRead = (id: string, n: number) => { try { localStorage.setItem(readKey(id), String(n)) } catch { /* 저장이 막힌 브라우저에서는 표시만 안 맞는다 */ } }

/** 대화가 오가는 동안은 4초마다, 2분 넘게 조용하면 10초마다 읽는다. 여럿이 켜 두어도 서버가 밀리지 않게 한다. */
const TALK_MS = 4000, QUIET_MS = 10_000, QUIET_AFTER = 120_000
/** 방에 있는 사람끼리 나누는 대화. 화면이 보이는 동안만 새로 읽는다. */
function Talk({ id, people, host }: { id: string; people: number; host: boolean }) {
  const { say, reload } = useApp(), count = useRef(people), size = useRef(-1), changed = useRef(0), [lines, setLines] = useState<Line[]>(), [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const box = useRef<HTMLOListElement>(null), asked = useRef(0), shown = useRef(0), follow = useRef(true), sending = useRef(false)
  /** 늦게 온 옛 답이 방금 보낸 말을 지우지 않게, 나중에 물은 답만 받는다. */
  const ask = (job: () => Promise<Talks>) => {
    const n = ++asked.current
    return job().then(({ people: now, lines: l }) => {
      if (n < shown.current) return
      shown.current = n; const b = box.current
      follow.current = !b || b.scrollHeight - b.scrollTop - b.clientHeight < 48 || !!l.at(-1)?.mine
      if (l.length !== size.current) { size.current = l.length; changed.current = Date.now() }
      setLines(l); markRead(id, l.length)
      if (now !== count.current) { count.current = now; void reload() } // 누가 들어오거나 나갔다
    })
  }
  useEffect(() => {
    let turn = 0, timer = 0
    // 앞의 답이 온 뒤에 다음을 묻는다. 못 읽었으면 다음 차례에 읽으므로 따로 다시 보내지 않는다. 느린 인터넷에서 물음이 쌓이지 않고, 답이 아예 안 오면 10초 뒤에 다시 묻는다.
    const read = async () => {
      const mine = ++turn; clearTimeout(timer)
      if (!document.hidden && !sending.current && !isBusy()) await Promise.race([ask(() => api<Talks>('GET', `/rides/${id}/talk`, undefined, 0)), new Promise((ok) => setTimeout(ok, 10_000))]).catch((e: ApiError) => { if (e.code === 'RIDE_GONE') void reload() }) // 방이 닫혔으면 목록에서도 바로 사라진다
      if (mine === turn) timer = window.setTimeout(read, Date.now() - changed.current < QUIET_AFTER ? TALK_MS : QUIET_MS)
    }
    void read(); document.addEventListener('visibilitychange', read)
    return () => { turn = -1; clearTimeout(timer); document.removeEventListener('visibilitychange', read) }
  }, [id])
  useLayoutEffect(() => { if (box.current && follow.current) box.current.scrollTop = box.current.scrollHeight }, [lines?.length])
  const send = () => {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true); sending.current = true // 보내는 사이에 읽으면 방금 쓴 말이 빠진 목록이 올 수 있다
    setText('') // 답을 기다리는 동안 다음 말을 적을 수 있다. 못 보냈으면 새로 적은 말 앞에 되돌린다
    ask(() => api<Talks>('POST', `/rides/${id}/say`, { text: t })).catch((e: Error) => { setText((now) => (now ? `${t} ${now}` : t)); say(e.message, true) }).finally(() => { setBusy(false); sending.current = false })
  }
  // 신고할 수 있는 사람: 나를 뺀, 말한 사람과 방장
  const whom: Whom[] = (lines ?? []).filter((l, i, all) => !l.mine && all.findIndex((x) => x.who === l.who) === i).map(({ who, at }) => ({ who, at })) // 처음 쓴 말로 가리켜야 새 말이 와도 고른 것이 풀리지 않는다
  if (lines && !host && !whom.some((w) => w.who === '방장')) whom.unshift({ who: '방장' })
  return (
    <section className="talk" aria-label="방 대화">
      <div className="head"><h3>방 대화</h3>{whom.length > 0 && <ReportButton target="ride" id={id} whom={whom} />}</div>
      {lines?.length ? (
        <ol ref={box} aria-live="polite" tabIndex={0}>{lines.map((l, i) => (
          <li key={i} className={l.mine ? 'me' : undefined}>
            {!l.mine && lines[i - 1]?.who !== l.who && <strong>{l.who}</strong>}
            <p>{l.text}</p><time dateTime={l.at}>{clock(l.at)}</time>
          </li>
        ))}</ol>
      ) : <p className="hint">{lines ? '아직 대화가 없어요. 어디서 만날지 먼저 적어 보세요.' : '대화를 불러오고 있어요'}</p>}
      <form onSubmit={(e) => { e.preventDefault(); send() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault() }} maxLength={200} placeholder="예: 정문 앞이에요" aria-label="보낼 말" autoComplete="off" enterKeyHint="send" />
        <button className="main" disabled={busy || !text.trim()}>보내기</button>
      </form>
      <p className="hint">이 방에 들어온 사람만 봐요. 나중에 들어온 사람도 앞의 대화를 볼 수 있어요. 계좌나 집 주소는 적지 마세요.</p>
    </section>
  )
}

/** 전체 요금과 지금 인원으로 나눈 몫. 아직 안 들어왔으면 내가 들어갔을 때의 몫을 보여 준다. */
function Fare({ fare, people, joined }: { fare: number; people: number; joined: boolean }) {
  const n = joined ? people : Math.min(people + 1, 4)
  return <p className="fare"><span>예상 {won(fare)}</span><strong>{!joined && '들어가면 '}1인 {won(share(fare, n))}</strong></p>
}

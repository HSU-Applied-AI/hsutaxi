import { useState } from 'react'
import { api, clock, day, share, won, type Ride } from '../api'
import { AskButton, Empty, Field, Loading, MoneyInput, Notice, PlaceSelect, ReportButton, TaxiButton, TellButton, WaySwitch, digits, fromKst, onSubmit, toKst, useApp, useGet, useRun } from '../ui'
import { WAY, type Way } from '../way'

const WHO = { any: '누구나', women: '여학생끼리', men: '남학생끼리' }
/** 시각만 받아 가장 가까운 앞날로 바꾼다. 자정을 넘겨도 날짜를 고를 필요가 없다. */
const nextTime = (hm: string, now: string) => {
  const today = fromKst(`${toKst(now).slice(0, 10)}T${hm}`)
  return today > now ? today : new Date(Date.parse(today) + 86400e3).toISOString()
}

export function Rides() {
  const { state: s } = useApp(), { data, error } = useGet<Ride[]>('/rides'), { busy, run } = useRun()
  const [making, setMaking] = useState(false), [q, setQ] = useState(''), [picked, setPicked] = useState<Way>()
  const open = !s.paused && s.now >= s.openAt && s.now <= s.closeAt, mine = data?.find((r) => r.joined), way = picked ?? mine?.way ?? 'home', come = way === 'come', here = data?.filter((r) => r.joined || r.way === way)
  const words = q.trim().split(/\s+/), shown = here?.filter((r) => r.joined || words.every((w) => `${r.area} ${r.meet}`.includes(w)))
  return (
    <>
      <h1>같이 타기</h1>
      <p>방향이 같은 학생끼리 네 명까지 모여요. 한 번에 한 방에만 들어갈 수 있어요.</p>
      <WaySwitch way={way} onPick={setPicked} />
      {!open && <Notice>{s.paused ? '운영자가 잠시 멈춰 두었어요.' : s.now < s.openAt ? `${day(s.openAt)}부터 방을 만들 수 있어요.` : '새 방은 마감했어요.'}</Notice>}
      {open && data && !mine && !making && <button className="main" onClick={() => setMaking(true)}>방 만들기</button>}
      {making && !mine && (
        <form className="card narrow" onSubmit={onSubmit((f) => void run(() => api('POST', '/rides', { way, area: f.area, meet: come ? f.meet : `${f.place} ${String(f.spot).trim()}`.trim(), departAt: nextTime(String(f.time), s.now), who: f.who, chat: String(f.chat).trim(), fare: digits(f.fare) }), '방을 만들었어요.').then((ok) => { if (ok) setMaking(false) }))}>
          <h2>방 만들기</h2>
          <Field label={come ? '출발하는 쪽' : '가는 방향'}><input name="area" required minLength={2} maxLength={20} placeholder="예: 노원·도봉 방면" autoComplete="off" /></Field>
          {come ? <Field label="만날 곳" hint="역 출구나 정류장처럼 찾기 쉬운 곳을 적어 주세요. 집 주소는 적지 마세요."><input name="meet" required minLength={2} maxLength={30} placeholder="예: 노원역 3번 출구" autoComplete="off" /></Field>
            : <Field label="만날 곳" hint="한성대에서 한성대입구역, 창신역까지만 고를 수 있어요."><PlaceSelect /></Field>}
          <div className={come ? undefined : 'pair'}>
            {!come && <Field label="자세한 위치"><input name="spot" maxLength={14} placeholder="예: 2번 출구" autoComplete="off" /></Field>}
            <Field label="출발 시각"><input name="time" type="time" required /></Field>
          </div>
          <Field label="예상 요금" hint="택시 앱에서 찍어 본 전체 요금이에요. 한 사람 몫을 계산해 보여 줘요."><MoneyInput name="fare" /></Field>
          <Field label="누구와 탈까요?"><select name="who" defaultValue="any">{Object.entries(WHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="오픈채팅 주소" hint="카카오톡에서 오픈채팅방을 만들고 주소를 붙여 넣어 주세요. 방에 들어온 사람에게만 보여요."><input name="chat" type="url" required maxLength={199} pattern="https://open\.kakao\.com/.+" title="https://open.kakao.com/ 으로 시작하는 주소" placeholder="https://open.kakao.com/o/…" autoComplete="off" /></Field>
          <div className="row end"><button type="button" className="ghost" onClick={() => setMaking(false)}>닫기</button><button className="main" disabled={busy}>만들기</button></div>
        </form>
      )}
      {here && here.length > 1 && !making && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="동네나 방면으로 찾기" aria-label="동네나 방면으로 찾기" enterKeyHint="search" />}
      {!here || !shown ? <Loading error={error} /> : here.length === 0 ? <Empty title="아직 방이 없어요">먼저 만들면 방향이 같은 학생이 들어올 수 있어요.</Empty> : shown.length === 0 ? <Empty title="찾는 방이 없어요">다른 말로 찾거나 방을 직접 만들어 보세요.</Empty> : (
        <ul className="cards">{[...shown].sort((a, b) => Number(b.joined) - Number(a.joined)).map((r) => {
          const left = r.departAt <= s.now
          return (
            <li key={r.id} className={`card ${r.joined ? 'mine' : ''}`}>
              <div className="head"><strong>{r.area}</strong><span className="won">{clock(r.departAt)}</span></div>
              <p>{r.joined && `${WAY[r.way].name} · `}{r.meet} · {WHO[r.who]}{r.joined && (r.host ? ' · 내가 만든 방' : ' · 내가 들어간 방')}</p>
              <p className="seats" aria-label={`네 자리 중 ${r.people}명`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < r.people ? 'on' : ''} />)}<span>{r.people}/4명</span></p>
              {!!r.fare && <Fare fare={r.fare} people={r.people} joined={r.joined} />}
              <div className="row">
                {r.chat && <a className="button main" href={r.chat} target="_blank" rel="noreferrer">오픈채팅 열기</a>}
                {r.joined && <><TaxiButton /><TellButton to={r.way === 'come' ? '한성대' : r.area} /></>}
                {r.joined && (!r.host || r.people > 1) && <AskButton label="나가기" kind="quiet" disabled={busy} title="방에서 나갈까요?" text={r.host ? '남은 사람 중 한 명이 방장이 돼요. 오픈채팅 방장도 먼저 넘겨 주세요.' : undefined} yes="나가기" onYes={() => void run(() => api('POST', `/rides/${r.id}/leave`), '방에서 나왔어요.')} />}
                {r.host && <AskButton label="방 닫기" kind="quiet" disabled={busy} title="방을 닫을까요?" text={r.people > 1 ? '들어온 사람도 모두 나가게 돼요. 오픈채팅에 먼저 알려 주세요.' : undefined} yes="방 닫기" onYes={() => void run(() => api('POST', `/rides/${r.id}/close`), '방을 닫았어요.')} />}
                {!r.joined && <button className="ghost" disabled={busy || !open || !!mine || left || r.people >= 4} onClick={() => void run(() => api('POST', `/rides/${r.id}/join`), '방에 들어왔어요.')}>{left ? '출발했어요' : r.people >= 4 ? '다 찼어요' : '들어가기'}</button>}
                {!r.host && <ReportButton target="ride" id={r.id} />}
              </div>
            </li>
          )
        })}</ul>
      )}
      <p className="hint">성별은 확인하지 않아요. 불편한 일이 생기면 타지 말고 신고해 주세요. 위험하면 바로 112에 전화하세요.</p>
    </>
  )
}

/** 전체 요금과 지금 인원으로 나눈 몫. 아직 안 들어왔으면 내가 들어갔을 때의 몫을 보여 준다. */
function Fare({ fare, people, joined }: { fare: number; people: number; joined: boolean }) {
  const n = joined ? people : Math.min(people + 1, 4)
  return <p className="fare"><span>예상 {won(fare)}</span><strong>{joined ? `${n}명이면` : `들어가면 ${n}명,`} 한 사람 {won(share(fare, n))}</strong></p>
}

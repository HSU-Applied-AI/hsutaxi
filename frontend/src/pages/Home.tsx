import { Fragment, useEffect, useState } from 'react'
import { day, won, type Cheer } from '../api'
import { EVENT, NAME } from '../config'
import { Scene } from '../Scene'
import { sponsorName, todo } from '../notices'
import { Icon, InstagramRow, useApp } from '../ui'
import { RideTile } from './Rides'

function Num({ value, unit = '명' }: { value?: number; unit?: string }) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return <span className="unavail">조회 불가</span>
  return <>{value.toLocaleString('ko-KR')}<small>{unit}</small></>
}

export function Home() {
  const { state: s, me } = useApp(), role = me?.profile?.role, due = todo(me)
  const sentCount = s.sentCount ?? 0
  const activeLinked = Math.max(0, s.linked - sentCount)
  const reached100 = typeof s.members === 'number' && s.members >= 100
  const line = s.paused ? '잠시 멈췄어요. 연결된 건은 그대로 진행돼요.'
    : s.now < s.openAt ? `${day(s.openAt)}부터 택시비 요청과 후배 매칭이 시작돼요`
    : s.now > s.proofCloseAt ? '이번 후원은 끝났어요'
    : s.now > s.closeAt ? `요청은 마감됐어요. 영수증은 ${day(s.proofCloseAt)}까지 받아요.`
    : ''
  return (
    <>
      <section className="hero">
        <div className="hero-head">
          <h1>총회 택시비, 도와줄 선배를 찾아요</h1>
          <p className="when">{EVENT.when} · {EVENT.where}</p>
        </div>
        {!!s.cheers?.length && <HeroCheers all={s.cheers} />}
        <Scene />
      </section>

      {due && <ul className="rows due"><li><a href={'#' + due.to}><Icon name="bell" /><span><strong>{due.title}</strong><small>{due.text}</small></span></a></li></ul>}

      <div className={`tiles ${role ? 'one' : ''}`}>
        {role !== 'alumni' && <a className="tile blue" href="#/request"><Icon name="car" /><strong>{role ? '내 요청' : '택시비 요청'}</strong><span>편도 최대 {won(s.perPerson)}</span></a>}
        {role !== 'student' && <a className="tile" href="#/help"><Icon name="heart" /><strong>후배 돕기</strong><span>원할 때만</span></a>}
        {role !== 'alumni' && <RideTile />}
      </div>

      <section className="card now" aria-label="지금 상황">
        <div className="now-members">
          <div className="now-head-row">
            <strong className="now-subhead">가입자 현황</strong>
            {reached100 && <span className="milestone-badge">100명 돌파!</span>}
          </div>
          <dl className="sign now-sign">
            <div><dt>전체 가입</dt><dd><Num value={s.members} /></dd></div>
            <div className="accent"><dt>재학생(인증)</dt><dd><Num value={s.students} /></dd></div>
            <div><dt>선배</dt><dd><Num value={s.alumni} /></dd></div>
          </dl>
          <p className="now-note">재학생은 학교 계정 인증 기준 · 개인 계정 중복으로 오르지 않아요</p>
        </div>
        <dl className="sign">
          <div><dt>기다리는 후배</dt><dd><Num value={s.waiting} /></dd></div>
          <div className="accent"><dt>연결됨</dt><dd><Num value={activeLinked} unit="건" /></dd></div>
          <div><dt>송금 완료</dt><dd><Num value={s.sentCount} unit="건" /></dd></div>
        </dl>
        <div className="money-grid">
          <div className="money-box matched">
            <span className="money-label">매칭된 총 누적 금액 <small>(선배 연결 합계)</small></span>
            <div className="money-val">
              <span>{s.linked.toLocaleString('ko-KR')}건</span>
              <strong><Num value={s.matchedSum} unit="원" /></strong>
            </div>
          </div>
          <div className="money-box done">
            <span className="money-label">선배 송금 완료 <small>(송금 표시 누적)</small></span>
            <div className="money-val">
              <span>{sentCount.toLocaleString('ko-KR')}건</span>
              <strong><Num value={s.sentSum} unit="원" /></strong>
            </div>
          </div>
        </div>
        <p className="now-note">선배가 ‘송금 완료’를 누른 누적 기준 · 실제 은행 이체와 시차가 있을 수 있어요</p>
        {typeof s.offers === 'number' && s.offers > 0 && (
          <p className="offer-line">자동 연결 대기 선배 <strong>{s.offers.toLocaleString('ko-KR')}명</strong> · 조건이 맞는 요청이 올라오면 바로 이어져요</p>
        )}
        {line && <p className="hint">{line}</p>}
      </section>

      {!!s.cheers?.length && <Cheers all={s.cheers} />}

      {!role && (
        <section>
          <h2>이용 방법</h2>
          <ol className="card steps">
            <li>택시비를 요청해요</li>
            <li>선배와 연결돼요</li>
            <li>도착하면 영수증을 올려요</li>
            <li>선배가 계좌로 보내요</li>
          </ol>
        </section>
      )}

      <section>
        <h2>확인해 주세요</h2>
        <ul className="card plain">
          <li><strong>안건 찬반, 투표 여부와 상관없어요</strong></li>
          <li>출발지나 도착지가 한성대·한성대입구역·창신역 근처면 돼요</li>
          <li>오는 길, 가는 길 한 번씩 받을 수 있어요</li>
          <li>집에 가는 택시비는 총회 참석 사진이 필요해요</li>
          <li>연결이 안 될 수도 있어요. 받을 거라 믿고 먼저 타지 마세요.</li>
          <li>선배의 졸업 여부는 확인하지 않아요</li>
          <li>투표 내용, 비밀번호, 인증번호를 물으면 신고해 주세요</li>
        </ul>
      </section>
      <ul className="rows">
        <li><a href="#/faq"><span><strong>자주 묻는 질문</strong></span></a></li>
        <li><a href="#/inquiries"><span><strong>문의 게시판</strong><small>공개·비밀글로 궁금한 점을 남겨 주세요</small></span></a></li>
      </ul>
      <InstagramRow />
      <p className="hint fine">학교나 총학생회가 운영하지 않아요. {NAME}는 돈을 받거나 맡지 않아요.</p>
    </>
  )
}

/** 한마디를 문장마다 묶는다. 한 줄에 다 안 들어가면 문장이 끝난 곳에서 줄을 바꾼다. */
function Words({ text }: { text: string }) {
  const lines = text.trim().replace(/([.!?~…]+)\s+/g, '$1\n').split('\n')
  return <q className="words">{lines.map((l, i) => <Fragment key={i}>{i > 0 && ' '}<span>{l}</span></Fragment>)}</q>
}

const SLIDE_MS = 4000
function HeroCheers({ all }: { all: Cheer[] }) {
  const len = all.length
  const [pos, setPos] = useState({ idx: 0, prev: -1, seq: 0 })
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (len <= 1 || paused) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => {
      setPos((p) => {
        const curr = ((p.idx % len) + len) % len
        return { idx: (curr + 1) % len, prev: curr, seq: p.seq + 1 }
      })
    }, SLIDE_MS)
    return () => clearInterval(id)
  }, [len, paused])

  const curr = ((pos.idx % len) + len) % len
  const prev = pos.prev >= 0 && pos.prev < len && pos.prev !== curr ? pos.prev : -1
  const pick = (next: number) => {
    if (next === curr) return
    setPos((p) => ({ idx: next, prev: curr, seq: p.seq + 1 }))
  }
  const scrollToAll = () => document.getElementById('cheers')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div
      className="hero-cheers"
      role="region"
      aria-label="선배 한마디 슬라이드"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
    >
      <button type="button" className="hero-cheer-track" onClick={scrollToAll} aria-label="선배 한마디 전체 보기">
        {/* 모두 같은 자리에 겹쳐 두면 가장 긴 말에 칸 높이가 맞아, 말이 잘리지도 화면이 흔들리지도 않는다. */}
        {all.map((c, i) => (
          <span key={i} className={`hero-cheer-item${i === curr ? (pos.seq > 0 ? ' is-on is-in' : ' is-on') : i === prev ? ' is-out' : ''}`} aria-hidden={i !== curr}>
            <Words text={c.text} />
            <small>{sponsorName({ sponsorYear: c.year })}</small>
          </span>
        ))}
      </button>
      {len > 1 && len <= 6 && (
        <div className="hero-cheer-dots" aria-label="한마디 이동">
          {all.map((_, i) => (
            <button
              key={i}
              type="button"
              className={i === curr ? 'on' : undefined}
              aria-label={`${i + 1}번째 한마디 보기`}
              aria-current={i === curr ? 'true' : undefined}
              onClick={() => pick(i)}
            />
          ))}
        </div>
      )}
      {len > 6 && (
        <span className="hero-cheer-count" aria-hidden="true">{curr + 1} / {len}</span>
      )}
    </div>
  )
}

const FEW = 3
function Cheers({ all }: { all: Cheer[] }) {
  const [more, setMore] = useState(false)
  return (
    <section id="cheers">
      <h2>선배 한마디</h2>
      <ul className="rows cheers">{(more ? all : all.slice(0, FEW)).map((c, i) => <li key={i}><span><Words text={c.text} /><small>{sponsorName({ sponsorYear: c.year })}</small></span></li>)}</ul>
      {!more && all.length > FEW && <button type="button" className="ghost" onClick={() => setMore(true)}>더 보기</button>}
    </section>
  )
}

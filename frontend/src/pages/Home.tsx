import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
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

      <div className={`tiles ${role === 'alumni' ? 'one' : ''}`}>
        {role !== 'alumni' && <a className="tile blue" href="#/request"><Icon name="car" /><strong>{role ? '내 요청' : '택시비 요청'}</strong><span>편도 최대 {won(s.perPerson)}</span></a>}
        <a className="tile" href="#/help"><Icon name="heart" /><strong>후배 돕기</strong><span>{role === 'student' ? '선배 계정으로' : '원할 때만'}</span></a>
        {role !== 'alumni' && <RideTile />}
      </div>

      <section className="card now" aria-label="지금 상황">
        <div className="now-members">
          <div className="now-head-row">
            <strong className="now-subhead">가입자 현황</strong>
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

const SLIDE_MS = 2500
const DRAG_LOCK_PX = 8
const SWIPE_MIN_PX = 42
const SWIPE_VELOCITY = 0.45

type SlidePos = {
  idx: number
  prev: number
  seq: number
  mode: 'idle' | 'auto' | 'swipe'
  dir: 1 | -1
  releaseX: number
}
type DragState = {
  x: number
  dir: 1 | -1
  phase: 'drag' | 'snap'
}
type Gesture = {
  id: number
  startX: number
  startY: number
  startAt: number
  lastX: number
  locked: 'x' | 'y' | null
  width: number
}

function HeroCheers({ all }: { all: Cheer[] }) {
  const len = all.length
  const [pos, setPos] = useState<SlidePos>({ idx: 0, prev: -1, seq: 0, mode: 'idle', dir: 1, releaseX: 0 })
  const [paused, setPaused] = useState(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const suppressClickRef = useRef(false)
  const snapTimerRef = useRef<number | null>(null)

  const clearSnap = () => {
    if (snapTimerRef.current !== null) {
      clearTimeout(snapTimerRef.current)
      snapTimerRef.current = null
    }
  }

  useEffect(() => () => clearSnap(), [])

  const step = (dir: 1 | -1, mode: 'auto' | 'swipe', releaseX = 0) => {
    if (len <= 1) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    setPos((p) => {
      const curr = ((p.idx % len) + len) % len
      return {
        idx: (curr + dir + len) % len,
        prev: reduced ? -1 : curr,
        seq: p.seq + 1,
        mode: reduced ? 'idle' : mode,
        dir,
        releaseX: reduced ? 0 : releaseX,
      }
    })
  }

  useEffect(() => {
    if (pos.prev === -1) return
    const clearMs = pos.mode === 'auto' ? 280 : 300
    const id = window.setTimeout(() => {
      setPos((p) => (p.prev === -1 ? p : { ...p, prev: -1 }))
    }, clearMs)
    return () => clearTimeout(id)
  }, [pos.seq, pos.prev, pos.mode])

  useEffect(() => {
    if (len <= 1 || paused || drag !== null) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setTimeout(() => {
      step(1, 'auto', 0)
    }, SLIDE_MS)
    return () => clearTimeout(id)
  }, [len, paused, drag, pos.seq])

  const curr = ((pos.idx % len) + len) % len
  const prev = pos.prev >= 0 && pos.prev < len && pos.prev !== curr ? pos.prev : -1
  const neighbor = drag !== null && len > 1 ? (curr + drag.dir + len) % len : -1
  const scrollToAll = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    document.getElementById('cheers')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    suppressClickRef.current = false
    if (len <= 1 || (e.pointerType === 'mouse' && e.button !== 0)) return
    clearSnap()
    setDrag(null)
    gestureRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startAt: performance.now(),
      lastX: 0,
      locked: null,
      width: e.currentTarget.clientWidth || 300,
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gestureRef.current
    if (!g || g.id !== e.pointerId) return
    // 가장자리를 누른 채 칸 밖에서 손을 떼면 pointerup이 안 온다. 버튼이 떼져 있으면 밀기를 끝내야 말이 중간에 걸리지 않는다.
    if (e.pointerType === 'mouse' && e.buttons === 0) { finishGesture(e, true); return }
    const dx = e.clientX - g.startX
    const dy = e.clientY - g.startY
    if (g.locked === null) {
      if (Math.abs(dx) < DRAG_LOCK_PX && Math.abs(dy) < DRAG_LOCK_PX) return
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.locked = 'x'
        suppressClickRef.current = true
        setPos((p) => (p.prev === -1 && p.mode === 'idle' ? p : { ...p, prev: -1, mode: 'idle', releaseX: 0 }))
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 캡처 미지원 브라우저는 그대로 진행 */ }
      } else {
        g.locked = 'y'
        return
      }
    }
    if (g.locked !== 'x') return
    const limit = Math.max(120, g.width)
    const clamped = Math.max(-limit, Math.min(limit, dx))
    g.lastX = clamped
    setDrag({ x: clamped, dir: clamped < 0 ? 1 : -1, phase: 'drag' })
  }

  const finishGesture = (e: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const g = gestureRef.current
    if (!g || g.id !== e.pointerId) return
    gestureRef.current = null
    if (g.locked !== 'x') return
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    } catch { /* 이미 해제된 경우 무시 */ }

    const dx = g.lastX
    if (dx === 0) {
      setDrag(null)
      return
    }
    const dir: 1 | -1 = dx < 0 ? 1 : -1
    const elapsed = Math.max(1, performance.now() - g.startAt)
    const threshold = Math.max(SWIPE_MIN_PX, Math.min(76, g.width * 0.16))
    const shouldSwipe = !cancelled && (Math.abs(dx) >= threshold || (Math.abs(dx) >= 24 && Math.abs(dx) / elapsed >= SWIPE_VELOCITY))

    if (shouldSwipe) {
      setDrag(null)
      step(dir, 'swipe', dx)
    } else {
      setDrag({ x: 0, dir, phase: 'snap' })
      clearSnap()
      snapTimerRef.current = window.setTimeout(() => {
        snapTimerRef.current = null
        setDrag(null)
      }, 240)
    }
  }

  const move = (dir: 1 | -1) => {
    if (len <= 1) return
    clearSnap()
    setDrag(null)
    step(dir, 'swipe', 0)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (len <= 1) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      move(-1)
    }
  }

  return (
    <div
      className={`hero-cheers${len > 1 ? ' has-nav' : ''}`}
      role="region"
      aria-label="선배 한마디 슬라이드"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setPaused(true) }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPaused(false) }}
    >
      {len > 1 && (
        <button type="button" className="hero-cheer-nav" aria-label="이전 선배 한마디" onClick={() => move(-1)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
      )}
      <button
        type="button"
        className="hero-cheer-track"
        onClick={scrollToAll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finishGesture(e, false)}
        onPointerCancel={(e) => finishGesture(e, true)}
        onKeyDown={onKeyDown}
        aria-label={len > 1 ? '선배 한마디 전체 보기 (좌우로 밀어 넘기기)' : '선배 한마디 전체 보기'}
      >
        {/* 모두 같은 자리에 겹쳐 두면 가장 긴 말에 칸 높이가 맞아, 말이 잘리지도 화면이 흔들리지도 않는다. */}
        {all.map((c, i) => {
          const isCurr = i === curr
          const isPrev = drag === null && i === prev
          const isNeighbor = drag !== null && i === neighbor
          let cls = 'hero-cheer-item'
          let style: CSSProperties | undefined

          if (drag !== null) {
            const dragCls = drag.phase === 'snap' ? ' is-snap' : ' is-drag'
            if (isCurr) {
              cls += ` is-on${dragCls}`
              style = { transform: `translateX(${drag.x}px)` }
            } else if (isNeighbor) {
              cls += dragCls
              style = { transform: `translateX(calc(${drag.dir * 100}% + ${drag.x}px))` }
            }
          } else if (isCurr) {
            cls += ' is-on'
            if (pos.mode === 'auto' && pos.seq > 0) cls += ' is-in'
            else if (pos.mode === 'swipe') {
              cls += ' is-swipe-in'
              style = { '--cheer-in-from': `calc(${pos.dir * 100}% + ${pos.releaseX}px)` } as CSSProperties
            }
          } else if (isPrev) {
            if (pos.mode === 'auto') cls += ' is-out'
            else if (pos.mode === 'swipe') {
              cls += ' is-swipe-out'
              style = {
                '--cheer-out-from': `${pos.releaseX}px`,
                '--cheer-out-to': `${-pos.dir * 100}%`,
              } as CSSProperties
            }
          }

          return (
            <span key={i} className={cls} style={style} aria-hidden={!isCurr}>
              <Words text={c.text} />
              <small>{sponsorName({ sponsorYear: c.year })}</small>
            </span>
          )
        })}
      </button>
      {len > 1 && (
        <button type="button" className="hero-cheer-nav" aria-label="다음 선배 한마디" onClick={() => move(1)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      )}
    </div>
  )
}

const CHEERS_PER_PAGE = 5
function Cheers({ all }: { all: Cheer[] }) {
  const [page, setPage] = useState(0)
  const totalPages = Math.max(1, Math.ceil(all.length / CHEERS_PER_PAGE))
  const curr = Math.min(page, totalPages - 1)
  const start = curr * CHEERS_PER_PAGE
  const items = all.slice(start, start + CHEERS_PER_PAGE)
  return (
    <section id="cheers">
      <h2>선배 한마디</h2>
      <ul className="rows cheers">{items.map((c, i) => <li key={start + i}><span><Words text={c.text} /><small>{sponsorName({ sponsorYear: c.year })}</small></span></li>)}</ul>
      {totalPages > 1 && (
        <div className="cheers-pager" role="navigation" aria-label="선배 한마디 페이지 이동">
          <button type="button" className="ghost" disabled={curr === 0} onClick={() => setPage(curr - 1)}>이전</button>
          <span className="cheers-page" aria-live="polite">{curr + 1} / {totalPages}</span>
          <button type="button" className="ghost" disabled={curr >= totalPages - 1} onClick={() => setPage(curr + 1)}>다음</button>
        </div>
      )}
    </section>
  )
}

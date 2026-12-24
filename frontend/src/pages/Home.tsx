import { useState } from 'react'
import { day, won, type Cheer } from '../api'
import { EVENT, NAME } from '../config'
import { Scene } from '../Scene'
import { sponsorName, todo } from '../notices'
import { Icon, useApp } from '../ui'

export function Home() {
  const { state: s, me } = useApp(), role = me?.profile?.role, due = todo(me)
  const line = s.paused ? '잠시 멈췄어요. 연결된 건은 그대로 진행돼요.'
    : s.now < s.openAt ? `${day(s.openAt)}에 열려요`
    : s.now > s.proofCloseAt ? '이번 후원은 끝났어요'
    : s.now > s.closeAt ? `요청은 마감됐어요. 영수증은 ${day(s.proofCloseAt)}까지 받아요.`
    : ''
  return (
    <>
      <section className="hero">
        <div>
          <h1>총회 택시비,<br />도와줄 선배를 찾아요</h1>
          <p className="when">{EVENT.when} · {EVENT.where}</p>
        </div>
        <Scene />
      </section>

      {due && <ul className="rows due"><li><a href={'#' + due.to}><Icon name="bell" /><span><strong>{due.title}</strong><small>{due.text}</small></span></a></li></ul>}

      <div className={`tiles ${role ? 'one' : ''}`}>
        {role !== 'alumni' && <a className="tile blue" href="#/request"><Icon name="car" /><strong>{role ? '내 요청' : '택시비 요청'}</strong><span>편도 최대 {won(s.perPerson)}</span></a>}
        {role !== 'student' && <a className="tile" href="#/help"><Icon name="heart" /><strong>후배 돕기</strong><span>원할 때만</span></a>}
      </div>

      <section className="card now" aria-label="지금 상황">
        <dl className="sign">
          <div><dt>기다리는 후배</dt><dd>{s.waiting}<small>명</small></dd></div>
          <div className="accent"><dt>도와주실 선배</dt><dd>{s.offers ?? 0}<small>명</small></dd></div>
          <div><dt>도움받은 학생</dt><dd>{s.done}<small>명</small></dd></div>
        </dl>
        <div className="sum-bar">
          <span>지금까지 도와주신 금액</span>
          <strong>{s.doneSum.toLocaleString('ko-KR')}<small>원</small></strong>
        </div>
        {line && <p className="hint">{line}</p>}
      </section>

      {!!s.cheers?.length && <Cheers all={s.cheers} />}

      {role !== 'alumni' && (
        <ul className="rows">
          <li><a href="#/rides"><Icon name="people" /><span><strong>같이 타기</strong><small>같은 방향끼리 최대 4명</small></span></a></li>
        </ul>
      )}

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
          <li>한성대~한성대입구역·창신역 사이에서 타거나 내린 택시만 돼요</li>
          <li>오는 길, 가는 길 한 번씩 받을 수 있어요</li>
          <li>집에 가는 택시비는 총회 참석 사진이 필요해요</li>
          <li>연결이 안 될 수도 있어요. 받을 거라 믿고 먼저 타지 마세요.</li>
          <li>선배의 졸업 여부는 확인하지 않아요</li>
          <li>투표 내용, 비밀번호, 인증번호를 물으면 신고해 주세요</li>
        </ul>
      </section>
      <ul className="rows"><li><a href="#/faq"><span><strong>자주 묻는 질문</strong></span></a></li></ul>
      <p className="hint fine">학교나 총학생회가 운영하지 않아요. {NAME}는 돈을 받거나 맡지 않아요.</p>
    </>
  )
}

const FEW = 3
function Cheers({ all }: { all: Cheer[] }) {
  const [more, setMore] = useState(false)
  return (
    <section>
      <h2>선배 한마디</h2>
      <ul className="rows cheers">{(more ? all : all.slice(0, FEW)).map((c, i) => <li key={i}><span><q>{c.text}</q><small>{sponsorName({ sponsorYear: c.year })}</small></span></li>)}</ul>
      {!more && all.length > FEW && <button type="button" className="ghost" onClick={() => setMore(true)}>더 보기</button>}
    </section>
  )
}

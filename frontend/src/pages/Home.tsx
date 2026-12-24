import { day, won } from '../api'
import { EVENT, NAME } from '../config'
import { Scene } from '../Scene'
import { todo } from '../notices'
import { Icon, useApp } from '../ui'

export function Home() {
  const { state: s, me } = useApp(), role = me?.profile?.role, due = todo(me)
  const line = s.paused ? '운영자가 잠시 멈춰 두었어요. 이미 연결된 건은 그대로 진행돼요.'
    : s.now < s.openAt ? `${day(s.openAt)}에 열려요`
    : s.now <= s.closeAt ? `${day(s.closeAt)}까지 요청할 수 있어요`
    : s.now <= s.proofCloseAt ? `새 요청은 마감했어요. 영수증은 ${day(s.proofCloseAt)}까지 올릴 수 있어요.` : '이번 총회 후원은 끝났어요. 고맙습니다.'
  return (
    <>
      <section className="hero">
        <div>
          <p className="when">{EVENT.when} · {EVENT.where}</p>
          <h1>총회 오가는 택시비,<br />돕고 싶은 선배와 이어 드려요</h1>
        </div>
        <Scene />
      </section>

      {due && <ul className="rows due"><li><a href={'#' + due.to}><Icon name="bell" /><span><strong>{due.title}</strong><small>{due.text}</small></span></a></li></ul>}

      <div className={`tiles ${role ? 'one' : ''}`}>
        {role !== 'alumni' && <a className="tile blue" href="#/request"><Icon name="car" /><strong>{role ? '내 요청 보기' : '택시비 요청하기'}</strong><span>재학생 · 편도 최대 {won(s.perPerson)}</span></a>}
        {role !== 'student' && <a className="tile" href="#/help"><Icon name="heart" /><strong>후배 돕기</strong><span>선배 · 원할 때만 도와요</span></a>}
      </div>

      <section className="card now" aria-label="지금 상황">
        <dl className="sign">
          <div><dt>기다리는 후배</dt><dd>{s.waiting}<small>명</small></dd></div>
          <div><dt>선배와 연결</dt><dd>{s.linked}<small>명</small></dd></div>
          <div><dt>받은 택시비</dt><dd>{s.doneSum.toLocaleString('ko-KR')}<small>원</small></dd></div>
        </dl>
        <p className="hint">{line}</p>
        {!!s.offers && <p className="hint">미리 돕겠다고 한 선배가 {s.offers}명 있어요.</p>}
      </section>

      {role !== 'alumni' && (
        <ul className="rows">
          <li><a href="#/rides"><Icon name="people" /><span><strong>같은 방향이면 같이 타기</strong><small>네 명까지 한 택시로 가요</small></span></a></li>
        </ul>
      )}

      <section>
        <h2>이렇게 진행돼요</h2>
        <ol className="rows steps">
          <li><span><strong>오는 길이나 가는 길을 올려요</strong><small>한성대 근처에서 타거나 내리는 택시만 돼요</small></span></li>
          <li><span><strong>돕고 싶은 선배가 맡아요</strong><small>후배에게는 ‘18학번 선배 부기’처럼 보여요</small></span></li>
          <li><span><strong>도착해서 영수증을 올려요</strong><small>집으로 갈 때는 총회 참석 사진도 올려요</small></span></li>
          <li><span><strong>선배가 계좌로 바로 보내요</strong><small>입금을 확인하면 계좌 정보는 지워져요</small></span></li>
        </ol>
      </section>

      <section>
        <h2>꼭 알아 두세요</h2>
        <ul className="card plain">
          <li><strong>안건 찬반이나 투표 여부와 상관없어요.</strong> 투표 내용을 묻는 사람이 있으면 신고해 주세요.</li>
          <li>한성대에서 한성대입구역, 창신역까지 사이에서 타거나 내린 택시만 도와요. 오는 길과 가는 길 한 번씩 받을 수 있어요.</li>
          <li>선배와 연결되지 않을 수도 있어요. 연결되기 전에는 택시비를 받을 수 있다고 믿고 타지 마세요.</li>
          <li>졸업 여부는 선배 본인이 적은 내용이에요. {NAME}가 확인하지 않아요.</li>
          <li>비밀번호나 인증번호를 묻는 사람은 선배가 아니에요. 바로 신고해 주세요.</li>
        </ul>
      </section>
      <ul className="rows"><li><a href="#/faq"><span><strong>자주 묻는 질문</strong></span></a></li></ul>
      <p className="hint fine">학교나 총학생회가 운영하는 서비스가 아니에요. {NAME}는 돈을 받거나 맡아 두지 않아요.</p>
    </>
  )
}

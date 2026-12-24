import { day, won } from '../api'
import { EVENT, NAME } from '../config'
import { Scene } from '../Scene'
import { useApp } from '../ui'

export function Home() {
  const { state: s, me } = useApp(), role = me?.profile?.role
  const line = s.paused ? '운영자가 잠시 멈춰 두었어요. 이미 연결된 건은 그대로 진행돼요.'
    : s.now < s.openAt ? `${day(s.openAt)}에 열려요.`
    : s.now <= s.closeAt ? `요청은 ${day(s.closeAt)}까지 받아요.`
    : s.now <= s.proofCloseAt ? `새 요청은 마감했어요. 영수증은 ${day(s.proofCloseAt)}까지 올릴 수 있어요.` : '이번 총회 후원은 끝났어요. 고맙습니다.'
  return (
    <>
      <section className="hero">
        <div>
          <p className="when">{EVENT.title} · {EVENT.when} · {EVENT.where}</p>
          <h1>총회 끝나고<br />집에 갈 택시비,<br />선배가 보내 드려요</h1>
          <p className="lead">막차가 끊긴 재학생과 도와줄 선배를 한 명씩 잇습니다. 돈은 선배가 후배 계좌로 바로 보내요.</p>
        </div>
        <Scene />
      </section>
      <section className="now" aria-label="지금 상황">
        <dl className="sign">
          <div><dt>기다리는 후배</dt><dd>{s.waiting}<small>명</small></dd></div>
          <div><dt>선배와 연결</dt><dd>{s.linked}<small>명</small></dd></div>
          <div><dt>받은 택시비</dt><dd>{s.doneSum.toLocaleString('ko-KR')}<small>원</small></dd></div>
        </dl>
        <p className="line-now">{line}</p>
        <div className="go">
          {role !== 'alumni' && <a className="button main" href="#/request">{role ? '내 요청 보기' : '택시비 요청하기'}</a>}
          {role !== 'student' && <a className={`button ${role ? 'main' : 'line'}`} href="#/help">후배 한 명 맡기</a>}
        </div>
      </section>

      <section className="block">
        <h2>이렇게 진행돼요</h2>
        <ol className="steps">
          <li><strong>요청</strong>재학생이 가는 동네와 예상 택시비를 올려요. 한 사람 {won(s.perPerson)}까지예요.</li>
          <li><strong>연결</strong>선배가 후배 한 명을 골라 맡아요. 선배 이름은 후배에게 보이지 않아요.</li>
          <li><strong>귀가</strong>집에 도착하면 영수증 사진과 받을 계좌를 올려요.</li>
          <li><strong>송금</strong>선배가 직접 보내고, 후배가 입금을 확인하면 계좌 정보는 바로 지워져요.</li>
        </ol>
      </section>

      <section className="block">
        <h2>방향이 같으면 같이 타요</h2>
        <p>네 명까지 한 방에 모여 같은 택시를 탈 수 있어요. 오픈채팅 주소는 방에 들어온 사람에게만 보여요.</p>
        {role !== 'alumni' && <a className="button ghost wide" href="#/rides">택시 방 보기</a>}
      </section>

      <section className="block">
        <h2>먼저 알아 두세요</h2>
        <ul className="plain">
          <li>요청을 올려도 선배와 연결되지 않을 수 있어요. 연결되기 전에는 택시비를 받을 수 있다고 믿고 타지 마세요.</li>
          <li>재학생은 학교 구글 계정으로 확인해요. 졸업 여부는 선배 본인이 적은 내용이고, {NAME}이 확인하지 않아요.</li>
          <li>비밀번호나 인증번호를 묻는 사람은 선배가 아니에요. 바로 신고해 주세요.</li>
        </ul>
      </section>
    </>
  )
}

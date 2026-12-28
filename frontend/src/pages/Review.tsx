import { useEffect, useState } from 'react'
import { api, clock, day, won, type ApiError, type Review as Data } from '../api'
import { PLACE_DONGS } from '../config'
import { Empty, Loading, PhotoButton } from '../ui'
import { WAY } from '../way'
import { AGAINST, Progress } from './Admin'

/** 단톡방에 올라온 신고 확인 링크. 보기만 하고, 처리는 운영 화면에서 한다. */
export function Review({ id, code }: { id: string; code: string }) {
  const [d, setD] = useState<Data | null>(null), [error, setError] = useState<ApiError | null>(null)
  useEffect(() => {
    let on = true
    api<Data>('POST', `/reports/${id}/view`, { key: code }).then((x) => { if (on) setD(x) }, (e: ApiError) => { if (on) setError(e) })
    return () => { on = false }
  }, [id, code])
  if (error?.code === 'NOT_FOUND') return <Empty title="볼 수 없는 신고예요">처리가 끝났거나 링크가 잘렸어요</Empty>
  if (!d) return <Loading error={error?.message ?? ''} />
  const w = d.way && WAY[d.way], photo = (what: 'photo' | 'attend') => <PhotoButton id={id} what={what} load={() => api<{ url: string }>('POST', `/reports/${id}/photo`, { key: code, what })} />
  return (
    <>
      <h1>신고 확인</h1>
      <section className="card">
        <div className="head"><strong>{d.area ?? '지워진 글'}</strong><span className="hint">{day(d.createdAt)}</span></div>
        <p>{d.reason}</p>
        <p className="hint">신고 대상: {AGAINST[d.against]}</p>
        {d.target === 'request' && w && (
          <dl className="bank">
            <div><dt>길</dt><dd>{w.name}</dd></div>
            <div><dt>{w.place}</dt><dd>{d.place}</dd></div>
            <div><dt>요청 금액</dt><dd>{won(d.estimate ?? 0)}</dd></div>
            {d.amount !== undefined && <div><dt>받을 금액</dt><dd>{won(d.amount)}</dd></div>}
            {d.kind && <div><dt>영수증</dt><dd>{d.kind === 'app' ? '택시 앱 기록' : '종이 영수증·이체 내역'}</dd></div>}
            {d.receiptAt && <div><dt>올린 시각</dt><dd>{day(d.receiptAt)}</dd></div>}
          </dl>
        )}
        {d.returned && <p>선배가 돌려보낸 이유: {d.returned}</p>}
        {d.progress && <Progress p={d.progress} against={d.against} />}
        {!!d.talk?.length && <><h2>방 대화 (최근 {d.talk.length}개)</h2><ul className="talk-log">{d.talk.map((l, i) => <li key={i}><strong>{l.who}</strong> {l.text} <span className="hint">{clock(l.at)}</span></li>)}</ul></>}
        {d.hasPhoto || d.hasAttend ? <div className="row">{d.hasPhoto && photo('photo')}{d.hasAttend && photo('attend')}</div> : <p className="hint">볼 수 있는 사진이 없어요</p>}
      </section>
      {d.hasPhoto && w && (
        <section>
          <h2>확인할 것</h2>
          <ul className="checks">
            <li>총회 날 탄 택시이고, 올린 시각보다 먼저 내렸나요?</li>
            {d.kind === 'app' && <li>{w.did} 곳이 한성대 근처({PLACE_DONGS})이고, 반대쪽이 {d.area}인가요?</li>}
            <li>받을 금액이 영수증 금액보다 크지 않나요?</li>
            <li>금액이나 날짜만 글꼴, 굵기, 배경색이 다르지 않나요?</li>
          </ul>
        </section>
      )}
      <p className="hint">본 기록이 남아요. 사진을 저장하거나 다른 곳에 옮기지 말아 주세요.</p>
    </>
  )
}

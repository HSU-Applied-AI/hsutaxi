import { useEffect } from 'react'
import { api, day } from '../api'
import { NAME } from '../config'
import { markSeen, notes } from '../notices'
import { Empty, useApp, useRun } from '../ui'

export function Alerts() {
  const { me } = useApp(), { busy, run } = useRun(), list = notes(me), mail = me!.profile!.mail !== false
  useEffect(() => markSeen(me), [me])
  return (
    <>
      <h1>알림</h1>
      <ul className="rows">
        <li><label className="switch"><span><strong>메일로도 받기</strong><small>{me!.email}</small></span>
          <input type="checkbox" role="switch" checked={mail} disabled={busy} onChange={() => void run(() => api('POST', '/notify', { mail: !mail }), mail ? '메일 알림을 껐어요.' : '메일 알림을 켰어요.')} /></label></li>
      </ul>
      {list.length === 0 ? <Empty title="아직 알림이 없어요">이어지거나 영수증이 올라오면 여기에 나와요.</Empty> : (
        <ul className="rows">{list.map((n) => (
          <li key={n.at + n.title}><a href={'#' + n.to}><span><strong>{n.title}</strong><small>{n.text}</small><small className="time">{day(n.at)}</small></span></a></li>
        ))}</ul>
      )}
      <p className="hint fine">메일에는 상대나 계좌, 금액을 적지 않아요. 돈을 보내라고 하는 메일은 {NAME}가 보낸 것이 아니에요.</p>
    </>
  )
}

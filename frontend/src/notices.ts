import { won, type Me, type Req } from './api'
import { WAY } from './way'

export type Note = { at: string; title: string; text: string; to: string }

/** 맡은 선배는 ‘18학번 선배 부기’로만 부른다. */
export const sponsorName = (r: Req) => (r.sponsorYear ? `${r.sponsorYear}학번 선배 부기` : '선배 부기')

/** 요청이 바뀐 시각에서 알림을 만든다. 서버에 알림을 따로 쌓지 않는다. */
export function notes(me: Me): Note[] {
  if (!me?.profile) return []
  const student = me.profile.role === 'student', to = student ? '/request' : '/help'
  const which = (r: Req) => (student && me.requests.length > 1 ? `${WAY[r.way].name}: ` : '') // 두 길을 다 올렸을 때만 어느 길인지 붙인다
  const all = me.requests.flatMap((r): [string | undefined, string, string][] => student
    ? [
      [r.claimedAt, '선배와 이어졌어요', `${which(r)}${sponsorName(r)}가 택시비를 맡았어요.`],
      [r.returnedAt, '영수증을 다시 올려 주세요', which(r) + (r.returned ?? '선배가 영수증을 돌려보냈어요.')],
      [r.sentAt, '통장을 확인해 주세요', `${which(r)}선배가 ${won(r.amount ?? r.estimate)}을 보냈다고 했어요.`],
      [r.reopenedAt, '선배와의 연결이 풀렸어요', `${which(r)}요청은 그대로 두고 다른 선배를 찾고 있어요.`],
    ]
    : [
      [r.claimedAt, '후배와 이어졌어요', `${r.area} 후배가 ${WAY[r.way].end}에 도착하면 영수증을 올려요.`],
      [r.receiptAt, '보낼 차례예요', `${r.area} 후배가 영수증을 올렸어요. ${won(r.amount ?? r.estimate)}이에요.`],
      [r.doneAt, '후배가 입금을 확인했어요', r.thanks ?? '도와주셔서 고맙습니다.'],
    ])
  return all.flatMap(([at, title, text]) => (at ? [{ at, title, text, to }] : [])).sort((a, b) => b.at.localeCompare(a.at))
}

/** 지금 내가 눌러야 다음으로 넘어가는 일. 없으면 undefined */
export function todo(me: Me): Omit<Note, 'at'> | undefined {
  const student = me?.profile?.role === 'student'
  for (const r of me?.requests ?? []) {
    if (student && r.status === 'sent') return { title: '통장을 확인해 주세요', text: `선배가 ${won(r.amount!)}을 보냈다고 했어요`, to: '/request' }
    if (student && r.status === 'claimed') return { title: r.returned ? '영수증을 다시 올려 주세요' : `${WAY[r.way].end}에 도착하면 영수증을 올려 주세요`, text: r.returned ?? `${sponsorName(r)}가 기다리고 있어요`, to: '/request' }
    if (!student && r.status === 'receipt') return { title: '후배에게 보낼 차례예요', text: `${r.area} · ${won(r.amount!)}`, to: '/help' }
  }
}

/** 어디까지 봤는지는 이 휴대폰에만 적어 둔다. */
const key = (me: Me) => `seen:${me?.email}`
export const unread = (me: Me) => { try { return (notes(me)[0]?.at ?? '') > (localStorage.getItem(key(me)) ?? '') } catch { return false } }
export const markSeen = (me: Me) => { try { localStorage.setItem(key(me), notes(me)[0]?.at ?? '') } catch { /* 저장을 막아 둔 브라우저 */ } }

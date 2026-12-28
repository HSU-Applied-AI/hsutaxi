import { won, type Me, type Req, type State } from './api'
import { NUDGE_HOURS } from './config'
import { WAY, type Way } from './way'

export type Note = { at: string; title: string; text: string; to: string }

/** 맡은 선배는 ‘18학번 선배 부기’로만 부른다. 한성대를 다니지 않은 후원자는 학번이 없어 ‘익명의 선배님’이다. */
export const sponsorName = (r: Pick<Req, 'sponsorYear'>) => (r.sponsorYear ? `${r.sponsorYear}학번 선배 부기` : '익명의 선배님')
export const sponsorDid = (r: Req) => sponsorName(r) + (r.sponsorYear ? '가' : '이')
const sponsorWith = (r: Req) => sponsorName(r) + (r.sponsorYear ? '와' : '과')

/** 요청이 바뀐 시각에서 알림을 만든다. 서버에 알림을 따로 쌓지 않는다. */
export function notes(me: Me): Note[] {
  if (!me?.profile) return []
  const student = me.profile.role === 'student', to = student ? '/request' : '/help'
  const which = (r: Req) => (student && me.requests.length > 1 ? `${WAY[r.way].name}: ` : '') // 두 길을 다 올렸을 때만 어느 길인지 붙인다
  const all = me.requests.flatMap((r): [string | undefined, string, string][] => student
    ? [
      [r.claimedAt, '선배와 연결됐어요', `${which(r)}${sponsorDid(r)} 택시비를 맡았어요`],
      [r.returnedAt, '영수증을 다시 올려 주세요', which(r) + (r.returned ?? '선배가 영수증을 돌려보냈어요')],
      [r.sentAt, '입금을 확인해 주세요', `${which(r)}선배가 ${won(r.amount ?? r.estimate)}을 보냈다고 알렸어요`],
      [r.resentAt, '통장을 다시 확인해 주세요', `${which(r)}선배가 송금을 다시 확인했어요`],
      [r.reopenedAt, '선배와의 연결이 풀렸어요', `${which(r)}다른 선배를 찾고 있어요`],
    ]
    : [
      [r.claimedAt, '후배와 연결됐어요', `${r.area} · ${won(r.estimate)}`],
      [r.receiptAt, '후배가 영수증을 올렸어요', `${r.area} · ${won(r.amount ?? r.estimate)}`],
      [r.missingAt, '후배에게 돈이 안 들어왔대요', '계좌와 이체 내역을 다시 확인해 주세요'],
      [r.doneAt, '후배가 입금을 확인했어요', r.thanksAt ? '도와주셔서 고마워요' : (r.thanks ?? '도와주셔서 고마워요')],
      [r.thanksAt, '후배가 감사 한마디를 남겼어요', r.thanks ?? ''],
    ])
  const reqNotes = all.flatMap(([at, title, text]) => (at ? [{ at, title, text, to }] : []))
  const inqNotes = (me.answeredInquiries ?? []).map((q) => ({ at: q.answeredAt, title: '문의에 답변이 달렸어요', text: q.title, to: '/inquiries' }))
  const repNotes = (me.reportReplies ?? []).map((r) => ({ at: r.repliedAt, title: '신고에 답변이 왔어요', text: r.reply, to: '/alerts' }))
  return [...reqNotes, ...inqNotes, ...repNotes].sort((a, b) => b.at.localeCompare(a.at))
}

/** 지금 내가 눌러야 다음으로 넘어가는 일. 없으면 undefined */
export function todo(me: Me): Omit<Note, 'at'> | undefined {
  const student = me?.profile?.role === 'student'
  for (const r of me?.requests ?? []) {
    if (student && r.status === 'sent') return { title: '입금을 확인해 주세요', text: `선배가 ${won(r.amount!)}을 보냈다고 알렸어요`, to: '/request' }
    if (student && r.status === 'claimed') return { title: r.returned ? '영수증을 다시 올려 주세요' : `${WAY[r.way].end}에 도착하면 영수증을 올려 주세요`, text: r.returned ?? `${sponsorWith(r)} 연결됐어요`, to: '/request' }
    if (!student && r.status === 'sent' && r.missingAt && !r.resentAt) return { title: '후배에게 돈이 안 들어왔대요', text: '계좌와 이체 내역을 다시 확인해 주세요', to: '/help' }
    if (!student && r.status === 'receipt') return { title: '후배가 영수증을 올렸어요', text: `${r.area} · ${won(r.amount!)}`, to: '/help' }
  }
}

/** 선배와 연결되고(돌려받았으면 돌려받고) NUDGE_HOURS가 지나도록 영수증을 안 올린 내 요청. 서버의 알림 메일(sweepReceipts)과 조건이 같다. */
export const lateReceipt = (me: Me, s: State) => me?.profile?.role === 'student' && !me.profile.banned && s.now <= s.proofCloseAt
  ? me.requests.find((r) => r.status === 'claimed' && Date.parse(s.now) - Date.parse(r.returnedAt ?? r.claimedAt!) >= NUDGE_HOURS * 3600e3)
  : undefined
/** 알림 창에서 넘어올 때 먼저 열 길. 요청 화면이 읽고 비운다. */
export const jump: { way?: Way } = {}

/** 어디까지 봤는지는 이 휴대폰에만 적어 둔다. */
const key = (me: Me) => `seen:${me?.email}`
export const unread = (me: Me) => { try { return (notes(me)[0]?.at ?? '') > (localStorage.getItem(key(me)) ?? '') } catch { return false } }
export const markSeen = (me: Me) => { try { localStorage.setItem(key(me), notes(me)[0]?.at ?? '') } catch { /* 저장을 막아 둔 브라우저 */ } }

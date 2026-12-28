/** 시연 모드: 서버 없이 화면을 눌러 볼 수 있게 가상 인물과 데이터로 답한다. 새로고침하면 처음으로 돌아간다. */
import { PLACES } from './config'
import { ApiError, type Inquiry, type Me, type Report, type Ride, type Req, type Role, type State } from './api'

type Row = Req & { student: string; sponsor?: string }
type Room = Omit<Ride, 'people' | 'host' | 'joined'> & { hostId: string; members: string[] }
type Person = { role: Role; name: string; dept?: string; year?: string; banned: boolean; mail: boolean; away?: boolean }
type Offer = { who: string; max: number; left: number }
export type Persona = 'student' | 'alumni' | 'admin' | 'new' | 'guest'

const at = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()
let n = 0
const uid = () => `demo-${++n}`
let who: Persona = 'guest'
const settings = { openAt: at(-3), closeAt: at(12), proofCloseAt: at(60), paused: false, perPerson: 30000, totalCap: 9900000 }
const people: Record<string, Person> = { student: { role: 'student', name: '김낙산', dept: '컴퓨터공학부', banned: false, mail: true }, alumni: { role: 'alumni', name: '이성곽', year: '18', banned: false, mail: true } }
let offers: Offer[] = []
const photos = new Map<string, string>()
const row = (area: string, estimate: number, h: number, more: Partial<Row> = {}): Row => ({ id: uid(), student: uid(), way: n % 6 < 4 ? 'home' : 'come', place: PLACES[n % 4]!, area, estimate, status: 'open', hasPhoto: false, createdAt: at(h), canRematch: false, ...more })
let rows: Row[] = [
  row('노원구 상계동', 17000, -2.4), row('강서구 화곡동', 29000, -2.1), row('의정부시 호원동', 26000, -1.6), row('은평구 불광동', 16000, -1.1), row('중랑구 면목동', 13000, -0.4),
  row('고양시 화정동', 30000, -2.8, { status: 'done', amount: 28800, sponsor: 'x', sponsorYear: '09', doneAt: at(-1.2), cheer: '늦은 밤까지 고생했어요. 조심히 들어가요!' }), row('관악구 신림동', 22000, -2.7, { status: 'done', amount: 20900, sponsor: 'x', doneAt: at(-1.9), cheer: '후배님들 고마워요' }),
]
const chat = 'https://open.kakao.com/o/example'
const talks = new Map<string, { by: string; at: string; text: string }[]>()
const seeTalk = (r: Room) => { const l = talks.get(r.id) ?? [], guests = [...new Set(l.map((x) => x.by))].filter((x) => x !== r.hostId); return { people: r.members.length, lines: l.map((x) => ({ who: x.by === r.hostId ? '방장' : `참여자 ${guests.indexOf(x.by) + 1}`, mine: x.by === who, at: x.at, text: x.text })) } }
let rooms: Room[] = [
  { id: uid(), hostId: 'a', way: 'home', area: '노원·도봉 방면', meet: '한성대 정문 버스정류장', departAt: at(1.5), who: 'any', chat, fare: 24000, members: ['a', 'b', 'c'] },
  { id: uid(), hostId: 'd', way: 'home', area: '은평·고양 방면', meet: '한성대입구역 2번 출구', departAt: at(2), who: 'women', chat, fare: 31000, members: ['d'] },
  { id: uid(), hostId: 'e', way: 'home', area: '강서·양천 방면', meet: '창신역 4번 출구', departAt: at(2.5), who: 'any', chat, members: ['e', 'f'] },
  { id: uid(), hostId: 'g', way: 'come', area: '노원·도봉 방면', meet: '노원역 3번 출구', departAt: at(1), who: 'any', chat, fare: 23000, members: ['g', 'h'] },
]
let reports: (Report & { reporter?: string })[] = [{ id: uid(), target: 'request', targetId: rows[3]!.id, reason: '같은 사람이 다른 이름으로 또 올린 것 같아요.', createdAt: at(-0.5), area: '은평구 불광동', hasPhoto: false, against: 'student', canReply: false }]
let reportReplies: { id: string; to: string; reply: string; repliedAt: string }[] = []
type DemoInq = Omit<Inquiry, 'mine' | 'canDelete'> & { authorId: string; authorRole: Role; body: string }
let inquiries: DemoInq[] = [
  { id: uid(), authorId: 'other', authorRole: 'student', secret: false, title: '영수증은 언제까지 올려야 하나요?', body: '총회 끝나고 바로 못 올리면 어떻게 되나요?', authorLabel: '재학생', createdAt: at(-1.8), answered: true, answer: '영수증 마감 시각(12월 30일 23:59) 전까지 올리시면 돼요.', answeredAt: at(-1.4) },
  { id: uid(), authorId: 'alumni', authorRole: 'alumni', secret: true, title: '송금 표시 관련 비밀 문의', body: '예시 비밀글 내용이에요.', authorLabel: '18학번 선배', createdAt: at(-0.7), answered: false },
]
const viewInq = (x: DemoInq): Inquiry => {
  const mine = x.authorId === who, admin = who === 'admin', visible = !x.secret || mine || admin
  return visible
    ? { id: x.id, secret: x.secret, title: x.title, body: x.body, authorLabel: x.authorLabel, createdAt: x.createdAt, answered: x.answered, answer: x.answer, answeredAt: x.answeredAt, mine, canDelete: mine || admin }
    : { id: x.id, secret: true, title: '비밀글이에요', authorLabel: x.authorLabel, createdAt: x.createdAt, answered: x.answered, mine: false, canDelete: false }
}

export const persona = () => who
export const become = (p: Persona) => { who = p }
export const keepPhoto = (id: string, what: string, b: Blob) => { photos.set(`${id}/${what}`, URL.createObjectURL(b)) }

function need(ok: unknown, code: string): asserts ok { if (!ok) throw new ApiError(code) }
const cost = (r: Row) => r.amount ?? r.estimate
const link = (r: Row, sponsor: string) => Object.assign(r, { status: r.hasPhoto ? 'receipt' : 'claimed', sponsor, sponsorSchool: false, sponsorYear: people[sponsor]?.year, claimedAt: at(0), receiptAt: r.hasPhoto ? at(0) : undefined, reopenedAt: undefined })
const unlink = (r: Row) => Object.assign(r, { missedBefore: r.missedBefore || r.status === 'sent', status: 'open', canRematch: false, missingAt: undefined, resentAt: undefined, sentAt: undefined, sponsor: undefined, sponsorYear: undefined, claimedAt: undefined, returned: undefined, returnedAt: undefined, reopenedAt: at(0), cheer: undefined })
/** 미리 올려 둔 도움과 기다리는 요청을 오래된 것부터 잇는다. */
function pair() {
  for (const r of rows.filter((x) => x.status === 'open')) {
    const o = offers.find((x) => x.left > 0 && x.max >= cost(r))
    if (o) { link(r, o.who); o.left-- }
  }
  offers = offers.filter((o) => o.left > 0)
}
const taken = () => rows.filter((r) => r.status !== 'open')
const state = (): State => {
  const done = rows.filter((r) => r.status === 'done')
  const sentAll = rows.filter((r) => r.status === 'sent' || r.status === 'done')
  const matchedSum = taken().reduce((s, r) => s + cost(r), 0)
  return {
    now: at(0), ...settings,
    waiting: rows.length - taken().length,
    linked: taken().length,
    matchedSum,
    sentCount: sentAll.length,
    sentSum: sentAll.reduce((s, r) => s + cost(r), 0),
    done: done.length,
    doneSum: done.reduce((s, r) => s + cost(r), 0),
    members: 100, students: 60, alumni: 40,
    offers: offers.length,
    offerMaxSum: offers.reduce((s, o) => s + o.max * o.left, 0),
    cheers: cheers().map(({ text, year }) => ({ text, year })),
  }
}
const cheers = () => rows.filter((r) => r.status === 'done' && r.cheer).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!)).map((r) => ({ id: r.id, text: r.cheer!, year: r.sponsorYear }))

export async function demoApi(method: string, path: string, body?: unknown): Promise<unknown> {
  await new Promise((ok) => setTimeout(ok, 120))
  const b = (body ?? {}) as Record<string, any>, [, kind, id, act] = path.split('/')
  const r = rows.find((x) => x.id === id), room = rooms.find((x) => x.id === id), route = `${method} /${kind}${id ? '/:id' : ''}${act ? '/' + act : ''}`
  switch (route) {
    case 'GET /state': return state()
    case 'GET /me': {
      if (who === 'guest') return null
      const p = people[who]
      const myReqs = rows.filter((x) => x.student === who || x.sponsor === who).map((x) => ({
        ...x,
        ...(x.student === who && x.sponsor && ['claimed', 'receipt', 'sent'].includes(x.status) && people[x.sponsor]?.away ? { sponsorAway: true } : {}),
      }))
      return {
        email: `${who}@example.com`, school: who !== 'alumni', admin: who === 'admin', profile: p ?? null, requests: myReqs, offer: offers.find((x) => x.who === who) ?? null,
        answeredInquiries: inquiries.filter((x) => x.authorId === who && x.answered && x.answeredAt).map((x) => ({ id: x.id, title: x.title, answeredAt: x.answeredAt! })),
        reportReplies: reportReplies.filter((x) => x.to === who).map(({ id: rid, reply, repliedAt }) => ({ id: rid, reply, repliedAt })),
      } satisfies Me
    }
    case 'POST /auth/:id': case 'POST /auth/:id/': who = 'guest'; return null
    case 'POST /profile': people[who] = { role: b.role, name: b.name, dept: b.dept, year: b.role === 'alumni' ? b.studentNo : undefined, banned: false, mail: true }; return null
    case 'POST /notify': people[who]!.mail = b.mail; return null
    case 'POST /leave':
      need(!rows.some((x) => (x.student === who && ['claimed', 'receipt', 'sent'].includes(x.status)) || (x.sponsor === who && ['claimed', 'receipt'].includes(x.status))), 'STILL_LINKED')
      rows = rows.filter((x) => !(x.student === who && x.status === 'open')); offers = offers.filter((x) => x.who !== who); delete people[who]; who = 'guest'; return null
    case 'POST /offer':
      need(b.max >= 1000 && b.max <= settings.perPerson, 'OVER_LIMIT');
      offers = [...offers.filter((x) => x.who !== who), { who, max: b.max, left: b.count }]; pair(); return null
    case 'POST /offer/:id': offers = offers.filter((x) => x.who !== who); return null
    case 'GET /requests': return rows.filter((x) => x.status === 'open').map((x) => ({ id: x.id, way: x.way, place: x.place, area: x.area, amount: cost(x), arrived: x.hasPhoto, createdAt: x.createdAt }))
    case 'POST /requests':
      need(!settings.paused, 'PAUSED'); need(b.estimate >= 1000 && b.estimate <= settings.perPerson, 'OVER_LIMIT'); need(!rows.some((x) => x.student === who && x.way === b.way), 'ALREADY_REQUESTED')
      need(PLACES.includes(b.place), 'BAD_INPUT'); rows.push(row(b.area, b.estimate, 0, { student: who, way: b.way, place: b.place })); pair(); return null
    case 'POST /requests/:id/cancel': rows = rows.filter((x) => x !== r); return null
    case 'POST /requests/:id/claim':
      need(r?.status === 'open', 'ALREADY_TAKEN');
      link(r, who); return null
    case 'POST /requests/:id/release': case 'POST /requests/:id/rematch': need(r, 'CHANGED'); unlink(r); return null
    case 'POST /requests/:id/return': need(r?.status === 'receipt', 'CHANGED'); Object.assign(r, { status: 'claimed', returned: b.reason, returnedAt: at(0), receiptAt: undefined }); return null
    case 'POST /requests/:id/upload': return { url: '', fields: {} }
    case 'POST /requests/:id/receipt':
      need(r?.status === 'claimed', 'CHANGED'); need(/^\d{8,16}$/.test(String(b.account).replace(/[\s-]/g, '')), 'BAD_INPUT')
      const attend = r.way === 'home' || b.kind === 'other'
      need(photos.has(`${id}/photo`), 'NO_PHOTO'); need(!attend || photos.has(`${id}/attend`), 'NO_ATTEND')
      Object.assign(r, { status: 'receipt', kind: b.kind, hasAttend: attend, amount: Math.min(b.actual, r.estimate), hasPhoto: true, bank: b.bank, account: String(b.account).replace(/[\s-]/g, ''), holder: b.holder, receiptAt: at(0), returned: undefined, returnedAt: undefined }); return null
    case 'GET /requests/:id/photo': case 'GET /requests/:id/attend': return { url: photos.get(`${id}/${act}`) ?? '' }
    case 'POST /requests/:id/sent': need(r?.status === 'receipt', 'CHANGED'); Object.assign(r, { status: 'sent', sentAt: at(0) }); return null
    case 'POST /requests/:id/cheer': need(r?.sponsor === who && (r.status === 'sent' || r.status === 'done'), 'CHANGED'); r.cheer = String(b.cheer).trim() || undefined; return null
    case 'POST /requests/:id/missing': need(r?.status === 'sent', 'CHANGED'); Object.assign(r, { missingAt: at(0), canRematch: !r.missedBefore }); return null // 시연에서는 30분을 기다리지 않는다
    case 'POST /requests/:id/resent': need(r?.status === 'sent' && r.missingAt, 'CHANGED'); r.resentAt = at(0); return null
    case 'POST /requests/:id/confirm': need(r?.status === 'sent', 'CHANGED'); Object.assign(r, { status: 'done', doneAt: at(0), hasAttend: false, bank: undefined, account: undefined, holder: undefined, thanks: b.thanks || undefined }); return null
    case 'POST /requests/:id/thanks': need(r?.status === 'done' && !r.thanks && typeof b.thanks === 'string' && b.thanks.trim(), 'CHANGED'); Object.assign(r, { thanks: b.thanks.trim(), thanksAt: at(0) }); return null
    case 'POST /away': people[who]!.away = b.away; return null
    case 'GET /rides': return rooms.map(({ hostId, members, chat: c, ...x }) => ({ ...x, people: members.length, host: hostId === who, joined: members.includes(who), chat: members.includes(who) ? c : undefined, talks: members.includes(who) ? talks.get(x.id)?.length ?? 0 : undefined }))
    case 'GET /rides/:id/talk': need(room && room.members.includes(who), 'RIDE_GONE'); return seeTalk(room)
    case 'POST /rides/:id/say': need(room && room.members.includes(who), 'RIDE_GONE'); talks.set(room.id, [...talks.get(room.id) ?? [], { by: who, at: at(0), text: String(b.text).trim() }]); return seeTalk(room)
    case 'POST /rides':
      need(!b.chat || /^https:\/\/open\.kakao\.com\//.test(b.chat), 'BAD_CHAT'); need(!rooms.some((x) => x.members.includes(who)), 'ALREADY_RIDING'); need(b.departAt > at(0) && b.departAt < settings.closeAt, 'BAD_TIME')
      rooms.push({ id: uid(), hostId: who, way: b.way, area: b.area, meet: b.meet, departAt: b.departAt, who: b.who, chat: b.chat, fare: b.fare, members: [who] }); return null
    case 'POST /rides/:id/join': need(room, 'RIDE_GONE'); need(room.members.length < 4, 'RIDE_FULL'); need(!rooms.some((x) => x.members.includes(who)), 'ALREADY_RIDING'); room.members.push(who); return null
    case 'POST /rides/:id/leave':
      if (room) room.members = room.members.filter((m) => m !== who)
      if (room?.hostId === who) { if (room.members[0]) room.hostId = room.members[0]; else rooms = rooms.filter((x) => x !== room) }
      return null
    case 'POST /rides/:id/close': need(room?.hostId === who, 'NOT_FOUND'); rooms = rooms.filter((x) => x !== room); return null
    case 'POST /reports': reports.push({ id: uid(), target: b.target, targetId: b.id, reason: b.reason, createdAt: at(0), area: (rows.find((x) => x.id === b.id) ?? rooms.find((x) => x.id === b.id))?.area, hasPhoto: false, whom: b.who ?? (b.target === 'ride' ? '방장' : undefined), against: b.target === 'ride' ? (b.who && b.who !== '방장' ? 'guest' : 'host') : who === 'student' ? 'sponsor' : 'student', canReply: true, reporter: who }); return null
    case 'GET /inquiries': return inquiries.map(viewInq)
    case 'POST /inquiries': {
      need(people[who], 'PROFILE_REQUIRED')
      const p = people[who]!, made = uid()
      inquiries.unshift({ id: made, authorId: who, authorRole: p.role, secret: !!b.secret, title: String(b.title ?? '').trim(), body: String(b.body ?? '').trim(), authorLabel: p.role === 'student' ? '재학생' : p.year ? `${p.year}학번 선배` : '익명의 선배님', createdAt: at(0), answered: false })
      return { id: made }
    }
    case 'POST /inquiries/:id/delete': inquiries = inquiries.filter((x) => x.id !== id || (x.authorId !== who && who !== 'admin')); return null
    case 'GET /admin': {
      const stat = (st: string) => { const list = rows.filter((x) => x.status === st); return { count: list.length, sum: list.reduce((s, x) => s + cost(x), 0) } }
      return { ...state(), used: taken().reduce((s, x) => s + cost(x), 0), held: 0, rev: 0, reports: [...reports], cheers: cheers(), inquiriesWaiting: inquiries.filter((x) => !x.answered).length, stages: { open: stat('open'), claimed: stat('claimed'), receipt: stat('receipt'), sent: stat('sent'), done: stat('done'), cancelled: { count: 0, sum: 0 } } }
    }
    case 'GET /admin/inquiries': return { inquiries: inquiries.map(({ authorId: _a, ...x }) => x), waiting: inquiries.filter((x) => !x.answered).length, total: inquiries.length }
    case 'PUT /admin/:id': Object.assign(settings, b); return null
    case 'DELETE /admin/:id/' + act: if (id === 'inquiries') { inquiries = inquiries.filter((x) => x.id !== act); return null } break
    case 'POST /admin/:id/' + act: {
      if (id === 'inquiries') {
        const x = inquiries.find((y) => y.id === act); need(x, 'NOT_FOUND')
        const ans = String(b.answer ?? '').trim()
        Object.assign(x, ans ? { answered: true, answer: ans, answeredAt: at(0) } : { answered: false, answer: undefined, answeredAt: undefined })
        return ans ? { answered: true, answeredAt: x.answeredAt } : { answered: false }
      }
      if (id === 'cheers') { const x = rows.find((y) => y.id === act); if (x) Object.assign(x, { cheer: undefined, cheerOff: true }); return null }
      const rep = reports.find((x) => x.id === act); if (rep && b.action !== 'skip') { if (rep.against === 'sponsor') rows.filter((x) => x.id === rep.targetId).forEach(unlink); else rows = rows.filter((x) => x.id !== rep.targetId); if (rep.against !== 'guest') rooms = rooms.filter((x) => x.id !== rep.targetId) } if (rep?.reporter && typeof b.reply === 'string' && b.reply.trim()) reportReplies.push({ id: rep.id, to: rep.reporter, reply: b.reply.trim(), repliedAt: at(0) }); reports = reports.filter((x) => x !== rep); return null }
  }
  throw new ApiError('NOT_FOUND')
}

/** 시연 모드: 서버 없이 화면을 눌러 볼 수 있게 가상 인물과 데이터로 답한다. 새로고침하면 처음으로 돌아간다. */
import { ApiError, type Me, type Report, type Ride, type Req, type Role, type State } from './api'

type Row = Req & { student: string; sponsor?: string }
type Room = Omit<Ride, 'people' | 'host' | 'joined'> & { hostId: string; members: string[] }
type Person = { role: Role; name: string; dept: string; year?: string; banned: boolean }
export type Persona = 'student' | 'alumni' | 'admin' | 'new' | 'guest'

const at = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()
let n = 0
const uid = () => `demo-${++n}`
let who: Persona = 'guest'
const settings = { openAt: at(-3), closeAt: at(12), proofCloseAt: at(60), paused: false, perPerson: 30000, totalCap: 5000000 }
const people: Record<string, Person> = { student: { role: 'student', name: '김낙산', dept: '컴퓨터공학부', banned: false }, alumni: { role: 'alumni', name: '이성곽', dept: '경영학부', year: '18', banned: false } }
const photos = new Map<string, string>()
const row = (area: string, estimate: number, h: number, more: Partial<Row> = {}): Row => ({ id: uid(), student: uid(), area, estimate, status: 'open', hasPhoto: false, createdAt: at(h), canRematch: false, ...more })
let rows: Row[] = [
  row('노원구 상계동', 17000, -2.4), row('강서구 화곡동', 29000, -2.1), row('의정부시 호원동', 26000, -1.6), row('은평구 불광동', 16000, -1.1), row('중랑구 면목동', 13000, -0.4),
  row('고양시 화정동', 30000, -2.8, { status: 'done', amount: 28800, sponsor: 'x' }), row('관악구 신림동', 22000, -2.7, { status: 'done', amount: 20900, sponsor: 'x' }),
]
const chat = 'https://open.kakao.com/o/example'
let rooms: Room[] = [
  { id: uid(), hostId: 'a', area: '노원·도봉 방면', meet: '정문 버스정류장 앞', departAt: at(1.5), who: 'any', chat, members: ['a', 'b', 'c'] },
  { id: uid(), hostId: 'd', area: '은평·고양 방면', meet: '낙산관 앞', departAt: at(2), who: 'women', chat, members: ['d'] },
]
let reports: Report[] = [{ id: uid(), target: 'request', targetId: rows[3]!.id, reason: '같은 사람이 다른 이름으로 또 올린 것 같아요.', createdAt: at(-0.5), area: '은평구 불광동', hasPhoto: false, against: 'student' }]

export const persona = () => who
export const become = (p: Persona) => { who = p }
export const keepPhoto = (id: string, b: Blob) => { photos.set(id, URL.createObjectURL(b)) }

function need(ok: unknown, code: string): asserts ok { if (!ok) throw new ApiError(code) }
const cost = (r: Row) => r.amount ?? r.estimate
const taken = () => rows.filter((r) => r.status !== 'open')
const state = (): State => {
  const done = rows.filter((r) => r.status === 'done')
  return { now: at(0), ...settings, waiting: rows.length - taken().length, linked: taken().length, done: done.length, doneSum: done.reduce((s, r) => s + cost(r), 0) }
}

export async function demoApi(method: string, path: string, body?: unknown): Promise<unknown> {
  await new Promise((ok) => setTimeout(ok, 120))
  const b = (body ?? {}) as Record<string, any>, [, kind, id, act] = path.split('/')
  const r = rows.find((x) => x.id === id), room = rooms.find((x) => x.id === id), route = `${method} /${kind}${id ? '/:id' : ''}${act ? '/' + act : ''}`
  switch (route) {
    case 'GET /state': return state()
    case 'GET /me': {
      if (who === 'guest') return null
      const p = people[who]
      return { email: `${who}@example.com`, school: who !== 'alumni', admin: who === 'admin', profile: p ?? null, requests: rows.filter((x) => x.student === who || x.sponsor === who).map((x) => ({ ...x })) } satisfies Me
    }
    case 'POST /auth/:id': case 'POST /auth/:id/': who = 'guest'; return null
    case 'POST /profile': people[who] = { role: b.role, name: b.name, dept: b.dept, year: b.role === 'alumni' ? b.studentNo : undefined, banned: false }; return null
    case 'GET /requests': return rows.filter((x) => x.status === 'open').map((x) => ({ id: x.id, area: x.area, amount: cost(x), arrived: x.hasPhoto, createdAt: x.createdAt }))
    case 'POST /requests':
      need(!settings.paused, 'PAUSED'); need(b.estimate >= 1000 && b.estimate <= settings.perPerson, 'OVER_LIMIT'); need(!rows.some((x) => x.student === who), 'ALREADY_REQUESTED')
      rows.push(row(b.area, b.estimate, 0, { student: who })); return null
    case 'POST /requests/:id/cancel': rows = rows.filter((x) => x !== r); return null
    case 'POST /requests/:id/claim':
      need(r?.status === 'open', 'ALREADY_TAKEN'); need(rows.filter((x) => x.sponsor === who && (x.status === 'claimed' || x.status === 'receipt')).length < 3, 'TOO_MANY_CLAIMS')
      Object.assign(r, { status: r.hasPhoto ? 'receipt' : 'claimed', sponsor: who, sponsorSchool: false, sponsorYear: people[who]?.year, sponsorDept: people[who]?.dept }); return null
    case 'POST /requests/:id/release': case 'POST /requests/:id/rematch': need(r, 'CHANGED'); Object.assign(r, { status: 'open', sponsor: undefined, sponsorYear: undefined, sponsorDept: undefined }); return null
    case 'POST /requests/:id/upload': return { url: '', fields: {} }
    case 'POST /requests/:id/receipt':
      need(r?.status === 'claimed', 'CHANGED'); need(/^\d{8,16}$/.test(String(b.account).replace(/[\s-]/g, '')), 'BAD_INPUT')
      Object.assign(r, { status: 'receipt', amount: Math.min(b.actual, r.estimate), hasPhoto: true, bank: b.bank, account: String(b.account).replace(/[\s-]/g, ''), holder: b.holder }); return null
    case 'GET /requests/:id/photo': return { url: photos.get(id!) ?? '' }
    case 'POST /requests/:id/sent': need(r?.status === 'receipt', 'CHANGED'); r.status = 'sent'; return null
    case 'POST /requests/:id/confirm': need(r?.status === 'sent', 'CHANGED'); Object.assign(r, { status: 'done', bank: undefined, account: undefined, holder: undefined, thanks: b.thanks || undefined }); return null
    case 'GET /rides': return rooms.map(({ hostId, members, chat: c, ...x }) => ({ ...x, people: members.length, host: hostId === who, joined: members.includes(who), chat: members.includes(who) ? c : undefined }))
    case 'POST /rides':
      need(/^https:\/\/open\.kakao\.com\//.test(b.chat), 'BAD_CHAT'); need(!rooms.some((x) => x.members.includes(who)), 'ALREADY_RIDING'); need(b.departAt > at(0) && b.departAt < settings.closeAt, 'BAD_TIME')
      rooms.push({ id: uid(), hostId: who, area: b.area, meet: b.meet, departAt: b.departAt, who: b.who, chat: b.chat, members: [who] }); return null
    case 'POST /rides/:id/join': need(room, 'RIDE_GONE'); need(room.members.length < 4, 'RIDE_FULL'); need(!rooms.some((x) => x.members.includes(who)), 'ALREADY_RIDING'); room.members.push(who); return null
    case 'POST /rides/:id/leave': if (room?.hostId === who) rooms = rooms.filter((x) => x !== room); else if (room) room.members = room.members.filter((m) => m !== who); return null
    case 'POST /reports': reports.push({ id: uid(), target: b.target, targetId: b.id, reason: b.reason, createdAt: at(0), area: (rows.find((x) => x.id === b.id) ?? rooms.find((x) => x.id === b.id))?.area, hasPhoto: false, against: b.target === 'ride' ? 'host' : who === 'student' ? 'sponsor' : 'student' }); return null
    case 'GET /admin': return { ...state(), used: taken().reduce((s, x) => s + cost(x), 0), reports: [...reports] }
    case 'PUT /admin/:id': Object.assign(settings, b); return null
    case 'POST /admin/:id/' + act: { const rep = reports.find((x) => x.id === act); if (rep && b.action !== 'skip') { if (rep.against === 'sponsor') rows.filter((x) => x.id === rep.targetId).forEach((x) => Object.assign(x, { status: 'open', sponsor: undefined, sponsorYear: undefined, sponsorDept: undefined })); else rows = rows.filter((x) => x.id !== rep.targetId); rooms = rooms.filter((x) => x.id !== rep.targetId) } reports = reports.filter((x) => x !== rep); return null }
  }
  throw new ApiError('NOT_FOUND')
}

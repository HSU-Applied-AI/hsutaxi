import { timingSafeEqual } from 'node:crypto'
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import * as admin from './admin.ts'
import { audit, type Seen } from './audit.ts'
import { isAdmin, issue, readSession, verifyGoogle, type Session } from './auth.ts'
import { Fail, check } from './errors.ts'
import type { Body } from './input.ts'
import * as requests from './requests.ts'
import * as rides from './rides.ts'
import { publicState, saveSettings } from './settings.ts'
import { s3Storage, type Storage } from './storage.ts'
import { join, needUser, setMail } from './users.ts'
import { get, settle } from './db.ts'
import type { Report } from './reports.ts'
import { me } from './me.ts'
import { leave } from './leave.ts'
import * as offers from './offers.ts'

type Ctx = { s: Session | null; b: Body; id: string; st: Storage; cookies: string[]; from: string }
type Route = (c: Ctx) => Promise<unknown>

export const COOKIE = '__Host-session'
export const cookie = (token: string, maxAge = 4 * 86400) => `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
const student = (c: Ctx) => needUser(c.s, 'student'), alumni = (c: Ctx) => needUser(c.s, 'alumni')
const needAdmin = (c: Ctx) => check(isAdmin(c.s), 'NOT_FOUND')
const note = (c: Ctx, e: Seen, hourly = false) => audit(c.s!, c.from, e, hourly)
async function login(c: Ctx) {
  const s = await verifyGoogle(c.b.credential)
  if (isAdmin(s)) await audit(s, c.from, { what: 'login' })
  c.cookies.push(cookie(await issue(s)))
}
/** 아이폰은 구글이 폼을 이 주소로 바로 보낸다. 화면이 아니라 브라우저가 오므로 JSON 대신 다른 주소로 돌려보낸다. */
const CALLBACK = 'POST /api/auth/google/callback'
const BACK_TO = ['/request', '/rides', '/help', '/login', '/alerts', '/me']
/** 구글이 심은 쿠키와 폼 값이 같아야 한다. 다른 사이트가 남의 계정으로 로그인시키는 일을 막는다. */
function sameCsrf(e: APIGatewayProxyEventV2, sent: unknown) {
  const a = Buffer.from(e.cookies?.find((c) => c.startsWith('g_csrf_token='))?.slice(13) ?? ''), b = Buffer.from(typeof sent === 'string' ? sent : '')
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}
const SETTINGS = ['openAt', 'closeAt', 'proofCloseAt', 'paused', 'perPerson', 'totalCap']

async function photo(c: Ctx, what: requests.What) {
  const op = isAdmin(c.s)
  if (op) await note(c, { what, target: [c.id], about: [(await requests.load(c.id)).studentId] })
  return requests.photo(op ? null : await needUser(c.s), op, c.id, what, c.st)
}

const routes: Record<string, Route> = {
  'GET /api/state': () => publicState(),
  'POST /api/auth/google': login,
  [CALLBACK]: login,
  'POST /api/auth/logout': async (c) => { c.cookies.push(cookie('', 0)) },
  'GET /api/me': (c) => me(c.s),
  'POST /api/profile': (c) => join(c.s, c.b),

  'POST /api/leave': async (c) => { await leave(c.s, c.st); c.cookies.push(cookie('', 0)) },
  'POST /api/notify': async (c) => setMail(await needUser(c.s), c.b),

  'GET /api/requests': async (c) => { return requests.openList(await alumni(c)) },
  'POST /api/requests': async (c) => { const made = await requests.create(await student(c), c.b); await offers.matchRequest(made.id); return made },
  'POST /api/offer': async (c) => offers.save(await alumni(c), c.b),
  'POST /api/offer/cancel': async (c) => offers.cancel(await alumni(c)),
  'POST /api/requests/:id/cancel': async (c) => requests.cancel(await student(c), c.id, c.st),
  'POST /api/requests/:id/upload': async (c) => requests.uploadTicket(await student(c), c.id, c.b, c.st),
  'POST /api/requests/:id/receipt': async (c) => requests.submitReceipt(await student(c), c.id, c.b, c.st),
  'POST /api/requests/:id/rematch': async (c) => requests.rematch(await student(c), c.id),
  'POST /api/requests/:id/missing': async (c) => requests.notReceived(await student(c), c.id),
  'POST /api/requests/:id/confirm': async (c) => requests.confirm(await student(c), c.id, c.b, c.st),
  'POST /api/requests/:id/claim': async (c) => requests.claim(await alumni(c), c.id),
  'POST /api/requests/:id/release': async (c) => requests.release(await alumni(c), c.id),
  'POST /api/requests/:id/return': async (c) => requests.returnReceipt(await alumni(c), c.id, c.b),
  'POST /api/requests/:id/sent': async (c) => requests.markSent(await alumni(c), c.id),
  'POST /api/requests/:id/resent': async (c) => requests.resent(await alumni(c), c.id),
  'POST /api/requests/:id/cheer': async (c) => requests.setCheer(await alumni(c), c.id, c.b),
  'GET /api/requests/:id/photo': (c) => photo(c, 'photo'),
  'GET /api/requests/:id/attend': (c) => photo(c, 'attend'),

  'GET /api/rides': async (c) => rides.list(await student(c)),
  'POST /api/rides': async (c) => rides.create(await student(c), c.b),
  'POST /api/rides/:id/join': async (c) => rides.join(await student(c), c.id),
  'POST /api/rides/:id/leave': async (c) => rides.leave(await student(c), c.id),
  'POST /api/rides/:id/close': async (c) => rides.closeMine(await student(c), c.id),
  'POST /api/reports': async (c) => admin.report(await needUser(c.s), c.b),

  'GET /api/admin': async (c) => { needAdmin(c); return admin.overview((l) => note(c, { what: 'overview', target: l.map((r) => r.id), about: l.map((r) => r.againstId) }, true)) },
  'PUT /api/admin/settings': async (c) => { needAdmin(c); await note(c, { what: 'settings', detail: JSON.stringify(Object.fromEntries(SETTINGS.map((k) => [k, c.b[k]]))).slice(0, 400) }); return saveSettings(c.b) },
  'POST /api/admin/reports/:id': async (c) => { needAdmin(c); await note(c, { what: 'report', target: [c.id], about: [(await get<Report>(`REPORT#${c.id}`))?.againstId], detail: String(c.b.action).slice(0, 10) }); return admin.resolve(c.id, c.b) },
  'POST /api/admin/cheers/:id': async (c) => { needAdmin(c); const r = await requests.load(c.id); await note(c, { what: 'cheer', target: [c.id], about: [r.sponsorId] }); return requests.hideCheer(r) },
}

function match(method: string, path: string): { run: Route; id: string; name: string } {
  const p = path.split('/'), id = p[2] === 'admin' ? p[4] : p[3]
  const exact = routes[`${method} ${path}`]
  if (exact) return { run: exact, id: '', name: `${method} ${path}` }
  check(id && /^[0-9a-f-]{36}$/.test(id), 'NOT_FOUND')
  const name = `${method} ${path.replace(id, ':id')}`, run = routes[name]
  check(run, 'NOT_FOUND')
  return { run, id, name }
}

export async function respond(e: APIGatewayProxyEventV2, st: Storage): Promise<APIGatewayProxyStructuredResultV2> {
  const cookies: string[] = [], method = e.requestContext.http.method
  // CloudFront를 거치면 뒤에서 두 번째가 실제 접속 주소다. 앞쪽은 보내는 사람이 꾸밀 수 있어 끝부분만 남긴다.
  const from = (e.headers['x-forwarded-for'] ?? e.requestContext.http.sourceIp ?? '').slice(-100)
  const loginFail = { statusCode: 303, headers: { 'cache-control': 'no-store', location: '/?login=fail#/login' }, body: '' }
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': method === 'GET' && e.rawPath === '/api/state' ? 'public, max-age=10' : 'no-store' }
  let route = `${method} ?` // 없는 주소에는 무엇이 적혀 있을지 몰라 기록하지 않는다
  try {
    const { run, id, name } = match(method, e.rawPath); route = name
    let b: Body = {}
    if (method !== 'GET') {
      const form = route === CALLBACK
      check(e.headers['content-type']?.startsWith(form ? 'application/x-www-form-urlencoded' : 'application/json'), 'BAD_INPUT') // 다른 사이트의 폼 전송을 막는다
      const rawBody = e.isBase64Encoded ? Buffer.from(e.body ?? '', 'base64').toString() : (e.body ?? '')
      check(rawBody.length < 10_000, 'BAD_INPUT')
      if (form) { b = Object.fromEntries(new URLSearchParams(rawBody)); check(sameCsrf(e, b.g_csrf_token), 'BAD_INPUT') }
      else try { b = JSON.parse(rawBody || '{}') } catch { throw new Fail('BAD_INPUT') }
      check(b && typeof b === 'object' && !Array.isArray(b), 'BAD_INPUT')
    }
    const token = e.cookies?.find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
    const s = await readSession(token), out = await settle(() => run({ s, b, id, st, cookies, from }))
    // 화면이 저절로 읽는 GET은 쓰는 중으로 치지 않는다. 로그인이 끝나는 때는 늘리지 않는다.
    if (s && isAdmin(s) && method !== 'GET' && !cookies.length) cookies.push(cookie(await issue({ ...s, at: undefined }), Math.max(0, s.until! - Math.floor(Date.now() / 1000))))
    if (route === CALLBACK) return { statusCode: 303, headers: { ...headers, location: `/#${BACK_TO.includes(b.state as string) ? b.state : '/login'}` }, cookies, body: '' }
    return { statusCode: 200, headers, cookies, body: JSON.stringify(out ?? null) }
  } catch (err) {
    if (err instanceof Fail) {
      if (err.status !== 401) console.warn(JSON.stringify({ route, status: err.status, code: err.code })) // 가입이 안 된다는 말이 오면 여기서 이유를 찾는다
      if (route === CALLBACK) return loginFail
      return { statusCode: err.status, headers: { ...headers, 'cache-control': 'no-store' }, body: JSON.stringify({ error: err.code }) }
    }
    console.error(JSON.stringify({ route, error: (err as Error).name, at: (err as Error).stack?.split('\n')[1]?.trim() })) // 입력값은 남기지 않는다
    if (route === CALLBACK) return loginFail
    return { statusCode: 500, headers: { ...headers, 'cache-control': 'no-store' }, body: JSON.stringify({ error: 'SERVER' }) }
  }
}
export const handler = (e: APIGatewayProxyEventV2) => respond(e, s3Storage)

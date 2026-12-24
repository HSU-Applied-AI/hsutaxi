import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import * as admin from './admin.ts'
import { isAdmin, issue, readSession, verifyGoogle, type Session } from './auth.ts'
import { Fail, check } from './errors.ts'
import type { Body } from './input.ts'
import * as requests from './requests.ts'
import * as rides from './rides.ts'
import { publicState, saveSettings } from './settings.ts'
import { s3Storage, type Storage } from './storage.ts'
import { join, needUser, type User } from './users.ts'
import { get } from './db.ts'

type Ctx = { s: Session | null; b: Body; id: string; st: Storage; cookies: string[] }
type Route = (c: Ctx) => Promise<unknown>

export const COOKIE = '__Host-session'
export const cookie = (token: string, maxAge = 4 * 86400) => `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
const student = (c: Ctx) => needUser(c.s, 'student'), alumni = (c: Ctx) => needUser(c.s, 'alumni')
const needAdmin = (c: Ctx) => check(isAdmin(c.s), 'NOT_FOUND')

const routes: Record<string, Route> = {
  'GET /api/state': () => publicState(),
  'POST /api/auth/google': async (c) => { c.cookies.push(cookie(await issue(await verifyGoogle(c.b.credential)))) },
  'POST /api/auth/logout': async (c) => { c.cookies.push(cookie('', 0)) },
  'GET /api/me': async ({ s }) => {
    if (!s) return null
    const u = await get<User>(`USER#${s.id}`)
    return { email: s.email, school: s.school, admin: isAdmin(s), profile: u ? { role: u.role, name: u.name, dept: u.dept, year: u.role === 'alumni' ? u.studentNo : undefined, univ: u.univ, banned: u.banned } : null, requests: u ? await requests.mine(u) : [] }
  },
  'POST /api/profile': (c) => join(c.s, c.b),

  'GET /api/requests': async (c) => { return requests.openList(await alumni(c)) },
  'POST /api/requests': async (c) => requests.create(await student(c), c.b),
  'POST /api/requests/:id/cancel': async (c) => requests.cancel(await student(c), c.id),
  'POST /api/requests/:id/upload': async (c) => requests.uploadTicket(await student(c), c.id, c.st),
  'POST /api/requests/:id/receipt': async (c) => requests.submitReceipt(await student(c), c.id, c.b, c.st),
  'POST /api/requests/:id/rematch': async (c) => requests.rematch(await student(c), c.id),
  'POST /api/requests/:id/missing': async (c) => requests.notReceived(await student(c), c.id),
  'POST /api/requests/:id/confirm': async (c) => requests.confirm(await student(c), c.id, c.b),
  'POST /api/requests/:id/claim': async (c) => requests.claim(await alumni(c), c.id),
  'POST /api/requests/:id/release': async (c) => requests.release(await alumni(c), c.id),
  'POST /api/requests/:id/return': async (c) => requests.returnReceipt(await alumni(c), c.id, c.b),
  'POST /api/requests/:id/sent': async (c) => requests.markSent(await alumni(c), c.id),
  'POST /api/requests/:id/resent': async (c) => requests.resent(await alumni(c), c.id),
  'GET /api/requests/:id/photo': async (c) => requests.photo(isAdmin(c.s) ? null : await needUser(c.s), isAdmin(c.s), c.id, c.st),

  'GET /api/rides': async (c) => rides.list(await student(c)),
  'POST /api/rides': async (c) => rides.create(await student(c), c.b),
  'POST /api/rides/:id/join': async (c) => rides.join(await student(c), c.id),
  'POST /api/rides/:id/leave': async (c) => rides.leave(await student(c), c.id),
  'POST /api/rides/:id/close': async (c) => rides.closeMine(await student(c), c.id),
  'POST /api/reports': async (c) => admin.report(await needUser(c.s), c.b),

  'GET /api/admin': async (c) => { needAdmin(c); return admin.overview() },
  'PUT /api/admin/settings': async (c) => { needAdmin(c); return saveSettings(c.b) },
  'POST /api/admin/reports/:id': async (c) => { needAdmin(c); return admin.resolve(c.id, c.b) },
}

/** 누가 먼저 바꿔서 실패했으면 새로 읽고 다시 한다. 그래야 정확한 이유를 알려 주고, 두 번 누른 것은 성공으로 끝난다. */
async function settle<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await run() } catch (e) { if (!(e instanceof Fail && e.raced) || i >= 4) throw e }
  }
}

function match(method: string, path: string): { run: Route; id: string } {
  const p = path.split('/'), id = p[3] === 'reports' ? p[4] : p[3]
  const exact = routes[`${method} ${path}`]
  if (exact) return { run: exact, id: '' }
  check(id && /^[0-9a-f-]{36}$/.test(id), 'NOT_FOUND')
  const run = routes[`${method} ${path.replace(id, ':id')}`]
  check(run, 'NOT_FOUND')
  return { run, id }
}

export async function respond(e: APIGatewayProxyEventV2, st: Storage): Promise<APIGatewayProxyStructuredResultV2> {
  const cookies: string[] = [], method = e.requestContext.http.method
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': method === 'GET' && e.rawPath === '/api/state' ? 'public, max-age=10' : 'no-store' }
  try {
    const { run, id } = match(method, e.rawPath)
    let b: Body = {}
    if (method !== 'GET') {
      check(e.headers['content-type']?.startsWith('application/json'), 'BAD_INPUT') // 다른 사이트의 폼 전송을 막는다
      const rawBody = e.isBase64Encoded ? Buffer.from(e.body ?? '', 'base64').toString() : (e.body ?? '')
      check(rawBody.length < 10_000, 'BAD_INPUT')
      try { b = JSON.parse(rawBody || '{}') } catch { throw new Fail('BAD_INPUT') }
      check(b && typeof b === 'object' && !Array.isArray(b), 'BAD_INPUT')
    }
    const token = e.cookies?.find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
    const s = await readSession(token), out = await settle(() => run({ s, b, id, st, cookies }))
    return { statusCode: 200, headers, cookies, body: JSON.stringify(out ?? null) }
  } catch (err) {
    if (err instanceof Fail) return { statusCode: err.status, headers: { ...headers, 'cache-control': 'no-store' }, body: JSON.stringify({ error: err.code }) }
    console.error(JSON.stringify({ route: `${method} ${e.rawPath.replace(/[0-9a-f-]{36}/g, ':id')}`, error: (err as Error).name, at: (err as Error).stack?.split('\n')[1]?.trim() })) // 입력값은 남기지 않는다
    return { statusCode: 500, headers: { ...headers, 'cache-control': 'no-store' }, body: JSON.stringify({ error: 'SERVER' }) }
  }
}
export const handler = (e: APIGatewayProxyEventV2) => respond(e, s3Storage)

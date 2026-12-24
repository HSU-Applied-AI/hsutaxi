import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { as, joinAs, op, resetTable, upload, window } from './setup.ts'
const { db, get, list } = await import('../src/db.ts')
const { issue, readSession, goneId } = await import('../src/auth.ts')
const { respond, cookie } = await import('../src/handler.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
const sec = () => Math.floor(Date.now() / 1000), min = 60
const logs = async () => (await Promise.all((await list<any>('LOG')).map((l) => get<any>(l.pk)))) as any[]
const raw = async (token: string, route: string, body = {}) => { const [method, rawPath] = route.split(' '); return respond({ rawPath, cookies: [cookie(token).split(';')[0]!], headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4, 9.9.9.9' }, body: JSON.stringify(body), requestContext: { http: { method } } } as any, {} as any) }
const boss = { id: 'op', email: 'op@example.com', school: false }

test('운영자가 본 것과 한 일이 남고, 정보 주인은 되돌릴 수 없는 값으로 남는다', async () => {
  const s = await joinAs('student-one', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await upload(s, id); await s(`POST /api/requests/${id}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '12345678', holder: '홍길동' })
  await a('POST /api/reports', { target: 'request', id, reason: '이상해요' }); const [r] = (await op('GET /api/admin')).reports
  for (let i = 0; i < 3; i++) await op('GET /api/admin') // 저절로 새로 읽은 것
  await op(`GET /api/requests/${id}/photo`); await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }); await a(`GET /api/requests/${id}/photo`)
  const l = await logs(); assert.deepEqual(l.map((x) => x.what).sort(), ['overview', 'photo', 'report', 'settings'])
  for (const x of l.filter((x) => x.what !== 'settings')) assert.deepEqual([x.who, x.about], ['op@example.com', [goneId('student-one')]])
  assert.ok(!JSON.stringify(l).includes('student-one')); assert.ok(!JSON.stringify(l).includes('12345678')); for (const x of l) assert.ok(x.ttl > sec() + 2 * 365 * 86400)
})

test('기록하지 못하면 보여 주지도 바꾸지도 않는다', async () => {
  const real = db.send.bind(db) as (c: any) => Promise<any>; mock.method(console, 'error', () => {})
  mock.method(db, 'send', async (c: any) => { if (c.input.Item?.pk?.startsWith('LOG#')) throw new Error('x'); return real(c) })
  assert.equal(await op('GET /api/admin'), 'SERVER'); assert.equal(await op('PUT /api/admin/settings', { paused: true }), 'SERVER'); assert.equal((await as(null)('GET /api/state')).paused, false)
})

test('운영자는 30분 동안 버튼을 안 누르면 로그아웃되고, 누르면 이어지되 로그인 기한은 늘지 않는다', async () => {
  const until = sec() + 3600, old = await issue({ ...boss, at: sec() - 31 * min, until }), near = await issue({ ...boss, at: sec() - 29 * min, until })
  assert.equal((await raw(old, 'GET /api/admin')).statusCode, 404); assert.equal((await raw(old, 'GET /api/me')).body, 'null')
  const read = await raw(near, 'GET /api/admin'); assert.equal(read.statusCode, 200); assert.deepEqual(read.cookies, []) // 저절로 읽는 것은 치지 않는다
  const [c] = (await raw(near, 'PUT /api/admin/settings', { paused: false })).cookies!, s = (await readSession(c!.split(';')[0]!.split('=')[1]))!
  assert.ok(sec() - s.at! < 5); assert.equal(s.until, until); assert.ok(Number(/Max-Age=(\d+)/.exec(c!)![1]) <= 3600)
  assert.ok((await logs()).some((l) => l.from === '1.2.3.4, 9.9.9.9'))
  const out = (await raw(near, 'POST /api/auth/logout')).cookies!; assert.equal(out.length, 1); assert.match(out[0]!, /Max-Age=0/)
  const user = await issue({ id: 'u', email: 'u@example.com', school: false, at: sec() - 3 * 86400, until }); assert.ok(await readSession(user)) // 일반 이용자는 그대로 4일
})

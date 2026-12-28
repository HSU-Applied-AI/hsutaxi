import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { ADMIN_TOKEN, as, joinAs, op, resetTable, upload, window } from './setup.ts'
const { respond } = await import('../src/handler.ts')
const { TableName, db } = await import('../src/db.ts')

before(resetTable)
async function bot(token: string | null, body: unknown, route = 'POST /api/admin/pause') {
  const [method, rawPath] = route.split(' ')
  const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }
  const r = await respond({ rawPath, cookies: [], headers, body: JSON.stringify(body), requestContext: { http: { method } } } as any, {} as any)
  return { status: r.statusCode, body: JSON.parse(r.body!) }
}
const ask = (estimate = 20000) => ({ way: 'home', place: '창신역', area: '노원구', estimate, attending: true })

test('긴급 멈춤: 토큰으로 멈추면 새 요청만 막히고 연결된 건은 끝까지 간다', async () => {
  await op('PUT /api/admin/settings', window)
  const s1 = await joinAs('s1', 'student'), s2 = await joinAs('s2', 'student'), a1 = await joinAs('a1', 'alumni', false)
  const made = await s1('POST /api/requests', ask())
  assert.equal(typeof made.id, 'string', JSON.stringify(made))
  assert.equal(await a1(`POST /api/requests/${made.id}/claim`), null)
  const before = await op('GET /api/admin')

  assert.deepEqual(await bot(ADMIN_TOKEN, { paused: true, reason: '시험' }), { status: 200, body: { paused: true } })
  assert.equal((await as(null)('GET /api/state')).paused, true)
  assert.equal(await s2('POST /api/requests', ask()), 'PAUSED')
  // 연결된 학생은 멈춘 동안에도 영수증을 올리고 돈을 받을 수 있다
  await upload(s1, made.id)
  assert.equal(await s1(`POST /api/requests/${made.id}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }), null)
  assert.equal(await a1(`POST /api/requests/${made.id}/sent`), null)
  assert.equal(await s1(`POST /api/requests/${made.id}/confirm`), null)

  // 다른 설정은 그대로고, 그 전에 열어 둔 운영자 화면은 덮어쓰지 못한다
  const after = await op('GET /api/admin')
  for (const k of ['openAt', 'closeAt', 'proofCloseAt', 'perPerson', 'totalCap', 'linked']) assert.equal(after[k], before[k], k)
  assert.equal(await op('PUT /api/admin/settings', { ...window, rev: before.rev }), 'CHANGED')

  // 두 번 눌러도 한 번이고, 다시 열면 요청이 된다
  await bot(ADMIN_TOKEN, { paused: true })
  assert.equal((await op('GET /api/admin')).rev, after.rev)
  assert.deepEqual((await bot(ADMIN_TOKEN, { paused: false, reason: '풀기' })).body, { paused: false })
  assert.equal(typeof (await s2('POST /api/requests', ask())).id, 'string')
})

test('긴급 멈춤: 토큰이 없거나 틀리거나 일반 사용자면 안 되고, 토큰으로 다른 설정은 못 바꾼다', async () => {
  assert.equal((await bot(null, { paused: true })).status, 404)
  assert.equal((await bot('wrong-token-0123456789abcdef0123456', { paused: true })).status, 404)
  assert.equal(await (await joinAs('s3', 'student'))('POST /api/admin/pause', { paused: true }), 'NOT_FOUND')
  assert.equal((await bot(ADMIN_TOKEN, { paused: 'yes' })).body.error, 'BAD_INPUT')
  assert.equal((await bot(ADMIN_TOKEN, { paused: true, perPerson: 50000 }, 'PUT /api/admin/settings')).status, 404)
  const cap = (await op('GET /api/admin')).perPerson
  await bot(ADMIN_TOKEN, { paused: false, perPerson: 50000 })
  const now = await op('GET /api/admin')
  assert.equal(now.perPerson, cap); assert.equal(now.paused, false)
  const logs = (await db.send(new ScanCommand({ TableName }))).Items!.filter((x) => x.who === 'api-token' && x.what === 'settings')
  assert.ok(logs.some((x) => x.detail.includes('시험')))
})

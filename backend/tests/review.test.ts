import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { ADMIN_TOKEN, as, joinAs, op, resetTable, upload, window } from './setup.ts'
const { respond } = await import('../src/handler.ts')
const { TableName, db } = await import('../src/db.ts')

before(resetTable)
async function alerts(token: string | null) {
  const headers = token ? { authorization: `Bearer ${token}` } : {}
  const r = await respond({ rawPath: '/api/admin/reports', cookies: [], headers, requestContext: { http: { method: 'GET' } } } as any, {} as any)
  return { status: r.statusCode, body: JSON.parse(r.body!), raw: r.body! }
}

test('신고 확인 링크: 토큰은 알림만 받고, 사진은 열쇠와 로그인이 있어야 열린다', async () => {
  await op('PUT /api/admin/settings', window)
  const s1 = await joinAs('s1', 'student'), a1 = await joinAs('a1', 'alumni', false), team = as('team', { school: false })
  const { id } = await s1('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a1(`POST /api/requests/${id}/claim`); await upload(s1, id)
  await s1(`POST /api/requests/${id}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
  assert.deepEqual((await alerts(ADMIN_TOKEN)).body, { reports: [] })
  assert.equal(await a1('POST /api/reports', { target: 'request', id, reason: '홍길동 영수증 금액만 글꼴이 달라요' }), null)

  assert.equal((await alerts(null)).status, 404); assert.equal((await alerts('wrong-token-0123456789abcdef0123456')).status, 404)
  assert.equal(await s1('GET /api/admin/reports'), 'NOT_FOUND')
  const got = await alerts(ADMIN_TOKEN), r = got.body.reports[0]
  assert.equal(got.body.reports.length, 1)
  assert.deepEqual({ ...r, id: 0, key: 0, createdAt: 0 }, { id: 0, key: 0, target: 'request', against: 'student', createdAt: 0, way: 'home', amount: 18000, kind: 'other', status: 'receipt', missing: false, hasPhoto: true, hasAttend: true })
  for (const secret of ['홍길동', '글꼴', '123456789012', '국민은행', '노원구', id, 'signed:']) assert.ok(!got.raw.includes(secret), secret)

  // 로그인하지 않았거나 열쇠가 틀리면 안 열린다. 신고 번호만 알아서는 소용없다
  const view = `POST /api/reports/${r.id}/view`, pic = `POST /api/reports/${r.id}/photo`
  assert.equal(await as(null)(view, { key: r.key }), 'LOGIN_REQUIRED'); assert.equal(await as(null)(pic, { key: r.key, what: 'photo' }), 'LOGIN_REQUIRED')
  for (const key of [undefined, '', 'x', r.key.slice(1), r.key + '0', 1, null]) { assert.equal(await team(view, { key }), 'NOT_FOUND'); assert.equal(await team(pic, { key, what: 'photo' }), 'NOT_FOUND') }
  assert.equal(await team(`POST /api/reports/${id}/view`, { key: r.key }), 'NOT_FOUND')

  const seen = await team(view, { key: r.key })
  assert.equal(seen.reason, '홍길동 영수증 금액만 글꼴이 달라요'); assert.equal(seen.area, '노원구'); assert.equal(seen.amount, 18000); assert.equal(seen.hasPhoto, true)
  for (const k of ['bank', 'account', 'holder', 'againstId', 'reporterId', 'studentId', 'sponsorId', 'targetId']) assert.ok(!(k in seen), k)
  assert.match((await team(pic, { key: r.key, what: 'photo' })).url, /^signed:receipts\//); assert.match((await team(pic, { key: r.key, what: 'attend' })).url, /^signed:receipts\//)
  assert.equal(await team(pic, { key: r.key, what: 'pay' }), 'BAD_INPUT')
  assert.equal(await team(`POST /api/admin/reports/${r.id}`, { action: 'ban', key: r.key }), 'NOT_FOUND') // 보기만 된다

  const logs = (await db.send(new ScanCommand({ TableName }))).Items!.filter((x) => x.who === 'team@example.com')
  assert.deepEqual(logs.map((x) => `${x.what}/${x.detail}`).sort(), ['attend/review', 'photo/review', 'report/view'])

  // 돌려보낸 뒤에도 보이고, 처리가 끝나면 링크가 닫힌다
  assert.equal(await a1(`POST /api/requests/${id}/return`, { reason: '금액이 안 보여요' }), null)
  assert.equal((await team(view, { key: r.key })).returned, '금액이 안 보여요'); assert.match((await team(pic, { key: r.key, what: 'photo' })).url, /^signed:/)
  assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }), null)
  assert.equal(await team(view, { key: r.key }), 'NOT_FOUND'); assert.equal(await team(pic, { key: r.key, what: 'photo' }), 'NOT_FOUND')
  assert.deepEqual((await alerts(ADMIN_TOKEN)).body, { reports: [] })
})

test('신고 확인 링크: 안 들어왔어요와 같이 타기 신고도 알린다', async () => {
  const s2 = await joinAs('s2', 'student'), s3 = await joinAs('s3', 'student'), a2 = await joinAs('a2', 'alumni', false), team = as('team', { school: false })
  const { id } = await s2('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a2(`POST /api/requests/${id}/claim`); await upload(s2, id)
  await s2(`POST /api/requests/${id}/receipt`, { kind: 'app', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
  await a2(`POST /api/requests/${id}/sent`); await s2(`POST /api/requests/${id}/missing`)
  const ride = await s2('POST /api/rides', { way: 'home', area: '노원구', meet: '한성대 정문', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 })
  await s2(`POST /api/rides/${ride.id}/say`, { text: '이상한 말' })
  assert.equal(await s3('POST /api/reports', { target: 'ride', id: ride.id, reason: '이상한 방이에요' }), null)
  const { reports } = (await alerts(ADMIN_TOKEN)).body, money = reports.find((x: any) => x.target === 'request'), room = reports.find((x: any) => x.target === 'ride')
  assert.equal(money.missing, true); assert.equal(money.against, 'sponsor'); assert.equal(room.against, 'host'); assert.equal(room.hasPhoto, false)
  assert.ok((await team(`POST /api/reports/${money.id}/view`, { key: money.key })).progress.missingAt)
  const seen = await team(`POST /api/reports/${room.id}/view`, { key: room.key }); assert.equal(seen.reason, '이상한 방이에요')
  assert.deepEqual(seen.talk.map((x: any) => [Object.keys(x).sort().join(), x.who, x.text]), [['at,text,who', '방장', '이상한 말']]) // 누구인지는 방장·참여자 번호로만
  assert.equal(await team(`POST /api/reports/${room.id}/photo`, { key: room.key, what: 'photo' }), 'NOT_FOUND')
  // 입금을 확인하면 신고가 풀리고 링크도 닫힌다
  await s2(`POST /api/requests/${id}/confirm`)
  assert.equal(await team(`POST /api/reports/${money.id}/view`, { key: money.key }), 'NOT_FOUND')
})

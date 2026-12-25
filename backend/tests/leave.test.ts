import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { agreed, as, joinAs, op, poke, photos, resetTable, upload, window } from './setup.ts'
const { db, get, TableName } = await import('../src/db.ts')
const { ScanCommand, TransactWriteCommand } = await import('@aws-sdk/lib-dynamodb')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
type Me = Awaited<ReturnType<typeof joinAs>>
const ago = (min: number) => new Date(Date.now() - min * 60e3).toISOString()
const paper = (o = {}) => ({ kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동', ...o })
const first = async (me: Me) => (await me('GET /api/me')).requests[0]
const totals = async () => { const s = await op('GET /api/admin'); return [s.used, s.linked, s.done] }
const row = async (id: string) => (await get<any>(`REQ#${id}`))!
async function toReceipt(s: Me, a: Me) {
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await upload(s, id); assert.equal(await s(`POST /api/requests/${id}/receipt`, paper()), null)
  return id as string
}
const again = (id: string) => as(id)('POST /api/profile', { role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1', agreed })
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }
const trace = async (id: string) => JSON.stringify((await db.send(new ScanCommand({ TableName }))).Items, (_, v) => (v instanceof Set ? [...v] : v)).includes(id)

test('이어진 동안에는 탈퇴할 수 없다', async () => {
  const s = await joinAs('student-one', 'student'), a = await joinAs('alumni-one', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  for (const m of [s, a]) assert.equal(await m('POST /api/leave'), 'STILL_LINKED')
  await a(`${url}/sent`); assert.equal(await s('POST /api/leave'), 'STILL_LINKED'); assert.equal(await as(null)('POST /api/leave'), 'LOGIN_REQUIRED')
  assert.equal(await a('POST /api/leave'), null); assert.equal(await trace('alumni-one'), false) // 보낸 선배는 나갈 수 있다
  await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31)); assert.equal(await s(`${url}/rematch`), null); assert.equal((await first(s)).status, 'open'); assert.deepEqual(await totals(), [18000, 0, 0]); assert.equal((await op('GET /api/admin')).held, 18000)
  assert.equal(await get('USER#' + (await row(id)).studentId + 'x'), undefined); assert.equal(await trace('alumni-one'), false)
})

test('탈퇴하면 기다리던 요청, 들어간 방, 올린 도움이 사라지고 식별값이 남지 않는다', async () => {
  const s = await joinAs('student-one', 'student'), z = await joinAs('s2', 'student'), a = await joinAs('alumni-one', 'alumni')
  const c = await s('POST /api/requests', ask); await s(`POST /api/requests/${c.id}/cancel`); await s('POST /api/requests', ask); await a('POST /api/offer', { max: 1000, count: 1 })
  const ride = await s('POST /api/rides', { way: 'home', area: '노원구', meet: '한성대 정문', departAt: ago(-60), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 }); await z(`POST /api/rides/${ride.id}/join`)
  assert.deepEqual(await Promise.all([s('POST /api/leave'), s('POST /api/leave'), a('POST /api/leave')]), [null, null, null])
  for (const id of ['student-one', 'alumni-one']) assert.equal(await trace(id), false, id)
  const st = await as(null)('GET /api/state'); assert.deepEqual([st.waiting, st.offers], [0, 0]); assert.equal((await z('GET /api/rides'))[0].host, true); assert.equal((await s('GET /api/me')).profile, null)
  assert.equal(await again('student-one'), null); assert.ok((await s('POST /api/requests', ask)).id) // 받은 적 없으면 다시 쓸 수 있다
})

test('받은 학생은 탈퇴하고 다시 가입해도, 몇 번을 해도 또 요청할 수 없다', async () => {
  const s = await joinAs('student-one', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a); await a(`POST /api/requests/${id}/sent`); await s(`POST /api/requests/${id}/confirm`)
  const kept = () => [...photos.keys()].filter((k) => k.includes(id)).length
  assert.equal(kept(), 0); assert.equal(await s('POST /api/leave'), null); assert.equal(kept(), 0); assert.equal(await trace('student-one'), false)
  assert.equal((await first(a)).status, 'done'); assert.deepEqual(await totals(), [18000, 1, 1])
  for (let i = 0; i < 2; i++) { assert.equal(await again('student-one'), null); assert.equal(await s('POST /api/requests', ask), 'ALREADY_REQUESTED'); assert.equal(await s('POST /api/leave'), null) }
})

test('안 들어왔다고 해서 선배를 바꾼 학생도 탈퇴로 기록을 지우고 또 받을 수 없다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  await a(`${url}/sent`); await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31)); await s(`${url}/rematch`)
  assert.equal(await s('POST /api/leave'), null); assert.equal(await again('s1'), null); assert.equal(await s('POST /api/requests', ask), 'ALREADY_REQUESTED')
})

test('막힌 사람은 탈퇴해도 다시 가입할 수 없고, 신고당한 뒤 먼저 나가도 막을 수 있다', async () => {
  const a = await joinAs('a1', 'alumni')
  for (const [who, banFirst] of [['s1', true], ['s2', false]] as const) {
    const s = await joinAs(who, 'student'), { id } = await s('POST /api/requests', ask); await a('POST /api/reports', { target: 'request', id, reason: '이상해요' })
    const [r] = (await op('GET /api/admin')).reports, ban = () => op(`POST /api/admin/reports/${r.id}`, { action: 'ban' })
    if (banFirst) { assert.equal(await ban(), null); assert.equal(await s('POST /api/leave'), null) } else { assert.equal(await s('POST /api/leave'), null); assert.equal(await ban(), null) }
    assert.equal(await again(who), 'BANNED')
  }
})

test('탈퇴와 맡기·잇기가 동시에 일어나도 주인 없는 연결이 남지 않는다', async () => {
  for (let n = 0; n < 10; n++) {
    await resetTable(); await op('PUT /api/admin/settings', window)
    const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'); await a('POST /api/offer', { max: 30000, count: 1 })
    const [made, left] = await Promise.all([s('POST /api/requests', ask), a('POST /api/leave')]), u = await get<any>('USER#a1'), r = await row(made.id)
    assert.equal(r.status, left === null ? 'open' : 'claimed', String(left)); assert.equal(!!u, left !== null); assert.deepEqual(await totals(), left === null ? [0, 0, 0] : [20000, 1, 0])
    const b = await joinAs('a2', 'alumni'); if (left !== null) continue
    const [claimed, gone] = await Promise.all([b(`POST /api/requests/${made.id}/claim`), s('POST /api/leave')])
    assert.equal([claimed, gone].filter((g) => g === null).length, 1, `${claimed} ${gone}`); assert.equal((await op('GET /api/admin')).linked, claimed === null ? 1 : 0)
  }
})

test('확인을 마치고 지우기 직전에 새로 맡으면 탈퇴를 멈춘다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', ask)
  const real = db.send.bind(db) as (c: any) => Promise<any>; let done = false
  mock.method(db, 'send', async (c: any) => {
    if (!done && c instanceof TransactWriteCommand && c.input.TransactItems?.[0]?.Delete?.Key?.pk === 'USER#a1') { done = true; assert.equal(await a(`POST /api/requests/${id}/claim`), null) }
    return real(c)
  })
  assert.equal(await a('POST /api/leave'), 'STILL_LINKED'); assert.ok(done); assert.equal((await get<any>('USER#a1'))!.unsent, 1); assert.deepEqual(await totals(), [20000, 1, 0])
})

test('처리가 끝난 신고에는 두 사람의 식별값이 남지 않는다', async () => {
  const s = await joinAs('student-one', 'student'), a = await joinAs('alumni-one', 'alumni'), { id } = await s('POST /api/requests', ask)
  await a('POST /api/reports', { target: 'request', id, reason: '이상해요' }); const [r] = (await op('GET /api/admin')).reports
  await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }); assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }), null)
  await s('POST /api/leave'); await a('POST /api/leave'); for (const who of ['student-one', 'alumni-one']) assert.equal(await trace(who), false, who)
})

test('탈퇴 중 사진 삭제가 실패하면 접근은 끊고 재시도할 주소를 남긴다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const id = await toReceipt(s, a), { photo, attend } = await row(id)
  await a(`POST /api/requests/${id}/release`)
  mock.method(photos, 'delete', () => { throw new Error('StorageUnavailable') })
  assert.equal(await s('POST /api/leave'), null)
  assert.equal(await row(id), undefined)
  assert.equal(await op(`GET /api/requests/${id}/photo`), 'NOT_FOUND')
  const { Items } = await db.send(new ScanCommand({ TableName }))
  const pending = Items?.find((item) => item.pk.startsWith('PHOTO_DELETE#') && item.objects.includes(photo))
  assert.ok(pending?.objects.includes(attend))
})

test('영수증 마감 뒤 송금 표시 전까지 학생이 요청을 취소하거나 탈퇴할 수 있다', async () => {
  for (const action of ['cancel', 'leave']) {
    await resetTable()
    await op('PUT /api/admin/settings', window)
    const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a)
    const cancel = `POST /api/requests/${id}/cancel`
    assert.equal(await s(cancel), 'CHANGED')
    assert.equal(await op('PUT /api/admin/settings', { openAt: ago(120), closeAt: ago(90), proofCloseAt: ago(60) }), null)
    assert.equal(await s(action === 'leave' ? 'POST /api/leave' : cancel), null)
    assert.equal((await a('GET /api/me')).requests.length, 0)
    assert.equal(await get(`PAY#${id}`), undefined)
    assert.equal(await a(`GET /api/requests/${id}/photo`), 'NOT_FOUND')
  }
})

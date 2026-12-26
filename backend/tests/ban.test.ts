import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { as, joinAs, op, poke, resetTable, upload, window } from './setup.ts'

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }
const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }

test('보냈다고 하고 탈퇴했다 다시 가입한 선배도, 앞 요청의 신고로 막으면 막힌다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', ask), url = `POST /api/requests/${id}`
  await a(`${url}/claim`); await upload(s, id); await s(`${url}/receipt`, paper); await a(`${url}/sent`)
  assert.equal(await a('POST /api/leave'), null); await joinAs('a1', 'alumni'); await s(`${url}/missing`)
  // 다시 가입한 계정으로 다른 후배를 이미 맡고, 미리 돕기도 켜 둔 상태에서 막는다
  const s2 = await joinAs('s2', 'student'), two = (await s2('POST /api/requests', ask)).id
  await a(`POST /api/requests/${two}/claim`); await upload(s2, two); await s2(`POST /api/requests/${two}/receipt`, paper); await a('POST /api/offer', { max: 30000, count: 1 })
  const [r] = (await op('GET /api/admin')).reports
  assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' }), null)

  // 화면을 열기 전에 새로 올라온 요청과도 이어지지 않는다
  const s3 = await joinAs('s3', 'student'), three = (await s3('POST /api/requests', ask)).id
  assert.equal((await s3('GET /api/me')).requests[0].status, 'open')
  assert.equal(await a(`POST /api/requests/${three}/claim`), 'BANNED'); assert.equal(await a('GET /api/requests'), 'BANNED'); assert.equal(await a(`GET /api/requests/${two}/photo`), 'BANNED')
  const me = await a('GET /api/me')
  assert.equal(me.profile.banned, true); assert.doesNotMatch(JSON.stringify(me), /123456789012/)
  // 맡고 있던 후배는 다른 선배를 찾고, 미리 돕기는 내려간다
  assert.equal((await s2('GET /api/me')).requests[0].status, 'open'); assert.equal((await as(null)('GET /api/state')).offers, 0)
  await a('POST /api/leave'); assert.equal(await joinAs('a1', 'alumni').catch((e) => e.message), 'BANNED')
})

test('탈퇴 기록만으로 메일을 막고, 정리가 끊기면 다음 조회에서 끝낸 뒤 더 쓰지 않는다', async (t) => {
  const { goneId } = await import('../src/auth.ts'), { db, get } = await import('../src/db.ts')
  const { mailer, notify } = await import('../src/mail.ts')
  const a = await joinAs('a1', 'alumni'), s = await joinAs('s1', 'student')
  const { id } = await s('POST /api/requests', ask)
  assert.equal(await a(`POST /api/requests/${id}/claim`), null)
  assert.equal(await a('POST /api/offer', { max: 30000, count: 1 }), null)
  await poke(goneId('a1'), 'banned', true)
  const mail = t.mock.method(mailer, 'send', async () => {})
  await notify('a1'); assert.equal(mail.mock.callCount(), 0)

  const real = db.send.bind(db)
  let writes = 0, cut = true
  t.mock.method(console, 'error', () => {})
  t.mock.method(db, 'send', async (c: any) => {
    if (c.input.TransactItems) writes++
    if (cut && c.input.Key?.pk === `REQ#${id}`) { cut = false; throw new Error('미리 돕기를 내린 뒤 끊김') }
    return real(c)
  })
  assert.equal((await a('GET /api/me')).profile.banned, true)
  assert.equal(cut, false)
  assert.equal((await get<{ banned: boolean }>('USER#a1'))?.banned, true)
  assert.equal((await as(null)('GET /api/state')).offerMaxSum, 0)
  assert.equal((await s('GET /api/me')).requests[0].status, 'claimed')
  assert.equal((await a('GET /api/me')).profile.banned, true)
  assert.equal((await s('GET /api/me')).requests[0].status, 'open')
  writes = 0
  assert.equal((await a('GET /api/me')).profile.banned, true)
  assert.equal(writes, 0)
})

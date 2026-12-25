import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { agreed, as, joinAs, op, resetTable, upload, window } from './setup.ts'

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const p = { role: 'alumni', name: '홍길동', consent: 'v1', agreed }
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }

test('한성대를 다니지 않은 후원자는 학번 없이 가입하고 끝까지 도울 수 있다', async () => {
  const a = as('a1', { school: false }), s = await joinAs('s1', 'student')
  assert.equal(await a('POST /api/profile', p), null); assert.equal(await a('POST /api/profile', { ...p, studentNo: '' }), null) // 두 번 눌러도 같다
  assert.equal((await a('GET /api/me')).profile.year, undefined)
  const { id } = await s('POST /api/requests', ask), url = `POST /api/requests/${id}`; assert.equal(await a(`${url}/claim`), null)
  const [r] = (await s('GET /api/me')).requests; assert.equal(r.status, 'claimed'); assert.equal(r.sponsorYear, undefined); assert.equal(r.sponsorSchool, false)
  await upload(s, id); assert.equal(await s(`${url}/receipt`, { kind: 'app', actual: 18000, bank: '국민은행', account: '123456789012', holder: '홍길동' }), null)
  assert.ok((await a(`GET /api/requests/${id}/photo`)).url)
  assert.equal(await a(`${url}/sent`), null); assert.ok((await a(`GET /api/requests/${id}/photo`)).url)
  assert.equal(await s(`${url}/confirm`), null)
  const [done] = (await a('GET /api/me')).requests
  assert.deepEqual([done.place, done.area, done.amount], ['', '', 18000])
  assert.equal((await s('GET /api/me')).requests[0].place, '창신역')
  for (const me of [a, s, op]) assert.equal(await me(`GET /api/requests/${id}/photo`), 'NOT_FOUND')
})
test('미리 돕기로도 이어지고, 앞 선배의 학번이 남지 않는다', async () => {
  const s = await joinAs('s1', 'student'), old = await joinAs('a1', 'alumni'), a = as('a2', { school: false }); await a('POST /api/profile', p)
  const { id } = await s('POST /api/requests', ask); await old(`POST /api/requests/${id}/claim`); assert.equal((await s('GET /api/me')).requests[0].sponsorYear, '18')
  await old(`POST /api/requests/${id}/release`); await a('POST /api/offer', { max: 30000, count: 1 })
  const [r] = (await s('GET /api/me')).requests; assert.equal(r.status, 'claimed'); assert.equal(r.sponsorYear, undefined)
})
test('재학생은 학번을 비울 수 없다', async () => {
  for (const studentNo of [undefined, null, '']) assert.equal(await as('s1')('POST /api/profile', { ...p, role: 'student', dept: '컴퓨터공학부', studentNo }), 'BAD_INPUT')
})

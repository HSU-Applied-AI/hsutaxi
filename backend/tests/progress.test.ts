import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { joinAs, op, poke, resetTable, upload, window } from './setup.ts'

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const reports = async () => (await op('GET /api/admin')).reports
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }

test('운영자는 입금 다툼의 진행만 보고, 계좌와 이름은 받지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  const { id } = await s('POST /api/requests', ask), url = `POST /api/requests/${id}`
  await a(`${url}/claim`); await upload(s, id)
  await s(`${url}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
  await a(`${url}/sent`); await s(`${url}/missing`); await a(`${url}/resent`)
  const p = (await reports())[0].progress
  assert.deepEqual([p.amount, p.status, p.switched], [18000, 'sent', false]); assert.ok(p.sentAt && p.missingAt && p.resentAt)
  assert.doesNotMatch(JSON.stringify(await op('GET /api/admin')), /123-?456|홍길동|국민은행|studentId|sponsorId|reporterId|againstId/)
  for (const me of [s, a]) assert.equal(typeof await me('GET /api/admin'), 'string') // 운영자가 아니면 오류 코드만 받는다

  // 선배를 바꾸면 새 선배의 시각을 앞 선배의 신고에 섞지 않는다
  await poke(`REQ#${id}`, 'resentAt', new Date(Date.now() - 31 * 60e3).toISOString()); assert.equal(await s(`${url}/rematch`), null)
  await b(`${url}/claim`); await b(`${url}/sent`); await s(`${url}/confirm`)
  assert.deepEqual((await reports())[0].progress, { amount: 18000, status: 'done', switched: true })
})

test('입금 다툼이 아닌 신고에는 진행을 붙이지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', ask)
  await a('POST /api/reports', { target: 'request', id, reason: '이상해요' })
  assert.equal((await reports())[0].progress, undefined)
})

test('일반 신고로 미입금을 알려도 진행이 보이고, 보내기 전 신고에는 붙지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', ask), url = `POST /api/requests/${id}`
  await a(`${url}/claim`); await upload(s, id)
  await s(`${url}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
  await s('POST /api/reports', { target: 'request', id, reason: '보내기 전 신고' }); await a(`${url}/sent`)
  await s('POST /api/reports', { target: 'request', id, reason: '돈이 안 왔어요' })
  const rows = await reports(), of = (x: string) => rows.find((r: any) => r.reason === x).progress
  assert.equal(of('보내기 전 신고'), undefined); assert.equal(of('돈이 안 왔어요').amount, 18000); assert.ok(of('돈이 안 왔어요').sentAt)
})

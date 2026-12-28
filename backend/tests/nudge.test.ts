import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { mailer } = await import('../src/mail.ts')
const { sweepReceipts } = await import('../src/requests.ts')

let sent: string[] = []
beforeEach(async () => { mock.restoreAll(); mock.method(console, 'log', () => {}); await resetTable(); await op('PUT /api/admin/settings', window); mock.method(mailer, 'send', async (to: string) => { sent.push(to.split('@')[0]!) }) })
type Me = Awaited<ReturnType<typeof joinAs>>
const got = () => { const x = sent.sort(); sent = []; return x }
const ago = (min: number) => new Date(Date.now() - min * 60e3).toISOString()
const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }
const ask = async (s: Me, way = 'home') => (await s('POST /api/requests', { way, place: '창신역', area: '노원구', estimate: 20000, attending: true })).id as string
const linked = async (s: Me, a: Me, min: number, way = 'home') => { const id = await ask(s, way); assert.equal(await a(`POST /api/requests/${id}/claim`), null); await poke(`REQ#${id}`, 'claimedAt', ago(min)); return id }

test('연결되고 1시간이 지나도 영수증이 없는 학생에게만, 연결마다 한 번 메일을 보낸다', async () => {
  const a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), [late, soon, up, open, off] = await Promise.all(['late', 'soon', 'up', 'open', 'off'].map((x) => joinAs(x, 'student')))
  const id = await linked(late!, a, 61); await linked(soon!, a, 59); await ask(open!)
  const done = await linked(up!, a, 90); await upload(up!, done); assert.equal(await up!(`POST /api/requests/${done}/receipt`, paper), null)
  await linked(off!, b, 90); await off!('POST /api/notify', { mail: false }); got()
  assert.deepEqual(await sweepReceipts(), { nudged: 2 }); assert.deepEqual(got(), ['late']) // 메일을 끈 학생에게는 안 간다
  assert.deepEqual(await sweepReceipts(), { nudged: 0 }); assert.deepEqual(got(), [])
  // 메일이 나간 뒤에도 영수증은 그대로 올릴 수 있다
  await upload(late!, id); assert.equal(await late!(`POST /api/requests/${id}/receipt`, paper), null); got()
  // 돌려받은 건은 이미 알렸으니 다시 보내지 않는다
  assert.equal(await a(`POST /api/requests/${id}/return`, { reason: '금액이 안 보여요' }), null); got(); await poke(`REQ#${id}`, 'returnedAt', ago(90))
  assert.deepEqual(await sweepReceipts(), { nudged: 0 })
})

test('두 길이 다 늦은 학생에게도 한 통만 보내고, 연결이 풀려 다시 이어지면 새로 센다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  const id = await linked(s, a, 120, 'come'); await linked(s, a, 70, 'home'); got()
  assert.deepEqual(await sweepReceipts(), { nudged: 2 }); assert.deepEqual(got(), ['s1'])
  assert.equal(await a(`POST /api/requests/${id}/release`), null); assert.equal(await b(`POST /api/requests/${id}/claim`), null); got()
  assert.deepEqual(await sweepReceipts(), { nudged: 0 }); await poke(`REQ#${id}`, 'claimedAt', ago(61))
  assert.deepEqual(await sweepReceipts(), { nudged: 1 }); assert.deepEqual(got(), ['s1'])
})

test('시간이 모자라면 나머지는 다음 차례에 보내고, 메일이 실패해도 이어 가고, 영수증 마감 뒤에는 보내지 않는다', async () => {
  const a = await joinAs('a1', 'alumni'), s = await joinAs('s1', 'student'), t = await joinAs('s2', 'student')
  await linked(s, a, 61); await linked(t, a, 61); got()
  assert.deepEqual(await sweepReceipts(Date.now(), 0), { nudged: 0 }); assert.deepEqual(await sweepReceipts(Date.now() + 41 * 3600e3), { nudged: 0 })
  mock.method(mailer, 'send', async () => { throw new Error('메일 고장') }); mock.method(console, 'error', () => {})
  assert.deepEqual(await sweepReceipts(), { nudged: 2 })
})

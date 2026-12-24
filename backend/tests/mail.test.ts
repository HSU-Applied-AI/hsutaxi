import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { joinAs, op, poke, resetTable, window } from './setup.ts'
const { mailer } = await import('../src/mail.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
type Me = Awaited<ReturnType<typeof joinAs>>
const ago = (min: number) => new Date(Date.now() - min * 60e3).toISOString()
const paper = (o = {}) => ({ actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동', ...o })
const first = async (me: Me) => (await me('GET /api/me')).requests[0]
async function toReceipt(s: Me, a: Me) {
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await s(`POST /api/requests/${id}/upload`); assert.equal(await s(`POST /api/requests/${id}/receipt`, paper()), null)
  return id as string
}

test('일이 바뀔 때마다 상대에게만 한 번씩 보내고, 두 번 눌러도 다시 보내지 않는다', async () => {
  let sent: string[] = []; mock.method(mailer, 'send', async (to: string) => { sent.push(to.split('@')[0]!) })
  const got = () => { const x = sent.sort(); sent = []; return x }
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  const id = await toReceipt(s, a), url = `POST /api/requests/${id}`; assert.deepEqual(got(), ['a1', 's1']) // 이어짐, 영수증
  const twice = async (me: Me, act: string, body = {}) => { await me(`${url}/${act}`, body); await me(`${url}/${act}`, body); return got() }
  assert.deepEqual(await twice(a, 'return', { reason: '다시요' }), ['s1']); assert.deepEqual(await twice(s, 'receipt', paper()), ['a1']); assert.deepEqual(await twice(a, 'sent'), ['s1'])
  assert.deepEqual(await twice(s, 'missing'), ['a1']); assert.deepEqual(await twice(a, 'resent'), ['s1'])
  await poke(`REQ#${id}`, 'resentAt', ago(31)); assert.deepEqual(await twice(s, 'rematch'), [])
  assert.equal(await b('POST /api/offer', { max: 30000, count: 1 }), null); assert.deepEqual(got(), ['a2', 's1']) // 미리 돕기는 양쪽
  assert.deepEqual(await twice(b, 'release'), ['s1'])
})

test('끄면 보내지 않고, 메일이 실패해도 원래 일은 된다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const send = mock.method(mailer, 'send', async () => { throw new Error('메일 고장') }), log = mock.method(console, 'error', () => {})
  assert.equal((await s('GET /api/me')).profile.mail, true); assert.equal(await s('POST /api/notify', { mail: 'false' }), 'BAD_INPUT'); assert.equal(await s('POST /api/notify', { mail: false }), null)
  const id = await toReceipt(s, a); assert.equal((await first(s)).status, 'receipt'); assert.equal(send.mock.callCount(), 1)
  assert.ok(!JSON.stringify(log.mock.calls.map((c) => c.arguments)).includes('a1')); assert.equal(await a(`POST /api/requests/${id}/sent`), null); assert.equal(send.mock.callCount(), 1)
})

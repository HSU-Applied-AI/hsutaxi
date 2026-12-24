import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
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

test('돌려보내면 이유가 보이고, 고쳐 올린 뒤에도 금액 합이 맞는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), z = await joinAs('a2', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  assert.equal(await z(`${url}/return`, { reason: '남의 것' }), 'NOT_FOUND'); assert.equal(await s(`${url}/return`, { reason: '학생' }), 'WRONG_ROLE')
  for (const reason of ['', ' ', 'ㄱ'.repeat(101), undefined]) assert.equal(await a(`${url}/return`, { reason }), 'BAD_INPUT')
  assert.deepEqual(await Promise.all([1, 2].map(() => a(`${url}/return`, { reason: '사진이 안 보여요' }))), [null, null])
  const r = await first(s); assert.deepEqual([r.status, r.returned, r.account, r.amount, !!r.returnedAt, r.receiptAt], ['claimed', '사진이 안 보여요', '123456789012', 18000, true, undefined])
  assert.equal((await first(a)).account, undefined) // 보낼 차례가 아니면 선배에게 계좌가 보이지 않는다
  assert.equal(await s(`${url}/cancel`), 'CHANGED'); assert.equal(await a(`${url}/sent`), 'CHANGED')
  assert.equal(await s(`${url}/receipt`, paper({ actual: 19500 })), null); assert.deepEqual(await totals(), [19500, 1, 0]); assert.equal((await first(s)).returned, undefined)
  await a(`${url}/return`, { reason: '금액이 달라요' }); await s(`${url}/receipt`, paper({ actual: 15000 })); assert.deepEqual(await totals(), [15000, 1, 0])
  await a(`${url}/return`, { reason: '다시요' }); await a(`${url}/release`); assert.deepEqual(await totals(), [0, 0, 0])
  const o = await first(s); assert.deepEqual([o.status, o.returned, !!o.reopenedAt], ['open', undefined, true])
  await z(`${url}/claim`); assert.equal((await first(s)).reopenedAt, undefined)
})

test('선배가 계속 돌려보내도 학생이 기다린 12시간은 처음부터 다시 세지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  await poke(`REQ#${id}`, 'receiptAt', ago(13 * 60))
  await a(`${url}/return`, { reason: '다시요' }); await s(`${url}/receipt`, paper())
  assert.equal((await first(s)).canRematch, true); assert.equal(await s(`${url}/rematch`), null)
})

test('금액을 올려 다시 내도 전체 한도는 넘지 못한다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  await a(`${url}/return`, { reason: '다시요' }); await op('PUT /api/admin/settings', { totalCap: 18500 })
  assert.equal(await s(`${url}/receipt`, paper({ actual: 20000 })), 'TOTAL_FULL'); assert.equal(await s(`${url}/receipt`, paper({ actual: 18500 })), null)
})

test('마감 뒤에는 학생이 다시 올릴 수 없으니 돌려보내지 못한다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a)
  await op('PUT /api/admin/settings', { openAt: ago(300), closeAt: ago(200), proofCloseAt: ago(100) })
  assert.equal(await a(`POST /api/requests/${id}/return`, { reason: '다시요' }), 'CLOSED'); assert.equal(await a(`POST /api/requests/${id}/sent`), null)
})

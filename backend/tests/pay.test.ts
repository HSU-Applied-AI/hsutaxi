import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { get, list } = await import('../src/db.ts')
const { config } = await import('../src/config.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }, sec = () => Math.floor(Date.now() / 1000)
const ttl = async (id: string) => (await get<any>(`PAY#${id}`))?.ttl as number | undefined
async function receipt() {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }), url = `POST /api/requests/${id}`
  await a(`${url}/claim`); await upload(s, id); assert.equal(await s(`${url}/receipt`, paper), null); return { s, a, id: id as string, url }
}
type Me = Awaited<ReturnType<typeof joinAs>>
const first = async (m: Me) => (await m('GET /api/me')).requests[0]

test('보냈다고 하면 3일 뒤 지워지게 하고, 안 들어왔다고 하면 해결될 때까지 둔다', async () => {
  const { s, a, id, url } = await receipt(); assert.equal(await ttl(id), config.purgeAt)
  await a(`${url}/sent`); const t = (await ttl(id))!; assert.ok(Math.abs(t - sec() - 3 * 86400) < 10, String(t)); assert.equal((await first(a)).account, '123456789012')
  await s(`${url}/missing`); assert.equal(await ttl(id), config.purgeAt); await s(`${url}/confirm`); assert.equal(await get(`PAY#${id}`), undefined)
})

test('지울 때가 된 계좌는 DB에 아직 남아 있어도 누구에게도 안 보이고 되살아나지 않는다', async () => {
  const { s, a, id, url } = await receipt(); await a(`${url}/sent`); await poke(`PAY#${id}`, 'ttl', sec() - 1)
  for (const m of [s, a]) { const r = await first(m); assert.deepEqual([r.status, r.bank, r.account, r.holder], ['sent', undefined, undefined, undefined]) }
  assert.equal(await s(`${url}/missing`), null); assert.ok((await ttl(id))! < sec()); assert.equal((await first(a)).account, undefined)
  assert.equal(await s(`${url}/confirm`), null); assert.equal(await get(`PAY#${id}`), undefined) // 확인은 언제든 된다
})

test('계좌가 지워진 뒤 새 선배가 맡으면 보내라고 하지 않고 학생에게 계좌를 다시 받는다', async () => {
  const { s, a, id, url } = await receipt(), b = await joinAs('a2', 'alumni'); await a(`${url}/sent`); await poke(`PAY#${id}`, 'ttl', sec() - 1)
  await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', new Date(Date.now() - 31 * 60e3).toISOString()); assert.equal(await s(`${url}/rematch`), null)
  await b(`${url}/claim`); assert.equal((await first(b)).status, 'claimed'); assert.equal(await b(`${url}/sent`), 'CHANGED')
  assert.equal(await s(`${url}/receipt`, paper), null); assert.equal((await first(b)).account, '123456789012'); assert.equal(await b(`${url}/sent`), null)
})

test('기다리는 목록과 요청 기록에는 계좌가 들어가지 않는다', async () => {
  const { s, id, url } = await receipt(); await poke(`REQ#${id}`, 'receiptAt', new Date(Date.now() - 13 * 3600e3).toISOString()); await s(`${url}/rematch`)
  const rows = await list<any>('OPEN'); assert.equal(rows.length, 1); assert.ok((await ttl(id))! > sec())
  for (const o of [rows[0], await get<any>(`REQ#${id}`)]) for (const k of ['bank', 'account', 'holder']) assert.ok(!(k in o), k)
})

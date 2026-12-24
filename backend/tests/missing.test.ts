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
const reports = async () => (await op('GET /api/admin')).reports
async function toSent(s: Me, a: Me) { const id = await toReceipt(s, a); assert.equal(await a(`POST /api/requests/${id}/sent`), null); return id }

test('안 들어왔다고 하면 선배와 운영자가 알고, 30분 뒤에 다른 선배를 찾을 수 있다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`
  assert.equal(await s(`${url}/missing`), 'CHANGED'); await a(`${url}/sent`)
  assert.equal(await b(`${url}/missing`), 'WRONG_ROLE'); assert.equal(await (await joinAs('s2', 'student'))(`${url}/missing`), 'NOT_FOUND')
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => s(`${url}/missing`))), [null, null, null])
  assert.ok((await first(a)).missingAt); const [r, more] = await reports(); assert.deepEqual([r.against, r.targetId, more], ['sponsor', id, undefined]) // 여러 번 눌러도 신고는 하나
  assert.equal((await first(s)).canRematch, false); assert.equal(await s(`${url}/rematch`), 'CHANGED')
  await poke(`REQ#${id}`, 'missingAt', ago(29)); assert.equal(await s(`${url}/rematch`), 'CHANGED')
  await poke(`REQ#${id}`, 'missingAt', ago(31)); assert.equal((await first(s)).canRematch, true); assert.equal(await s(`${url}/rematch`), null)
  assert.deepEqual(await totals(), [0, 0, 0]); assert.equal(await first(a), undefined); assert.deepEqual([(await get<any>('USER#a1'))!.unsent], [0])
  assert.equal((await a('GET /api/requests')).length, 0); assert.equal(await a(`${url}/claim`), 'ALREADY_TAKEN') // 끊긴 선배는 다시 못 맡는다
  assert.equal(await b(`${url}/claim`), null); await b(`${url}/sent`); await s(`${url}/confirm`); assert.deepEqual(await totals(), [18000, 1, 1]); assert.equal((await reports()).length, 1) // 첫 선배 일은 운영자가 본다
})

test('선배가 다시 확인하면 학생이 볼 시간을 한 번만 더 준다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
  assert.equal(await a(`${url}/resent`), 'CHANGED'); await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31))
  assert.equal(await a(`${url}/resent`), null); assert.equal((await first(s)).canRematch, false)
  await poke(`REQ#${id}`, 'resentAt', ago(31)); assert.equal(await a(`${url}/resent`), null); assert.equal((await first(s)).canRematch, true)
})

test('뒤늦게 들어왔으면 그대로 확인하고 끝난다. 신고도 저절로 내려간다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
  await s(`${url}/missing`); assert.equal(await s(`${url}/confirm`), null); assert.equal((await reports()).length, 0); assert.deepEqual(await totals(), [18000, 1, 1]); assert.equal(await get(`PAY#${id}`), undefined)
  assert.equal(await s(`${url}/missing`), 'CHANGED'); assert.equal(await s(`${url}/rematch`), 'CHANGED')
})

test('확인과 다른 선배 찾기를 동시에 누르면 하나만 된다', async () => {
  for (let n = 0; n < 6; n++) {
    await resetTable(); await op('PUT /api/admin/settings', window)
    const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
    await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31))
    const got = await Promise.all([s(`${url}/confirm`), s(`${url}/rematch`)]); assert.equal(got.filter((g) => g === null).length, 1, got.join())
    assert.deepEqual(await totals(), got[0] === null ? [18000, 1, 1] : [0, 0, 0])
  }
})

test('두 번째부터는 학생이 못 바꾸고 운영자가 풀어 준다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
  await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31)); await s(`${url}/rematch`)
  await b(`${url}/claim`); await b(`${url}/sent`); await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(600))
  assert.equal((await first(s)).canRematch, false); assert.equal(await s(`${url}/rematch`), 'CHANGED')
  const r = (await reports()).find((x: any) => x.reason.includes('두 번째')); assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'hide' }), null)
  assert.equal((await first(s)).status, 'open'); assert.deepEqual(await totals(), [0, 0, 0])
})

test('안 보낸 선배를 막으면, 안 들어왔다고 한 후배는 모두 풀리고 나머지는 그대로다', async () => {
  const S = await Promise.all(['s1', 's2'].map((i) => joinAs(i, 'student'))), a = await joinAs('a1', 'alumni'), x = await toSent(S[0]!, a), y = await toSent(S[1]!, a)
  await S[0]!(`POST /api/requests/${x}/missing`); const [r] = await reports(); await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' })
  assert.deepEqual([(await row(x)).status, (await row(y)).status], ['open', 'sent']); assert.deepEqual(await totals(), [18000, 1, 0])
})

for (const action of ['hide', 'ban'] as const) test(`일반 신고로 안 들어왔다고 해도 운영자가 처리하면(${action}) 다른 선배를 찾는다`, async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
  assert.equal(await s('POST /api/reports', { target: 'request', id, reason: '돈이 안 들어왔어요' }), null)
  const [r] = await reports(), act = () => op(`POST /api/admin/reports/${r.id}`, { action })
  assert.equal(await act(), null); assert.equal(await act(), null) // 두 번 눌러도 같다
  assert.deepEqual([(await first(s)).status, await totals(), (await reports()).length], ['open', [0, 0, 0], 0])
  assert.equal((await get<any>('USER#a1'))!.unsent, 0); assert.equal(await a(`${url}/claim`), action === 'ban' ? 'BANNED' : 'ALREADY_TAKEN')
  assert.equal(await b(`${url}/claim`), null); assert.equal((await first(b)).status, 'receipt') // 영수증과 계좌를 다시 안 올려도 된다
  await b(`${url}/sent`); assert.equal(await s(`${url}/confirm`), null); assert.deepEqual(await totals(), [18000, 1, 1])
})

test('일반 신고로 한 번 끊겼으면 다음 선배 때는 학생 혼자 못 바꾸고 운영자가 푼다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), id = await toSent(s, a), url = `POST /api/requests/${id}`
  await s('POST /api/reports', { target: 'request', id, reason: '돈이 안 들어왔어요' }); await op(`POST /api/admin/reports/${(await reports())[0].id}`, { action: 'hide' })
  assert.equal((await row(id)).missedBefore, true)
  await b(`${url}/claim`); await b(`${url}/sent`); await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', ago(31)); assert.equal(await s(`${url}/rematch`), 'CHANGED')
})

test('보내기 전에 한 신고나 입금을 확인한 요청은 송금 뒤에 처리해도 연결을 끊지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toReceipt(s, a), url = `POST /api/requests/${id}`, tell = () => s('POST /api/reports', { target: 'request', id, reason: '이상한 말을 해요' })
  await tell(); await new Promise((r) => setTimeout(r, 5)); await a(`${url}/sent`)
  await op(`POST /api/admin/reports/${(await reports())[0].id}`, { action: 'hide' }); assert.equal((await first(s)).status, 'sent')
  await tell(); await s(`${url}/confirm`)
  await op(`POST /api/admin/reports/${(await reports())[0].id}`, { action: 'ban' }); assert.deepEqual([(await first(s)).status, await totals()], ['done', [18000, 1, 1]])
})

test('일반 신고로 끊긴 요청의 계좌는 3일 뒤에 사라지지 않고 다음 선배까지 간다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), id = await toSent(s, a), ttl = async () => (await get<any>(`PAY#${id}`))!.ttl as number, soon = await ttl()
  await s('POST /api/reports', { target: 'request', id, reason: '돈이 안 들어왔어요' }); await op(`POST /api/admin/reports/${(await reports())[0].id}`, { action: 'hide' })
  assert.ok((await ttl()) > soon)
})

test('계좌가 이미 지워진 뒤에 끊겨도 되살리지 않고 학생이 다시 적는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), id = await toSent(s, a)
  await poke(`PAY#${id}`, 'ttl', 1); await s('POST /api/reports', { target: 'request', id, reason: '돈이 안 들어왔어요' })
  assert.equal(await op(`POST /api/admin/reports/${(await reports())[0].id}`, { action: 'hide' }), null); assert.equal((await get<any>(`PAY#${id}`))!.ttl, 1)
  await b(`POST /api/requests/${id}/claim`); assert.deepEqual([(await first(b)).status, (await first(b)).account], ['claimed', undefined])
})

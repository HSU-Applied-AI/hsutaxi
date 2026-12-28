import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { as, joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
type Me = Awaited<ReturnType<typeof joinAs>>
const shown = async () => (await as(null)('GET /api/state')).cheers as { text: string; year?: string }[]
const first = async (me: Me) => (await me('GET /api/me')).requests[0]
async function toSent(s: Me, a: Me, way = 'home') {
  const { id } = await s('POST /api/requests', { way, place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await upload(s, id)
  assert.equal(await s(`POST /api/requests/${id}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }), null)
  assert.equal(await a(`POST /api/requests/${id}/sent`), null); return `POST /api/requests/${id}`
}

test('선배 한마디는 후배가 입금을 확인한 뒤에만 첫 화면에 나가고, 고치거나 지울 수 있다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), url = await toSent(s, a)
  assert.equal(await a(`${url}/cheer`, { cheer: '  늦은 밤까지\n고생했어요 ' }), null); assert.deepEqual(await shown(), [])
  assert.equal((await first(a)).cheer, '늦은 밤까지 고생했어요'); assert.equal((await first(s)).cheer, undefined)
  await s(`${url}/confirm`); assert.deepEqual(await shown(), [{ text: '늦은 밤까지 고생했어요', year: '18' }]) // 요청 번호나 이름은 나가지 않는다
  assert.equal(await a(`${url}/cheer`, { cheer: '조심히 들어가요' }), null); assert.deepEqual((await shown()).map((c) => c.text), ['조심히 들어가요'])
  assert.equal(await a(`${url}/cheer`, { cheer: '' }), null); assert.deepEqual(await shown(), [])
  assert.equal(await a(`${url}/cheer`, { cheer: '다시 써요' }), null); assert.equal((await shown()).length, 1) // 확인된 뒤에 처음 쓰는 것도 된다
})

test('남의 요청이나 보내기 전에는 못 쓰고, 연락처·주소·긴 글은 받지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'come', place: '창신역', area: '노원구', estimate: 20000, attending: true }); await a(`POST /api/requests/${id}/claim`)
  assert.equal(await a(`POST /api/requests/${id}/cheer`, { cheer: '미리' }), 'CHANGED')
  const url = await toSent(s, a); assert.equal(await b(`${url}/cheer`, { cheer: '남' }), 'NOT_FOUND'); assert.equal(await s(`${url}/cheer`, { cheer: '나' }), 'WRONG_ROLE')
  for (const cheer of ['010-1234-5678', '０１０ １２３４ ５６７８', 'https://a.b', 'insta @abc', 'open.kakao.com/o/x', '010_1234_5678', '010–1234–5678', '010·1234·5678', '010ㅤ1234ㅤ5678']) assert.equal(await a(`${url}/cheer`, { cheer }), 'NO_CONTACT', cheer)
  assert.equal(await a(`${url}/cheer`, { cheer: '가'.repeat(61) }), 'BAD_INPUT'); assert.equal(await a(`${url}/cheer`, { cheer: '2026년 12월 28일, 18학번이 응원해요!' }), null)
})

test('최근 것부터 오백 개만 나간다', async () => {
  const { showCheer } = await import('../src/cheers.ts'), { tx } = await import('../src/db.ts')
  for (let i = 0; i < 503; i++) await tx([showCheer(`x${i}`, `말${i}`, undefined, new Date(Date.UTC(2026, 11, 28, 0, Math.floor(i / 60), i % 60)).toISOString())])
  const c = await shown(); assert.equal(c.length, 500); assert.deepEqual(c[0], { text: '말502' })
})

test('운영자만 내릴 수 있고, 내린 뒤에는 다시 쓸 수 없다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), url = await toSent(s, a); await a(`${url}/cheer`, { cheer: '이상한 말' }); await s(`${url}/confirm`)
  const [c] = (await op('GET /api/admin')).cheers, hide = `POST /api/admin/cheers/${c.id}`; assert.equal(c.text, '이상한 말')
  assert.equal(await a(hide), 'NOT_FOUND'); assert.equal(await as(null)(hide), 'NOT_FOUND'); assert.equal((await shown()).length, 1)
  assert.deepEqual([await op(hide), await op(hide)], [null, null]); assert.deepEqual(await shown(), [])
  assert.equal((await first(a)).cheerOff, true); assert.equal(await a(`${url}/cheer`, { cheer: '또' }), 'CHEER_OFF')
})

test('탈퇴하거나 이용이 막히면 한마디도 내려가고, 나중에 입금을 확인해도 올라오지 않는다', async () => {
  for (const how of ['leave', 'ban']) {
    await resetTable(); await op('PUT /api/admin/settings', window)
    const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), one = await toSent(s, a), two = await toSent(s, a, 'come')
    for (const u of [one, two]) await a(`${u}/cheer`, { cheer: '응원해요' })
    await s(`${one}/confirm`); assert.equal((await shown()).length, 1)
    if (how === 'leave') assert.equal(await a('POST /api/leave'), null)
    else { await s('POST /api/reports', { target: 'request', id: one.split('/')[3], reason: '이상한 말을 해요' }); assert.equal(await op(`POST /api/admin/reports/${(await op('GET /api/admin')).reports[0].id}`, { action: 'ban' }), null) }
    assert.deepEqual(await shown(), [], how); assert.equal(await s(`${two}/confirm`), null, how); assert.deepEqual(await shown(), [], how)
  }
})

test('안 들어왔다고 해서 선배가 바뀌면 앞 선배의 한마디는 사라진다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni'), url = await toSent(s, a), id = url.split('/')[3]!
  await a(`${url}/cheer`, { cheer: '보냈어요' }); await s(`${url}/missing`); await poke(`REQ#${id}`, 'missingAt', new Date(Date.now() - 31 * 60e3).toISOString()); assert.equal(await s(`${url}/rematch`), null)
  assert.equal((await get<any>(`REQ#${id}`))!.cheer, undefined); await b(`${url}/claim`); await b(`${url}/sent`); await s(`${url}/confirm`); assert.deepEqual(await shown(), [])
})

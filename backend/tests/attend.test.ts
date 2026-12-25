import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { as, joinAs, op, photos, resetTable, upload, window } from './setup.ts'
const { get, list } = await import('../src/db.ts')

beforeEach(async () => { photos.clear(); await resetTable(); await op('PUT /api/admin/settings', window) })
type Me = Awaited<ReturnType<typeof joinAs>>
const paper = (kind: unknown) => ({ kind, actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
async function claimed(s: Me, a: Me, way: 'home' | 'come') {
  const { id } = await s('POST /api/requests', { way, place: '창신역', area: '노원구', estimate: 20000, attending: true }); await a(`POST /api/requests/${id}/claim`)
  return { id: id as string, url: `POST /api/requests/${id}` }
}
const pair = () => Promise.all([joinAs('s1', 'student'), joinAs('a1', 'alumni')])
const stored = async (id: string) => (await get<any>(`REQ#${id}`))!
const mine = async (me: Me, id: string) => (await me('GET /api/me')).requests.find((r: any) => r.id === id)

test('집으로 가는 길은 어떤 영수증이든 참석 사진이 있어야 한다', async () => {
  const [s, a] = await pair(), { id, url } = await claimed(s, a, 'home')
  await s(`${url}/upload`, { what: 'photo' })
  for (const kind of ['app', 'other']) assert.equal(await s(`${url}/receipt`, paper(kind)), 'NO_ATTEND')
  await s(`${url}/upload`, { what: 'attend' }); assert.equal(await s(`${url}/receipt`, paper('app')), null)
  const r = await mine(a, id); assert.deepEqual([r.kind, r.hasPhoto, r.hasAttend], ['app', true, true])
})

test('학교로 오는 길은 앱 기록이면 사진 없이, 종이 영수증이면 참석 사진까지 받는다', async () => {
  const [s, a] = await pair(), { id, url } = await claimed(s, a, 'come')
  assert.equal(await s(`${url}/receipt`, paper('app')), 'NO_PHOTO'); await s(`${url}/upload`, { what: 'photo' })
  for (const kind of [undefined, null, '', 'paper', ['app']]) assert.equal(await s(`${url}/receipt`, paper(kind)), 'BAD_INPUT', String(kind))
  assert.equal(await s(`${url}/receipt`, paper('other')), 'NO_ATTEND'); assert.equal(await s(`${url}/receipt`, paper('app')), null)
  assert.equal((await mine(a, id)).hasAttend, false); assert.equal(await a(`GET /api/requests/${id}/attend`), 'NOT_FOUND')
})

test('돌려받은 뒤 앱 기록으로 바꿔 올리면 필요 없어진 참석 사진은 지운다', async () => {
  const [s, a] = await pair(), { id, url } = await claimed(s, a, 'come')
  await upload(s, id); assert.equal(await s(`${url}/receipt`, paper('other')), null); const was = await stored(id); assert.deepEqual([...photos.keys()].sort(), [was.photo, was.attend].sort())
  await a(`${url}/return`, { reason: '계좌가 달라요' }); assert.equal(await s(`${url}/receipt`, { ...paper('other'), account: '99999999999' }), null); assert.equal((await stored(id)).attend, was.attend) // 다시 고르지 않으면 전에 낸 사진을 쓴다
  await a(`${url}/return`, { reason: '금액이 안 보여요' }); await s(`${url}/upload`, { what: 'attend' }); assert.equal(await s(`${url}/receipt`, paper('app')), null)
  assert.deepEqual([...photos.keys()], [was.photo]); assert.equal((await mine(s, id)).hasAttend, false)
})

test('참석 사진은 본인과 맡은 선배, 운영자만 보고, 입금을 확인하면 바로 지운다', async () => {
  const [s, a] = await pair(), z = await joinAs('s2', 'student'), b = await joinAs('a2', 'alumni'), { id, url } = await claimed(s, a, 'home'), see = `GET /api/requests/${id}/attend`
  await upload(s, id); await s(`${url}/receipt`, paper('other')); const { photo, attend } = await stored(id); assert.notEqual(photo, attend)
  for (const me of [s, a, op]) assert.equal((await me(see)).url, `signed:${attend}`)
  const logs = await Promise.all((await list<any>('LOG')).map((l) => get<any>(l.pk))); assert.ok(logs.some((l) => l.what === 'attend' && l.target[0] === id)) // 운영자가 본 것은 남는다
  for (const me of [z, b]) assert.equal(await me(see), 'NOT_FOUND')
  assert.equal(await as(null)(see), 'LOGIN_REQUIRED')
  await a(`${url}/sent`); assert.equal(await s(`${url}/confirm`), null)
  assert.equal(photos.has(photo) || photos.has(attend), false); assert.equal((await stored(id)).attend, undefined)
  assert.equal((await stored(id)).photo, undefined)
  for (const me of [s, a, op]) {
    assert.equal(await me(see), 'NOT_FOUND')
    assert.equal(await me(`GET /api/requests/${id}/photo`), 'NOT_FOUND')
  }
})

test('사진이 아닌 파일을 참석 사진으로 내면 아무것도 바뀌지 않고, 탈퇴하면 두 사진이 모두 지워진다', async () => {
  const [s, a] = await pair(), { id, url } = await claimed(s, a, 'home')
  await s(`${url}/upload`, { what: 'photo' }); photos.set(`receipts/new/${id}-attend.jpg`, Buffer.from('%PDF-1.7')); assert.equal(await s(`${url}/receipt`, paper('app')), 'NO_ATTEND')
  assert.equal((await mine(s, id)).status, 'claimed'); assert.equal(photos.size, 2) // 올린 두 개만 그대로 있고 옮긴 것은 없다
  await s(`${url}/upload`, { what: 'attend' }); assert.deepEqual(await Promise.all([1, 2, 3].map(() => s(`${url}/receipt`, paper('app')))), [null, null, null]); assert.equal(photos.size, 2)
  await a(`${url}/release`); assert.equal(await s('POST /api/leave'), null); assert.equal(photos.size, 0)
})

test('올릴 사진 종류를 안 밝히면 거절한다', async () => {
  const [s, a] = await pair(), { url } = await claimed(s, a, 'home')
  for (const what of [undefined, '', 'x', ['photo']]) assert.equal(await s(`${url}/upload`, { what }), 'BAD_INPUT')
})

test('한 길에서 받고 탈퇴했다 다시 와도, 안 받은 길만 요청할 수 있다', async () => {
  const [s, a] = await pair(), { id, url } = await claimed(s, a, 'come'), ask = { place: '창신역', area: '노원구', estimate: 20000, attending: true }
  await upload(s, id); await s(`${url}/receipt`, paper('app')); await a(`${url}/sent`); await s(`${url}/confirm`); assert.equal(await s('POST /api/leave'), null)
  const back = await joinAs('s1', 'student')
  assert.equal(await back('POST /api/requests', { ...ask, way: 'come' }), 'ALREADY_REQUESTED'); assert.ok((await back('POST /api/requests', { ...ask, way: 'home' })).id)
})

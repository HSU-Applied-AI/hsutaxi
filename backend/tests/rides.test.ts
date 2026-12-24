import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { joinAs, op, resetTable, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const ride = (o = {}) => ({ way: 'home', area: '노원구', meet: '한성대 정문', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000, ...o })
const students = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`s${i}`, 'student')))

test('예상 요금은 1천 원부터 100만 원까지', async () => {
  const [s] = await students(1)
  for (const fare of [999, 1_000_001, 1500.5, '24000', undefined]) assert.equal(await s!('POST /api/rides', ride({ fare })), 'BAD_INPUT')
  await s!('POST /api/rides', ride()); assert.equal((await s!('GET /api/rides'))[0].fare, 24000)
})

test('방장이 나가면 남은 사람이 방장이 되고, 혼자 남아 나가면 방이 없어진다', async () => {
  const [h, m] = await students(2), { id } = await h!('POST /api/rides', ride())
  await m!(`POST /api/rides/${id}/join`); assert.equal(await h!(`POST /api/rides/${id}/leave`), null)
  const [r] = await m!('GET /api/rides'); assert.deepEqual([r.host, r.people], [true, 1])
  assert.equal(await h!(`POST /api/rides/${id}/close`), 'NOT_FOUND')
  await m!(`POST /api/rides/${id}/leave`); assert.equal(await get(`RIDE#${id}`), undefined)
})

test('모두 한꺼번에 나가고 들어와도 방장은 늘 방 안에 있고 인원이 맞는다', async () => {
  for (let n = 0; n < 8; n++) {
    await resetTable(); await op('PUT /api/admin/settings', window)
    const S = await students(6), { id } = await S[0]!('POST /api/rides', ride())
    await Promise.all(S.slice(1, 4).map((s) => s(`POST /api/rides/${id}/join`)))
    const got = await Promise.all([...S.slice(0, 3).map((s) => s(`POST /api/rides/${id}/leave`)), ...S.slice(4).map((s) => s(`POST /api/rides/${id}/join`))])
    assert.ok(got.every((g) => [null, 'RIDE_FULL', 'RIDE_GONE'].includes(g)), got.join())
    const r = (await get<any>(`RIDE#${id}`))!
    assert.equal(r.people, r.members.size); assert.ok(r.members.has(r.hostId)); assert.ok(r.people <= 4)
  }
})

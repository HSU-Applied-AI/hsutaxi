import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { beforeEach } from 'node:test'
import { joinAs, op, resetTable, window } from './setup.ts'
const { PLACES, WAYS } = await import('../src/config.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }

test('학교 쪽 장소는 정한 곳만 받고, 선배와 본인에게 어느 길인지 보인다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  for (const way of WAYS) for (const place of [undefined, null, '', '혜화역', '한성대 정문 ', '강남역', ['창신역'], { S: '창신역' }]) assert.equal(await s('POST /api/requests', { ...ask, way, place }), 'BAD_INPUT', JSON.stringify([way, place]))
  for (const way of [undefined, null, '', 'both', ['come']]) assert.equal(await s('POST /api/requests', { ...ask, way }), 'BAD_INPUT', JSON.stringify(way))
  assert.deepEqual(await a('GET /api/requests'), [])
  const { id } = await s('POST /api/requests', { ...ask, way: 'come' }), [row] = await a('GET /api/requests')
  assert.deepEqual([row.way, row.place, row.area], ['come', '창신역', '노원구']); await a(`POST /api/requests/${id}/claim`)
  for (const x of [s, a]) { const [r] = (await x('GET /api/me')).requests; assert.deepEqual([r.way, r.place], ['come', '창신역']) }
})

test('오는 길과 가는 길을 따로, 길마다 한 번씩 요청한다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const made = await Promise.all([...WAYS, ...WAYS, ...WAYS].map((way) => s('POST /api/requests', { ...ask, way })))
  assert.equal(made.filter((r) => r.id).length, 2); assert.ok(made.every((r) => r.id || r === 'ALREADY_REQUESTED'), JSON.stringify(made))
  const rows = (await s('GET /api/me')).requests; assert.deepEqual(rows.map((r: any) => r.way).sort(), ['come', 'home'])
  const come = rows.find((r: any) => r.way === 'come').id; await s(`POST /api/requests/${come}/cancel`)
  assert.deepEqual((await s('GET /api/me')).requests.map((r: any) => r.way), ['home']); assert.ok((await s('POST /api/requests', { ...ask, way: 'come' })).id) // 취소한 길만 다시 올릴 수 있다
  for (const r of await a('GET /api/requests')) assert.equal(await a(`POST /api/requests/${r.id}/claim`), null) // 한 선배가 둘 다 맡아도 된다
  assert.equal((await op('GET /api/admin')).used, 40000)
})

test('목록에 있는 곳은 두 길 모두 고를 수 있다', async () => {
  for (const [i, place] of PLACES.entries()) for (const way of WAYS) assert.ok((await (await joinAs(`${way}${i}`, 'student'))('POST /api/requests', { ...ask, way, place })).id, way + place)
})

test('같이 타기: 집으로 갈 때는 정한 곳에서만, 학교로 올 때는 어디서든 만난다', async () => {
  const s = await joinAs('s1', 'student'), z = await joinAs('s2', 'student'), ride = { way: 'home', area: '노원구', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 }
  for (const meet of [undefined, '혜화역', '정문 앞', '창신역까지 아무 데나', '강남역 창신역']) assert.equal(await s('POST /api/rides', { ...ride, meet }), 'BAD_INPUT', String(meet))
  assert.equal(await s('POST /api/rides', { ...ride, way: undefined, meet: '창신역' }), 'BAD_INPUT'); assert.equal(await s('POST /api/rides', { ...ride, way: 'come', meet: '역' }), 'BAD_INPUT')
  await s('POST /api/rides', { ...ride, meet: '한성대입구역 2번 출구' }); await z('POST /api/rides', { ...ride, way: 'come', meet: '노원역 3번 출구' })
  assert.deepEqual((await s('GET /api/rides')).map((r: any) => [r.way, r.meet]).sort(), [['come', '노원역 3번 출구'], ['home', '한성대입구역 2번 출구']])
})

test('화면과 서버의 장소 목록이 같다', () => {
  const front = /export const PLACES = \[([^\]]+)\]/.exec(readFileSync(new URL('../../frontend/src/config.ts', import.meta.url), 'utf8'))![1]!
  assert.deepEqual([...front.matchAll(/'([^']+)'/g)].map((m) => m[1]), [...PLACES])
})

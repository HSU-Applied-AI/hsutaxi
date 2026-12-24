import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { beforeEach } from 'node:test'
import { joinAs, op, resetTable, window } from './setup.ts'
const { STARTS } = await import('../src/config.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const ask = { area: '노원구', estimate: 20000, attending: true }

test('정한 곳에서 탄 요청만 받고, 선배와 본인에게 타는 곳이 보인다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  for (const start of [undefined, null, '', '혜화역', '한성대 정문 ', '강남역', ['창신역'], { S: '창신역' }]) assert.equal(await s('POST /api/requests', { ...ask, start }), 'BAD_INPUT', JSON.stringify(start))
  assert.deepEqual(await a('GET /api/requests'), [])
  const { id } = await s('POST /api/requests', { ...ask, start: '창신역' })
  assert.equal((await a('GET /api/requests'))[0].start, '창신역'); await a(`POST /api/requests/${id}/claim`)
  for (const x of [s, a]) assert.equal((await x('GET /api/me')).requests[0].start, '창신역')
})

test('목록에 있는 곳은 모두 고를 수 있다', async () => {
  for (const [i, start] of STARTS.entries()) assert.ok((await (await joinAs(`s${i}`, 'student'))('POST /api/requests', { ...ask, start })).id, start)
})

test('같이 타기도 정한 곳에서만 만난다', async () => {
  const s = await joinAs('s1', 'student'), ride = { area: '노원구', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 }
  for (const meet of [undefined, '혜화역', '정문 앞', '창신역까지 아무 데나', '강남역 창신역']) assert.equal(await s('POST /api/rides', { ...ride, meet }), 'BAD_INPUT', String(meet))
  await s('POST /api/rides', { ...ride, meet: '한성대입구역 2번 출구' }); assert.equal((await s('GET /api/rides'))[0].meet, '한성대입구역 2번 출구')
})

test('화면과 서버의 타는 곳 목록이 같다', () => {
  const front = /export const STARTS = \[([^\]]+)\]/.exec(readFileSync(new URL('../../frontend/src/config.ts', import.meta.url), 'utf8'))![1]!
  assert.deepEqual([...front.matchAll(/'([^']+)'/g)].map((m) => m[1]), [...STARTS])
})

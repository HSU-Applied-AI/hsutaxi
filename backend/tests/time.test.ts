import assert from 'node:assert/strict'
import test from 'node:test'
import { joinAs, op, resetTable, window } from './setup.ts'

test('다섯 자리 연도나 음수 연도로 시각 검사를 넘을 수 없고, 실패한 뒤에도 합승 방을 만들 수 있다', async () => {
  await resetTable(); assert.equal(await op('PUT /api/admin/settings', window), null)
  const me = await joinAs('a', 'student'), ride = { way: 'home', area: '노원구', meet: '한성대 정문', who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 10000 }
  for (const departAt of ['+010000-01-01T00:00:00.000Z', '-000001-01-01T00:00:00.000Z', '1969-12-31T00:00:00Z', 'x', 1, null]) assert.equal(await me('POST /api/rides', { ...ride, departAt }), 'BAD_TIME')
  assert.equal(await op('PUT /api/admin/settings', { openAt: '+010000-01-01T00:00:00.000Z' }), 'BAD_TIME')
  assert.ok((await me('POST /api/rides', { ...ride, departAt: new Date(Date.now() + 3600e3).toISOString() })).id)
})

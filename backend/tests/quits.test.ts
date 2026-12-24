import assert from 'node:assert/strict'
import test from 'node:test'
import { joinAs, op, resetTable, upload, window } from './setup.ts'

test('영수증과 계좌를 보고 끊기를 되풀이하면 더 맡지 못하고, 탈퇴했다 와도 이어진다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const x = await joinAs('x', 'alumni', false), urls: string[] = []
  for (let i = 0; i < 4; i++) {
    const s = await joinAs(`s${i}`, 'student'), h = await joinAs(`h${i}`, 'alumni')
    const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }), url = `POST /api/requests/${id}`
    await h(`${url}/claim`); await upload(s, id); assert.equal(await s(`${url}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123456789012', holder: '홍길동' }), null)
    assert.equal(await h(`${url}/release`), null); urls.push(url)
  }
  assert.equal(await x(`${urls[0]}/claim`), null); assert.equal(await x(`${urls[0]}/release`), null)
  assert.equal(await x(`${urls[0]}/claim`), 'ALREADY_TAKEN') // 본 영수증은 다시 못 맡는다
  assert.equal(await x('POST /api/leave'), null); await joinAs('x', 'alumni', false)
  for (const url of urls.slice(1, 3)) { assert.equal(await x(`${url}/claim`), null); assert.equal(await x(`${url}/release`), null) }
  assert.equal(await x(`${urls[3]}/claim`), 'TOO_MANY_QUITS'); assert.equal(await x('POST /api/offer', { max: 30000, count: 1 }), 'TOO_MANY_QUITS')
})

test('영수증이 올라오기 전에 끊은 것은 세지 않는다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s', 'student'), x = await joinAs('x', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }), url = `POST /api/requests/${id}`
  for (let i = 0; i < 5; i++) { assert.equal(await x(`${url}/claim`), null); assert.equal(await x(`${url}/release`), null) }
})

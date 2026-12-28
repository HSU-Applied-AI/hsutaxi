import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { as, joinAs, op, resetTable, upload, window } from './setup.ts'
const { db, get } = await import('../src/db.ts')
const { HARD } = await import('../src/config.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
type Me = Awaited<ReturnType<typeof joinAs>>
const ask = (estimate = 20000) => ({ way: 'home', place: '창신역', area: '노원구', estimate, attending: true })
const students = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`s${i}`, 'student')))
const alumni = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`a${i}`, 'alumni')))
const me = (m: Me) => m('GET /api/me')
const status = async (s: Me) => (await me(s)).requests[0].status
const user = async (id: string) => (await get<any>(`USER#${id}`))!

test('미리 올려 두면 금액이 맞는 새 요청과 바로 이어지고, 다 쓰면 내려간다', async () => {
  const [x, y, z] = await students(3), [a] = await alumni(1)
  assert.equal(await a!('POST /api/offer', { max: 20000, count: 2 }), null); assert.deepEqual((await me(a!)).offer, { max: 20000, left: 2 }); assert.equal((await as(null)('GET /api/state')).offers, 1)
  await x!('POST /api/requests', ask(20001)); assert.equal(await status(x!), 'open')
  await y!('POST /api/requests', ask(20000)); assert.equal(await status(y!), 'claimed'); assert.deepEqual((await me(a!)).offer, { max: 20000, left: 1 })
  await z!('POST /api/requests', ask(5000)); assert.equal(await status(z!), 'claimed'); assert.equal((await me(a!)).offer, null); assert.equal((await op('GET /api/admin')).used, 25000)
})

test('올리는 순간 기다리던 후배와 오래된 순서로 이어지고, 먼저 올린 선배부터 쓴다', async () => {
  const [x, y, z] = await students(3), [a, b] = await alumni(2)
  await x!('POST /api/requests', ask()); await y!('POST /api/requests', ask()); await a!('POST /api/offer', { max: 30000, count: 1 })
  assert.deepEqual([await status(x!), await status(y!)], ['claimed', 'open'])
  await y!(`POST /api/requests/${(await me(y!)).requests[0].id}/cancel`); await b!('POST /api/offer', { max: 30000, count: 1 }); await a!('POST /api/offer', { max: 30000, count: 2 })
  await z!('POST /api/requests', ask()); assert.equal((await user('a1')).claims.size, 1)
})

test('남은 사람이 한 명인데 여럿이 동시에 요청해도 한 명만 이어진다', async () => {
  const S = await students(8), [a] = await alumni(1); await a!('POST /api/offer', { max: 30000, count: 1 })
  await Promise.all(S.map((s) => s('POST /api/requests', ask())))
  assert.equal((await Promise.all(S.map(status))).filter((x) => x === 'claimed').length, 1); assert.equal((await user('a0')).unsent, 1); assert.equal((await op('GET /api/admin')).used, 20000)
})

test('미리 돕기도 전체 한도, 정한 사람 수, 일시정지를 지킨다', async () => {
  const S = await students(5), [a, b] = await alumni(2)
  await op('PUT /api/admin/settings', { totalCap: 40000 }); await Promise.all([a, b].map((x) => x!('POST /api/offer', { max: 30000, count: 3 })))
  await Promise.all(S.map((s) => s('POST /api/requests', ask()))); await Promise.all(S.map(me)); assert.equal((await op('GET /api/admin')).used, 40000)
  await op('PUT /api/admin/settings', { totalCap: 5000000, paused: true }); await Promise.all(S.map(me)); assert.equal((await op('GET /api/admin')).used, 40000)
  assert.equal(await a!('POST /api/offer', { max: 10000, count: 1 }), 'PAUSED')
  await op('PUT /api/admin/settings', { paused: false }); await Promise.all(S.map(me)) // 다시 열면 화면을 보는 것만으로 이어진다
  assert.equal((await op('GET /api/admin')).used, 100000); for (const i of ['a0', 'a1']) assert.ok((await user(i)).unsent <= 3)
})

test('미리 돕기는 몇 명이든 약속할 수 있고, 이미 여럿을 맡았어도 더 올릴 수 있다. 이상한 값은 거절한다', async () => {
  const S = await students(14), [a] = await alumni(1)
  for (const [max, count, why] of [[999, 1, 'OVER_LIMIT'], [30001, 1, 'OVER_LIMIT'], ['20000', 1, 'OVER_LIMIT'], [20000, 0, 'BAD_INPUT'], [30000, HARD.totalCap / 30000 + 1, 'BAD_INPUT'], [20000, 1.5, 'BAD_INPUT'], [20000, '3', 'BAD_INPUT']]) assert.equal(await a!('POST /api/offer', { max, count }), why)
  assert.equal(await S[0]!('POST /api/offer', { max: 20000, count: 1 }), 'WRONG_ROLE')
  for (const s of S.slice(0, 11)) await s('POST /api/requests', ask()); assert.equal(await a!('POST /api/offer', { max: 30000, count: 12 }), null)
  assert.equal((await user('a0')).unsent, 11); await S[11]!('POST /api/requests', ask()); await S[12]!('POST /api/requests', ask()); assert.equal((await user('a0')).unsent, 12); assert.equal(await status(S[12]!), 'open') // 약속한 만큼만
  assert.equal(await a!('POST /api/offer', { max: 30000, count: HARD.totalCap / 30000 }), null); assert.equal((await user('a0')).unsent, 13); await S[13]!('POST /api/requests', ask()); assert.equal((await user('a0')).unsent, 14)
})

test('두 번 눌러도 약속한 사람 수보다 많이 이어지지 않고, 끄면 더 이어지지 않는다', async () => {
  const S = await students(4), [a] = await alumni(1); await Promise.all(S.slice(0, 3).map((s) => s('POST /api/requests', ask())))
  await Promise.all([1, 2, 3].map(() => a!('POST /api/offer', { max: 30000, count: 1 }))); await a!('POST /api/offer', { max: 30000, count: 1 })
  assert.equal((await user('a0')).unsent, 1)
  await op('PUT /api/admin/settings', { totalCap: 20000 }); await a!('POST /api/offer', { max: 30000, count: 2 }); assert.equal(await a!('POST /api/offer/cancel'), null); assert.equal(await a!('POST /api/offer/cancel'), null)
  await op('PUT /api/admin/settings', { totalCap: 5000000 }); await S[3]!('POST /api/requests', ask()); assert.equal((await user('a0')).unsent, 1)
})

test('그만 맡은 후배와 저절로 다시 이어지지 않는다. 직접 맡을 수는 있다', async () => {
  const [s] = await students(1), [a] = await alumni(1); await a!('POST /api/offer', { max: 30000, count: 2 })
  const { id } = await s!('POST /api/requests', ask()); await a!(`POST /api/requests/${id}/release`); await me(a!); assert.equal(await status(s!), 'open')
  assert.equal(await a!(`POST /api/requests/${id}/claim`), null)
})

test('잇다가 서버 오류가 나도 요청은 올라가고, 다음에 화면을 볼 때 이어진다', async () => {
  const [s] = await students(1), [a] = await alumni(1); await a!('POST /api/offer', { max: 30000, count: 1 })
  const real = db.send.bind(db) as (c: any) => Promise<any>; let n = 0
  mock.method(console, 'error', () => {}); mock.method(db, 'send', async (c: any) => { if (c instanceof TransactWriteCommand && ++n === 2) throw new Error('끊김'); return real(c) })
  assert.ok((await s!('POST /api/requests', ask())).id); assert.equal((await user('a0')).unsent, 0); assert.equal(await status(s!), 'claimed')
})

test('막힌 선배의 도움은 내려간다', async () => {
  const [s, z] = await students(2), [a] = await alumni(1); await a!('POST /api/offer', { max: 30000, count: 3 })
  const { id } = await s!('POST /api/requests', ask()); await s!('POST /api/reports', { target: 'request', id, reason: '이상해요' })
  const [r] = (await op('GET /api/admin')).reports; await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' })
  await z!('POST /api/requests', ask()); assert.deepEqual([await status(s!), await status(z!)], ['open', 'open']); assert.equal(await get('OFFER#a0'), undefined)
})

test('영수증 마감이 지나면 안 올린 연결만 풀린다', async () => {
  const [x, y] = await students(2), [a] = await alumni(1), ids: string[] = []
  for (const s of [x!, y!]) { const { id } = await s('POST /api/requests', ask()); await a!(`POST /api/requests/${id}/claim`); ids.push(id) }
  await upload(y!, ids[1]!); await y!(`POST /api/requests/${ids[1]}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '12345678', holder: '홍길동' })
  const h = (n: number) => new Date(Date.now() + n * 3600e3).toISOString(); await op('PUT /api/admin/settings', { openAt: h(-9), closeAt: h(-2), proofCloseAt: h(-1) })
  await Promise.all([me(a!), me(x!), me(a!)]); assert.deepEqual([await status(x!), await status(y!)], ['open', 'receipt']); assert.equal((await op('GET /api/admin')).used, 18000); assert.equal((await user('a0')).unsent, 1)
})

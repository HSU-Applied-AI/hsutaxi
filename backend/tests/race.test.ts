import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { agreed, as, joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { db, get, list } = await import('../src/db.ts')
const { MAX_UNSENT_CLAIMS } = await import('../src/config.ts')

beforeEach(async () => { mock.restoreAll(); await resetTable(); assert.equal(await op('PUT /api/admin/settings', window), null) })
type Me = Awaited<ReturnType<typeof joinAs>>
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }
const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }
const hours = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()
const ride = () => ({ way: 'home', area: '노원구', meet: '한성대 정문', departAt: hours(1), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 })
const students = (n: number, p = 's') => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`${p}${i}`, 'student')))
const alumni = (n: number) => Promise.all(Array.from({ length: n }, (_, i) => joinAs(`a${i}`, 'alumni')))
const request = async (s: Me) => (await s('POST /api/requests', ask)).id as string
const receipt = async (s: Me, id: string) => { await upload(s, id); return s(`POST /api/requests/${id}/receipt`, paper) }
const real = db.send.bind(db) as (c: any) => Promise<any>

/** 읽고 나서 쓰기 직전에 다른 사람이 끼어드는 상황을 만든다. */
function cutIn(fn: () => Promise<unknown>) {
  let armed = true
  mock.method(db, 'send', async (c: any) => { if (armed && c instanceof TransactWriteCommand) { armed = false; await fn() } return real(c) })
}

/** 저장된 기록끼리 앞뒤가 맞는지 처음부터 다시 세어 본다. */
async function audit(S: number, A: number) {
  const users = await Promise.all([...Array.from({ length: S }, (_, i) => `s${i}`), ...Array.from({ length: A }, (_, i) => `a${i}`)].map((i) => get<any>(`USER#${i}`)))
  const ids = new Set(users.flatMap((u) => [u.homeReq, u.comeReq, ...(u.claims ?? [])]).filter(Boolean)), rows = await Promise.all([...ids].map((i) => get<any>(`REQ#${i}`)))
  const held = rows.filter((r) => r.sponsorId), done = rows.filter((r) => r.status === 'done'), sentAll = rows.filter((r) => r.status === 'sent' || r.status === 'done'), cost = (r: any) => r.amount ?? r.estimate, sum = (l: any[]) => l.reduce((n, r) => n + cost(r), 0)
  const s = await get<any>('SETTINGS')
  assert.deepEqual({ used: s.used, linked: s.linked, sentCount: s.sentCount ?? 0, sentSum: s.sentSum ?? 0, done: s.done, doneSum: s.doneSum }, { used: sum(held), linked: held.length, sentCount: sentAll.length, sentSum: sum(sentAll), done: done.length, doneSum: sum(done) })
  assert.ok(s.used <= s.totalCap)
  for (const u of users) {
    const mine = held.filter((r) => r.sponsorId === u.id)
    assert.deepEqual([...(u.claims ?? [])].sort(), mine.map((r) => r.id).sort()); assert.equal(u.unsent, mine.filter((r) => ['claimed', 'receipt'].includes(r.status)).length); assert.ok(u.unsent <= MAX_UNSENT_CLAIMS)
    for (const [way, id] of [['home', u.homeReq], ['come', u.comeReq]]) if (id) { const r = rows.find((x) => x.id === id); assert.deepEqual([r.studentId, r.way], [u.id, way]) }
  }
  for (const r of rows) { assert.equal(r.listKey, r.status === 'open' ? 'OPEN' : r.status === 'sent' ? 'SENT' : undefined); assert.equal(!!r.sponsorId, !['open', 'cancelled'].includes(r.status)); const pay = await get(`PAY#${r.id}`); if (['done', 'cancelled'].includes(r.status)) assert.equal(pay, undefined); if (['receipt', 'sent'].includes(r.status)) assert.ok(pay) }
}

test('맡는 순간 운영자가 멈추면 한도가 찼다고 하지 않고 멈췄다고 알린다', async () => {
  const [s] = await students(1), [a] = await alumni(1), id = await request(s!)
  cutIn(() => op('PUT /api/admin/settings', { ...window, paused: true }))
  assert.equal(await a!(`POST /api/requests/${id}/claim`), 'PAUSED')
})

test('맡는 순간 운영자가 전체 한도를 바꿔도, 자리가 있으면 맡아진다', async () => {
  const [s] = await students(1), [a] = await alumni(1), id = await request(s!)
  cutIn(() => op('PUT /api/admin/settings', { ...window, totalCap: 6_000_000 }))
  assert.equal(await a!(`POST /api/requests/${id}/claim`), null); await audit(1, 1)
})

test('들어가는 순간 방이 닫히면 다 찼다고 하지 않고 없어졌다고 알린다', async () => {
  const [h, m] = await students(2), { id } = await h!('POST /api/rides', ride())
  cutIn(() => h!(`POST /api/rides/${id}/leave`))
  assert.equal(await m!(`POST /api/rides/${id}/join`), 'RIDE_GONE')
})

test('같은 버튼을 두 번 눌러도 한 번 누른 것과 같다', async () => {
  const [s, z] = await students(2), [a, b] = await alumni(2)
  const twice = async (me: Me, route: string, body?: object) => assert.deepEqual([...(await Promise.all([me(route, body), me(route, body)])), await me(route, body)], [null, null, null], route)
  await twice(as('n1'), 'POST /api/profile', { role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1', agreed })
  const gone = await request(s!); await twice(s!, `POST /api/requests/${gone}/cancel`)
  const id = await request(s!)
  await twice(a!, `POST /api/requests/${id}/claim`); await twice(a!, `POST /api/requests/${id}/release`); await twice(a!, `POST /api/requests/${id}/claim`)
  await upload(s!, id); await twice(s!, `POST /api/requests/${id}/receipt`, paper)
  assert.equal(await s!(`POST /api/requests/${id}/receipt`, { ...paper, account: '99999999999' }), 'CHANGED') // 다른 내용이면 덮지 않는다
  await poke(`REQ#${id}`, 'receiptAt', hours(-13)); await twice(s!, `POST /api/requests/${id}/rematch`)
  await twice(b!, `POST /api/requests/${id}/claim`); await twice(b!, `POST /api/requests/${id}/sent`); await twice(s!, `POST /api/requests/${id}/confirm`, { thanks: '고맙습니다' })
  await audit(2, 2)
  const r = (await s!('POST /api/rides', ride())).id
  await twice(z!, `POST /api/rides/${r}/join`); assert.equal((await z!('GET /api/rides'))[0].people, 2)
  await twice(z!, `POST /api/rides/${r}/leave`); assert.equal((await z!('GET /api/rides'))[0].people, 1)
})

test('저장은 됐는데 응답이 끊겨도, 다시 누르면 성공으로 이어진다', async () => {
  const [s] = await students(1), [a] = await alumni(1), id = await request(s!)
  let cut = true
  mock.method(console, 'error', () => {})
  mock.method(db, 'send', async (c: any) => { const out = await real(c); if (cut && c instanceof TransactWriteCommand) { cut = false; throw Object.assign(new Error(), { name: 'TimeoutError' }) } return out })
  assert.equal(await a!(`POST /api/requests/${id}/claim`), 'SERVER'); assert.equal(await a!(`POST /api/requests/${id}/claim`), null); await audit(1, 1)
})

test('여럿이 쓰는 중이라 저장이 부딪쳐도 운영자의 멈춤은 먹힌다', async () => {
  let clash = 3
  mock.method(db, 'send', async (c: any) => {
    if (clash > 0 && c instanceof UpdateCommand) { clash--; throw Object.assign(new Error(), { name: 'TransactionConflictException' }) }
    if (clash > 0 && c instanceof TransactWriteCommand) { clash--; throw Object.assign(new Error(), { name: 'TransactionCanceledException', CancellationReasons: [{ Code: 'TransactionConflict' }] }) }
    return real(c)
  })
  assert.equal(await op('PUT /api/admin/settings', { ...window, paused: true }), null); assert.equal((await as(null)('GET /api/state')).paused, true)
})

test('운영자 설정: 보낸 칸만 바꾸고, 낡은 화면에서 저장하면 덮어쓰지 않는다', async () => {
  const { rev } = await op('GET /api/admin')
  assert.equal(await op('PUT /api/admin/settings', { paused: true }), null)
  const s = await op('GET /api/admin'); assert.deepEqual([s.paused, s.perPerson, s.closeAt], [true, 30000, window.closeAt])
  assert.equal(await op('PUT /api/admin/settings', { ...window, paused: false, rev }), 'CHANGED'); assert.equal((await op('GET /api/admin')).paused, true)
  assert.equal(await op('PUT /api/admin/settings', { openAt: hours(20) }), 'BAD_TIME') // 안 보낸 칸과도 앞뒤가 맞아야 한다
  await Promise.all([op('PUT /api/admin/settings', { perPerson: 20000 }), op('PUT /api/admin/settings', { totalCap: 300000 })])
  const t = await op('GET /api/admin'); assert.deepEqual([t.perPerson, t.totalCap], [20000, 300000])
})

test('선배를 막으면 맡고 있던 후배가 모두 풀리고, 막힌 선배는 계좌를 볼 수 없다', async () => {
  const S = await students(3), [a, b] = await alumni(2), ids: string[] = []
  for (const s of S) { const id = await request(s); await a!(`POST /api/requests/${id}/claim`); await receipt(s, id); ids.push(id) }
  await a!(`POST /api/requests/${ids[2]}/sent`)
  await S[0]!('POST /api/reports', { target: 'request', id: ids[0], reason: '이상한 연락이 와요' })
  const [r] = (await op('GET /api/admin')).reports; assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' }), null)
  assert.deepEqual(await Promise.all(ids.map(async (i) => (await get<any>(`REQ#${i}`)).status)), ['open', 'open', 'sent']) // 보냈다고 한 것은 그대로
  assert.ok(!JSON.stringify(await a!('GET /api/me')).includes('123456789012'))
  assert.equal(await b!(`POST /api/requests/${ids[1]}/claim`), null); await audit(3, 2)
})

test('학생을 막으면 신고된 글이 아니어도 요청과 방에서 모두 빠진다', async () => {
  const [s, z, h] = await students(3), [a] = await alumni(1), id = await request(s!)
  await a!(`POST /api/requests/${id}/claim`)
  const mine = (await s!('POST /api/rides', ride())).id; await z!(`POST /api/rides/${mine}/join`)
  await z!('POST /api/reports', { target: 'ride', id: mine, reason: '방 설명이 이상해요' })
  let [r] = (await op('GET /api/admin')).reports; assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' }), null)
  assert.equal((await get<any>(`REQ#${id}`)).status, 'cancelled'); assert.equal(await get(`RIDE#${mine}`), undefined); await audit(3, 1)
  const other = (await h!('POST /api/rides', ride())).id, zid = await request(z!); await z!(`POST /api/rides/${other}/join`)
  await a!('POST /api/reports', { target: 'request', id: zid, reason: '요청 내용이 이상해요' });
  [r] = (await op('GET /api/admin')).reports; await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' })
  assert.equal((await get<any>(`RIDE#${other}`)).people, 1)
})

test('운영자 둘이 같은 신고를 다르게 처리하면 나중 것은 막힌다', async () => {
  const [s] = await students(1), [a] = await alumni(1), id = await request(s!)
  await a!('POST /api/reports', { target: 'request', id, reason: '요청이 이상해요' })
  const [r] = (await op('GET /api/admin')).reports
  assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }), null); assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'skip' }), null)
  assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' }), 'CHANGED'); assert.equal((await s!('GET /api/me')).profile.banned, false)
})

test('마감 뒤에는 새 선배를 구할 수 없으니 지금 선배와 끊지 않는다', async () => {
  const [s] = await students(1), [a] = await alumni(1), id = await request(s!)
  await a!(`POST /api/requests/${id}/claim`); await receipt(s!, id); await poke(`REQ#${id}`, 'receiptAt', hours(-13))
  await op('PUT /api/admin/settings', { ...window, openAt: hours(-9), closeAt: hours(-2), proofCloseAt: hours(-1) })
  assert.equal((await s!('GET /api/me')).requests[0].canRematch, false); assert.equal(await s!(`POST /api/requests/${id}/rematch`), 'CLOSED')
  assert.equal(await a!(`POST /api/requests/${id}/sent`), null); assert.equal(await s!(`POST /api/requests/${id}/confirm`), null) // 송금과 확인은 마감 뒤에도 된다
})

test('여럿이 아무 버튼이나 마구 눌러도 금액과 건수가 맞는다', async () => {
  await op('PUT /api/admin/settings', { ...window, totalCap: 160000 })
  const S = await students(12), A = await alumni(6), pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)]!, seen = new Set<string>()
  const say = (r: unknown) => { if (typeof r === 'string') seen.add(r) }
  const student = async (s: Me) => {
    const way = pick(['home', 'come']), r = (await s('GET /api/me')).requests.find((x: any) => x.way === way)
    if (!r) return say(await s('POST /api/requests', { ...ask, way }))
    if (r.status === 'claimed') return say(Math.random() < 0.3 ? await s(`POST /api/requests/${r.id}/cancel`) : await receipt(s, r.id))
    if (r.status === 'receipt' && Math.random() < 0.3) { await poke(`REQ#${r.id}`, 'receiptAt', hours(-13)); return say(await s(`POST /api/requests/${r.id}/rematch`)) }
    if (r.status === 'sent') return say(await s(`POST /api/requests/${r.id}/confirm`))
  }
  const helper = async (a: Me) => {
    const mine = (await a('GET /api/me')).requests.filter((r: any) => ['claimed', 'receipt'].includes(r.status)), open = await a('GET /api/requests')
    if (mine.length && Math.random() < 0.5) { const r = pick<any>(mine); return say(await a(`POST /api/requests/${r.id}/${r.status === 'receipt' && Math.random() < 0.7 ? 'sent' : 'release'}`)) }
    if (open.length) say(await a(`POST /api/requests/${pick<any>(open).id}/claim`))
  }
  for (let i = 0; i < 25; i++) await Promise.all([...S, ...S].map(student).concat([...A, ...A, ...A].map(helper)))
  for (const bad of ['SERVER', 'BUSY', 'BAD_INPUT']) assert.ok(!seen.has(bad), [...seen].join())
  await audit(12, 6); assert.equal((await list('OPEN')).length, (await as(null)('GET /api/state')).waiting)
})

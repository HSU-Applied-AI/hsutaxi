import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { SignJWT, generateKeyPair } from 'jose'
import { agreed, as, joinAs, op, poke, resetTable, upload, window } from './setup.ts'
const { get } = await import('../src/db.ts')
const { verifyGoogle } = await import('../src/auth.ts')

beforeEach(async () => { await resetTable(); assert.equal(await op('PUT /api/admin/settings', window), null) })
const ask = (estimate = 20000) => ({ way: 'home', place: '창신역', area: '노원구', estimate, attending: true })
const paper = (over = {}) => ({ kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동', ...over })
type Me = Awaited<ReturnType<typeof joinAs>>
const first = async (me: Me) => (await me('GET /api/me')).requests[0]
async function toReceipt(s: Me, a: Me, estimate = 20000) {
  const { id } = await s('POST /api/requests', ask(estimate))
  assert.equal(await a(`POST /api/requests/${id}/claim`), null); await upload(s, id)
  assert.equal(await s(`POST /api/requests/${id}/receipt`, paper()), null)
  return id as string
}

test('처음부터 끝까지, 확인하면 계좌가 지워진다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni', false), other = await joinAs('a2', 'alumni')
  const id = await toReceipt(s, a)
  const seen = await first(a)
  assert.equal(seen.account, '123456789012'); assert.equal(seen.amount, 18000)
  assert.equal((await other('GET /api/me')).requests.length, 0)
  assert.equal(await other(`GET /api/requests/${id}/photo`), 'NOT_FOUND'); assert.match((await a(`GET /api/requests/${id}/photo`)).url, /^signed:/)
  assert.equal(await other(`POST /api/requests/${id}/sent`), 'NOT_FOUND')
  assert.equal(await a(`POST /api/requests/${id}/sent`), null)
  assert.equal(await s(`POST /api/requests/${id}/confirm`, { thanks: '잘 도착했습니다' }), null)
  const row = (await get<any>(`REQ#${id}`))!
  assert.equal(row.status, 'done'); assert.equal(row.account, undefined); assert.equal(row.holder, undefined)
  assert.equal((await first(a)).thanks, '잘 도착했습니다')
  const st = await as(null)('GET /api/state')
  assert.deepEqual([st.waiting, st.linked, st.done, st.doneSum], [0, 1, 1, 18000])
})

test('후원 목록에는 누구인지 알 수 있는 정보가 없다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  await s('POST /api/requests', ask())
  assert.deepEqual(Object.keys((await a('GET /api/requests'))[0]).sort(), ['amount', 'area', 'arrived', 'createdAt', 'id', 'place', 'way'])
})

test('구글 신분증: 학교 소속 값이 있어야 재학생, 위조·만료·다른 앱 것은 거절', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256'), bad = await generateKeyPair('RS256')
  const card = (p: object, key = privateKey, aud = 'test-client', exp = '1h') =>
    new SignJWT({ email: 'x@hansung.ac.kr', email_verified: true, hd: 'hansung.ac.kr', ...p }).setProtectedHeader({ alg: 'RS256' }).setSubject('1').setIssuer('https://accounts.google.com').setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key)
  const v = async (c: string) => verifyGoogle(c, (async () => publicKey) as any)
  assert.equal((await v(await card({}))).school, true)
  assert.equal((await v(await card({ hd: undefined }))).school, false) // 학교 메일을 연락처로 등록한 개인 계정
  assert.equal((await v(await card({ email: 'x@hansung.ac.kr.evil.com', hd: 'hansung.ac.kr.evil.com' }))).school, false)
  for (const c of [card({}, bad.privateKey), card({}, privateKey, 'other-app'), card({}, privateKey, 'test-client', '-1h'), card({ email_verified: false })]) await assert.rejects(v(await c), /LOGIN_REQUIRED/)
})

test('선배의 학번은 맡은 후배에게만 보이고, 연결이 끊기면 사라진다', async () => {
  const p = { role: 'alumni', name: '홍길동', studentNo: '2171234', consent: 'v1', agreed }
  assert.equal(await as('a9')('POST /api/profile', p), 'BAD_INPUT') // 선배는 두 자리만
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni', false), z = await joinAs('s2', 'student')
  assert.equal((await a('GET /api/me')).profile.year, '18'); assert.equal((await s('GET /api/me')).profile.year, undefined)
  const { id } = await s('POST /api/requests', ask())
  await a(`POST /api/requests/${id}/claim`)
  const seen = await first(s)
  assert.equal(seen.sponsorYear, '18')
  assert.ok(!JSON.stringify(seen).includes('홍길동')); assert.equal((await z('GET /api/me')).requests.length, 0)
  await a(`POST /api/requests/${id}/release`)
  const after = await first(s); assert.deepEqual([after.sponsorYear, after.sponsorSchool], [undefined, undefined])
})

test('가입과 역할', async () => {
  const p = { role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1', agreed }
  assert.equal(await as('g', { school: false })('POST /api/profile', p), 'SCHOOL_ACCOUNT_REQUIRED')
  assert.equal(await as('g')('POST /api/requests', ask()), 'PROFILE_REQUIRED'); assert.equal(await as(null)('POST /api/requests', ask()), 'LOGIN_REQUIRED')
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  assert.equal(await a('POST /api/profile', p), 'ALREADY_JOINED')
  assert.equal(await a('POST /api/requests', ask()), 'WRONG_ROLE'); assert.equal(await s('GET /api/requests'), 'WRONG_ROLE'); assert.equal(await a('GET /api/rides'), 'WRONG_ROLE')
})

test('한도와 이상한 값', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  for (const e of [30001, 999, 1500.5, '20000', null]) assert.equal(await s('POST /api/requests', ask(e as number)), 'OVER_LIMIT')
  assert.equal(await s('POST /api/requests', { ...ask(), attending: false }), 'BAD_INPUT')
  assert.equal(await s('POST /api/requests', ask(), 'text/plain'), 'BAD_INPUT')
  const { id } = await s('POST /api/requests', ask())
  assert.equal(await s(`POST /api/requests/${id}/receipt`, paper()), 'CHANGED'); assert.equal(await s(`POST /api/requests/${id}/upload`, { what: 'photo' }), 'CHANGED')
  await a(`POST /api/requests/${id}/claim`)
  assert.equal(await s(`POST /api/requests/${id}/receipt`, paper()), 'NO_PHOTO')
  await upload(s, id)
  assert.equal(await s(`POST /api/requests/${id}/receipt`, paper({ account: '12' })), 'BAD_INPUT')
  assert.equal(await s(`POST /api/requests/${id}/receipt`, paper({ actual: 45000 })), null)
  assert.equal((await first(s)).amount, 20000)
})

test('동시에 눌러도 한 명만 맡는다, 한 학생이 연달아 눌러도 요청은 하나', async () => {
  const s = await joinAs('s1', 'student'), A = await Promise.all(Array.from({ length: 12 }, (_, i) => joinAs(`a${i}`, 'alumni')))
  const made = await Promise.all(Array.from({ length: 8 }, () => s('POST /api/requests', ask())))
  assert.equal(made.filter((m) => m.id).length, 1)
  const id = made.find((m) => m.id).id
  const got = await Promise.all(A.map((a) => a(`POST /api/requests/${id}/claim`)))
  assert.equal(got.filter((g) => g === null).length, 1); assert.ok(got.every((g) => g === null || g === 'ALREADY_TAKEN'), got.join())
  assert.equal((await op('GET /api/admin')).used, 20000)
})

test('여럿이 한꺼번에 맡아도 전체 한도를 넘지 않는다', async () => {
  await op('PUT /api/admin/settings', { ...window, totalCap: 100000 })
  const ids = await Promise.all(Array.from({ length: 10 }, async (_, i) => (await (await joinAs(`s${i}`, 'student'))('POST /api/requests', ask())).id))
  const A = await Promise.all(ids.map((_, i) => joinAs(`a${i}`, 'alumni')))
  const got = await Promise.all(A.map((a, i) => a(`POST /api/requests/${ids[i]}/claim`)))
  assert.ok(got.every((g) => [null, 'TOTAL_FULL', 'BUSY'].includes(g)), got.join())
  const { used, linked } = await op('GET /api/admin')
  assert.ok(used <= 100000); assert.equal(used, got.filter((g) => g === null).length * 20000); assert.equal(linked * 20000, used)
})

test('한 선배가 안 보낸 채 몇 건이든 맡고, 보낸 만큼 남은 건수가 줄어든다', async () => {
  const a = await joinAs('a1', 'alumni'), S = await Promise.all(Array.from({ length: 25 }, (_, i) => joinAs(`s${i}`, 'student'))), ids: string[] = []
  for (const s of S) ids.push((await s('POST /api/requests', ask())).id)
  for (const id of ids) assert.equal(await a(`POST /api/requests/${id}/claim`), null)
  assert.equal((await a('GET /api/me')).requests.length, 25); assert.equal((await op('GET /api/admin')).used, 500000)
  await a(`POST /api/requests/${ids[0]}/release`); assert.equal((await op('GET /api/admin')).used, 480000); assert.equal((await a('GET /api/me')).requests.length, 24)
})

test('취소와 다른 선배 찾기', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  const c = (await s('POST /api/requests', ask())).id
  assert.equal(await s('POST /api/requests', ask()), 'ALREADY_REQUESTED')
  await a(`POST /api/requests/${c}/claim`); assert.equal(await s(`POST /api/requests/${c}/cancel`), null)
  assert.equal((await op('GET /api/admin')).used, 0)
  const id = await toReceipt(s, a)
  assert.equal(await s(`POST /api/requests/${id}/rematch`), 'CHANGED')
  await poke(`REQ#${id}`, 'receiptAt', new Date(Date.now() - 179 * 60e3).toISOString()); assert.equal(await s(`POST /api/requests/${id}/rematch`), 'CHANGED')
  await poke(`REQ#${id}`, 'receiptAt', new Date(Date.now() - 181 * 60e3).toISOString())
  assert.equal((await first(s)).canRematch, true); assert.equal(await s(`POST /api/requests/${id}/rematch`), null)
  assert.equal((await a('GET /api/me')).requests.length, 0); assert.equal(await a(`GET /api/requests/${id}/photo`), 'NOT_FOUND')
  assert.equal((await b('GET /api/requests'))[0].arrived, true)
  await b(`POST /api/requests/${id}/claim`); assert.equal((await first(b)).status, 'receipt')
  assert.equal((await op('GET /api/admin')).used, 18000)
})

test('합승: 네 명까지(동시에 눌러도), 한 방만, 대화방 주소는 들어온 사람만', async () => {
  const S = await Promise.all(Array.from({ length: 8 }, (_, i) => joinAs(`s${i}`, 'student')))
  const ride = { way: 'home', area: '노원구', meet: '한성대 정문', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 }
  for (const chat of ['https://open.kakao.com.evil.com/o/a', 'javascript:alert(1)', 'http://open.kakao.com/o/a']) assert.equal(await S[0]!('POST /api/rides', { ...ride, chat }), 'BAD_CHAT')
  assert.equal(await S[0]!('POST /api/rides', { ...ride, departAt: '2020-01-01' }), 'BAD_TIME')
  const { id } = await S[0]!('POST /api/rides', ride)
  assert.equal((await S[7]!('GET /api/rides'))[0].chat, undefined)
  const got = await Promise.all(S.slice(1).map((s) => s(`POST /api/rides/${id}/join`)))
  assert.equal(got.filter((g) => g === null).length, 3, got.join())
  const inIdx = got.indexOf(null) + 1, outIdx = got.indexOf('RIDE_FULL') + 1
  assert.equal(await S[inIdx]!('POST /api/rides', ride), 'ALREADY_RIDING'); assert.equal((await S[inIdx]!('GET /api/rides'))[0].chat, ride.chat)
  await S[inIdx]!(`POST /api/rides/${id}/leave`); assert.equal(await S[outIdx]!(`POST /api/rides/${id}/join`), null)
  assert.equal(await S[outIdx]!(`POST /api/rides/${id}/close`), 'NOT_FOUND'); await S[0]!(`POST /api/rides/${id}/close`); assert.equal((await S[outIdx]!('GET /api/rides')).length, 0)
  assert.ok((await S[outIdx]!('POST /api/rides', ride)).id) // 닫힌 방에 묶이지 않는다
})

test('시간과 일시정지', async () => {
  const s = await joinAs('s1', 'student'), z = await joinAs('s2', 'student'), a = await joinAs('a1', 'alumni'), id = (await s('POST /api/requests', ask())).id
  await op('PUT /api/admin/settings', { ...window, paused: true }); assert.equal(await z('POST /api/requests', ask()), 'PAUSED'); assert.equal(await a(`POST /api/requests/${id}/claim`), 'PAUSED')
  const h = (n: number) => new Date(Date.now() + n * 3600e3).toISOString()
  await op('PUT /api/admin/settings', { ...window, openAt: h(1) }); assert.equal(await z('POST /api/requests', ask()), 'NOT_YET')
  await op('PUT /api/admin/settings', { ...window, openAt: h(-9), closeAt: h(-1) }); assert.equal(await z('POST /api/requests', ask()), 'CLOSED')
  assert.equal(await a(`POST /api/requests/${id}/claim`), null)
})

test('처음 저장된 500만 원 한도는 990만 원으로 한 번만 올리고, 운영자가 정한 값은 건드리지 않는다', async () => {
  const cap = async () => (await as(null)('GET /api/state')).totalCap
  await resetTable(); assert.equal(await cap(), 9_900_000)
  await poke('SETTINGS', 'totalCap', 5_000_000); await poke('SETTINGS', 'used', 20000)
  assert.deepEqual(await Promise.all([cap(), cap(), cap()]), [9_900_000, 9_900_000, 9_900_000])
  const s = await op('GET /api/admin'); assert.deepEqual([s.used, s.perPerson, s.paused], [20000, 30000, false])
  await op('PUT /api/admin/settings', { totalCap: 5_000_000 }); assert.equal(await cap(), 5_000_000)
})

test('운영자: 남은 못 열고, 한도 상한은 운영자도 못 넘기고, 신고는 잘못한 쪽만 막는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), b = await joinAs('a2', 'alumni')
  for (const r of ['GET /api/admin', 'PUT /api/admin/settings']) assert.equal(await s(r, window), 'NOT_FOUND')
  assert.equal(await op('PUT /api/admin/settings', { ...window, totalCap: 10_000_000 }), 'BAD_INPUT'); assert.equal(await op('PUT /api/admin/settings', { ...window, perPerson: 60000 }), 'BAD_INPUT')
  assert.equal(await op('PUT /api/admin/settings', { ...window, closeAt: window.openAt }), 'BAD_TIME')
  const id = await toReceipt(s, a)
  await s('POST /api/reports', { target: 'request', id, reason: '보냈다고 하는데 안 왔어요' })
  let [r] = (await op('GET /api/admin')).reports
  assert.equal(r.against, 'sponsor'); assert.equal(await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' }), null)
  assert.equal(await a('GET /api/requests'), 'BANNED'); assert.equal((await first(s)).status, 'open')
  await b('POST /api/reports', { target: 'request', id, reason: '영수증이 이상해요' });
  [r] = (await op('GET /api/admin')).reports
  assert.equal(r.against, 'student'); await op(`POST /api/admin/reports/${r.id}`, { action: 'ban' })
  assert.equal(await s('GET /api/rides'), 'BANNED'); assert.equal((await b('GET /api/requests')).length, 0)
  const st = await op('GET /api/admin'); assert.deepEqual([st.used, st.linked, st.reports.length], [0, 0, 0])
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { beforeEach } from 'node:test'
import { agreed, as, op, resetTable, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const student = (o = {}) => ({ role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1', agreed, ...o })
const helper = (o = {}) => ({ role: 'alumni', name: '홍길동', studentNo: '18', consent: 'v1', agreed: ['terms', 'privacy', 'share', 'age'], ...o })
const JOIN = 'POST /api/profile'

test('학교 계정이 아니면 화면을 거치지 않고 재학생이라고 보내도 막히고, 선배로는 가입된다', async () => {
  const out = as('x', { school: false })
  assert.equal(await out(JOIN, student()), 'SCHOOL_ACCOUNT_REQUIRED'); assert.equal(await out(JOIN, student({ school: true, email: 'x@hansung.ac.kr' })), 'SCHOOL_ACCOUNT_REQUIRED')
  // 메일 글자만 학교 주소이고 학교 소속(hd)이 확인되지 않은 계정
  assert.equal(await as('y', { school: false, email: 'y@hansung.ac.kr' })(JOIN, student()), 'SCHOOL_ACCOUNT_REQUIRED')
  assert.equal(await get('USER#x'), undefined); assert.equal(await out(JOIN, helper()), null)
  assert.equal(await out('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }), 'WRONG_ROLE')
})

test('이상한 역할·이름·학번·학부는 저장되지 않는다', async () => {
  const me = as('s'), bad: Record<string, unknown[]> = {
    role: [undefined, null, '', 'admin', 'STUDENT', ['student'], { a: 1 }],
    name: [undefined, null, 1, '', '김', '   ', '\u200b\u200b\u200b', '김\n', '가'.repeat(21), ['홍길동']],
    studentNo: [undefined, null, 2171234, '', '1', '1'.repeat(11), '２１７１２３４', '217 1234', '2171234\n', '-171234', '21a1234'],
    dept: [undefined, null, '', 'A', ' \t ', '가'.repeat(31), 3], consent: [undefined, '', 'v'.repeat(31)],
  }
  for (const [k, vs] of Object.entries(bad)) for (const v of vs) assert.equal(await me(JOIN, student({ [k]: v })), 'BAD_INPUT', `${k}=${JSON.stringify(v)}`)
  for (const v of ['1', '018', '2018', '１８', 18]) assert.equal(await me(JOIN, helper({ studentNo: v })), 'BAD_INPUT', `선배 학번 ${v}`)
  assert.equal(await get('USER#s'), undefined)
})

test('몰래 넣은 칸은 저장되지 않고, 이름의 군더더기 공백은 정리된다', async () => {
  assert.equal(await as('s')(JOIN, student({ name: '  홍\t 길동 ', id: 'other', admin: true, banned: true, homeGot: true, unsent: -9, email: 'op@example.com', univ: '건국대' })), null)
  const u = (await get<any>('USER#s'))!
  assert.deepEqual([u.id, u.name, u.admin, u.banned, u.homeGot, u.unsent, u.email, u.univ], ['s', '홍 길동', undefined, false, undefined, 0, 's@hansung.ac.kr', undefined])
  assert.equal(await get('USER#other'), undefined); assert.equal((await as('s')('GET /api/me')).admin, false)
})

test('같은 내용을 동시에 여러 번 보내도 한 번만 가입된다', async () => {
  const r = await Promise.all(Array.from({ length: 8 }, () => as('s')(JOIN, student())))
  assert.deepEqual(r, Array(8).fill(null)); const u = await get<any>('USER#s')
  assert.equal(await as('s')(JOIN, student()), null); assert.deepEqual(await get('USER#s'), u)
})

test('두 창에서 재학생과 선배로 동시에 가입하면 하나만 되고, 나중에도 역할을 바꿀 수 없다', async () => {
  for (let i = 0; i < 10; i++) {
    const me = as(`s${i}`), r = await Promise.all([me(JOIN, student()), me(JOIN, helper())])
    assert.deepEqual(r.map((x) => x ?? 'ok').sort(), ['ALREADY_JOINED', 'ok'])
    const role = r[0] === null ? 'student' : 'alumni'; assert.equal((await me('GET /api/me')).profile.role, role)
    assert.equal(await me(JOIN, role === 'student' ? helper() : student()), 'ALREADY_JOINED')
  }
})

test('로그인하지 않으면 가입할 수 없고, 가입 전에는 아무 기능도 못 쓴다', async () => {
  assert.equal(await as(null)(JOIN, student()), 'LOGIN_REQUIRED')
  const me = as('s'); assert.equal((await me('GET /api/me')).profile, null)
  for (const [route, b] of [['POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }], ['GET /api/rides', {}], ['GET /api/requests', {}], ['POST /api/reports', {}]] as const) assert.equal(await me(route, b), 'PROFILE_REQUIRED', route)
})

test('탈퇴하면 다시 가입할 수 있고, 그때는 역할을 새로 고른다', async () => {
  const me = as('s'); await me(JOIN, student()); assert.equal(await me('POST /api/leave'), null)
  assert.equal((await me('GET /api/me')).profile, null); assert.equal(await me(JOIN, helper()), null); assert.equal((await me('GET /api/me')).profile.role, 'alumni')
})

test('학교 계정이 아니면 재학생 기능은 주소를 직접 불러도 전부 막힌다', async () => {
  const id = '00000000-0000-4000-8000-000000000000', R = `/api/requests/${id}`, D = `/api/rides/${id}`
  const only = ['POST /api/requests', ...['cancel', 'upload', 'receipt', 'rematch', 'missing', 'confirm', 'thanks'].map((x) => `POST ${R}/${x}`), 'GET /api/rides', 'POST /api/rides', `GET ${D}/talk`, ...['join', 'say', 'leave', 'close'].map((x) => `POST ${D}/${x}`)]
  const src = readFileSync(new URL('../src/handler.ts', import.meta.url), 'utf8')
  assert.equal(only.length, src.match(/await student\(c\)/g)!.length, '재학생 기능이 늘면 이 목록에도 넣는다')
  const out = as('x', { school: false })
  for (const r of only) assert.equal(await out(r), 'PROFILE_REQUIRED', r)
  await out(JOIN, helper()); for (const r of only) assert.equal(await out(r), 'WRONG_ROLE', r)
  // 재학생으로 저장된 기록이 있어도 지금 로그인이 학교 계정이 아니면 막는다
  await as('s')(JOIN, student()); for (const r of only) assert.equal(await as('s', { school: false })(r), 'SCHOOL_ACCOUNT_REQUIRED', r)
})

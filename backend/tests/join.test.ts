import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { agreed, as, joinAs, op, resetTable, window } from './setup.ts'
const { get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })
const helper = (o = {}) => ({ role: 'alumni', name: '홍길동', studentNo: '18', consent: 'v1', agreed: ['terms', 'privacy', 'share', 'age'], ...o })

test('동의는 하나라도 빠지면 가입되지 않고, 무엇에 언제 동의했는지 남는다', async () => {
  const p = { role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1' }
  for (const k of agreed) assert.equal(await as('s1')('POST /api/profile', { ...p, agreed: agreed.filter((x) => x !== k) }), 'CONSENT_REQUIRED', k)
  for (const bad of [undefined, 'terms', {}, []]) assert.equal(await as('s1')('POST /api/profile', { ...p, agreed: bad }), 'CONSENT_REQUIRED')
  assert.equal(await as('s1')('POST /api/profile', { ...p, agreed: [...agreed, '몰래 넣은 값'] }), null)
  const u = (await get<any>('USER#s1'))!; assert.deepEqual(u.agreed, agreed); assert.ok(u.consentAt); assert.equal(u.consent, 'v1')
  assert.equal(await as('a1')('POST /api/profile', helper()), null) // 선배에게는 참석 동의를 묻지 않는다
})

test('다른 학교 사람도 후원자로 가입해 돕고, 후배에게 학교 이름이 보인다', async () => {
  const a = as('a1', { school: false }), s = await joinAs('s1', 'student')
  assert.equal(await a('POST /api/profile', helper({ univ: ' 건국대학교 ' })), null); assert.equal((await a('GET /api/me')).profile.univ, '건국대학교')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  assert.equal(await a(`POST /api/requests/${id}/claim`), null)
  let [r] = (await s('GET /api/me')).requests; assert.deepEqual([r.sponsorUniv, r.sponsorYear, r.sponsorSchool], ['건국대학교', '18', false])
  await a(`POST /api/requests/${id}/release`); [r] = (await s('GET /api/me')).requests; assert.equal(r.sponsorUniv, undefined)
})

test('학교 이름: 안 적거나 우리 학교면 비우고, 연락처는 못 적고, 재학생 자격은 생기지 않는다', async () => {
  const one = (i: string) => as(i, { school: false })
  for (const [i, univ] of [undefined, '', '한성대', '한성 대학교'].entries()) { assert.equal(await one(`n${i}`)('POST /api/profile', helper({ univ })), null); assert.equal((await one(`n${i}`)('GET /api/me')).profile.univ, undefined) }
  for (const univ of ['카톡 abc123', 'http://x.com', '@insta', 7, '가'.repeat(21)]) assert.equal(await one('bad')('POST /api/profile', helper({ univ })), 'BAD_INPUT', String(univ))
  assert.equal(await one('o')('POST /api/profile', { ...helper({ univ: '건국대' }), role: 'student', dept: '컴공', agreed }), 'SCHOOL_ACCOUNT_REQUIRED')
  assert.equal(await as('h')('POST /api/profile', helper({ univ: '건국대' })), null); assert.equal((await as('h')('GET /api/me')).profile.univ, undefined) // 학교 계정이면 우리 학교다
})

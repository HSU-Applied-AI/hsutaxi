import assert from 'node:assert/strict'
import test from 'node:test'
import { as, joinAs, op, resetTable, window } from './setup.ts'

/**
 * 화면과 맺은 약속. 화면이 바뀌어도 여기 적힌 이름은 그대로 온다.
 * 새 칸을 더하는 것은 괜찮고, 있던 칸을 빼거나 이름을 바꾸면 이 테스트가 깨진다. 그때는 화면 담당과 먼저 맞춘다.
 */
const has = (o: object, keys: string) => { for (const k of keys.split(' ')) assert.ok(k in o, `${k} 칸이 없다: ${Object.keys(o)}`) }

test('응답에 화면이 쓰는 칸이 모두 있다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  has(await as(null)('GET /api/state'), 'now openAt closeAt proofCloseAt paused perPerson totalCap waiting linked matchedSum sentCount sentSum done doneSum offers offerMaxSum members students alumni cheers')
  assert.equal(await as(null)('GET /api/me'), null); assert.equal((await as('new')('GET /api/me')).profile, null)
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  has((await a('GET /api/requests'))[0], 'id way place area amount arrived createdAt')
  await a(`POST /api/requests/${id}/claim`); has(await s(`POST /api/requests/${id}/upload`, { what: 'photo' }), 'url fields'); await s(`POST /api/requests/${id}/upload`, { what: 'attend' })
  await s(`POST /api/requests/${id}/receipt`, { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' })
  const me = await a('GET /api/me'); has(me, 'email school admin profile requests offer'); has(me.profile, 'role name year banned mail'); has((await s('GET /api/me')).profile, 'role name dept banned')
  has(me.requests[0], 'id way place area estimate amount status sponsorSchool sponsorYear kind hasPhoto hasAttend createdAt canRematch bank account holder')
  has(await a(`GET /api/requests/${id}/photo`), 'url')
  has(await s('POST /api/rides', { way: 'home', area: '노원구', meet: '한성대 정문', departAt: new Date(Date.now() + 3600e3).toISOString(), who: 'any', chat: 'https://open.kakao.com/o/abc', fare: 24000 }), 'id')
  has((await s('GET /api/rides'))[0], 'id way area meet departAt who people host joined chat talks fare')
  await s('POST /api/reports', { target: 'request', id, reason: '확인해 주세요' })
  const admin = await op('GET /api/admin'); has(admin, 'used reports cheers rev openAt closeAt proofCloseAt paused perPerson totalCap stages'); has(admin.reports[0], 'id target targetId reason createdAt area hasPhoto hasAttend against')
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { as, joinAs, op, resetTable, window } from './setup.ts'

test('가입·탈퇴·미리 돕기 저장/덮어쓰기/매칭/취소 시 원자 집계가 정확히 맞는다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const st = () => as(null)('GET /api/state')

  let s = await st()
  assert.equal(s.members, 0)
  assert.equal(s.students, 0)
  assert.equal(s.alumni, 0)
  assert.equal(s.offers, 0)
  assert.equal(s.offerMaxSum, 0)

  const stu1 = await joinAs('stu1', 'student', true)
  const stu2 = await joinAs('stu2', 'student', true)
  const alu1 = await joinAs('alu1', 'alumni', false)
  const alu2 = await joinAs('alu2', 'alumni', true)
  // 중복 가입 요청은 숫자를 더 올리지 않는다
  await stu1('POST /api/profile', { role: 'student', name: '홍길동', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1', agreed: ['terms', 'privacy', 'attend', 'share', 'age'] })

  s = await st()
  assert.equal(s.members, 4)
  assert.equal(s.students, 2)
  assert.equal(s.alumni, 2)

  // 미리 돕기 저장: 20,000 * 2 = 40,000원
  await alu1('POST /api/offer', { max: 20000, count: 2 })
  s = await st()
  assert.equal(s.offers, 1)
  assert.equal(s.offerMaxSum, 40000)

  // 덮어쓰기: 30,000 * 2 = 60,000원 (기존 40,000원 차감 후 60,000원 반영)
  await alu1('POST /api/offer', { max: 30000, count: 2 })
  s = await st()
  assert.equal(s.offers, 1)
  assert.equal(s.offerMaxSum, 60000)

  // 요청 생성 → 자동 매칭 1건: 남은 1자리, 약속 최대액 30,000원 감소
  await stu1('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 18000, attending: true })
  s = await st()
  assert.equal(s.offers, 1)
  assert.equal(s.offerMaxSum, 30000)
  assert.equal(s.linked, 1)

  // 다른 선배도 미리 돕기 등록 후 취소 → 0원 차감 누수 없음
  await alu2('POST /api/offer', { max: 15000, count: 1 })
  s = await st()
  assert.equal(s.offers, 2)
  assert.equal(s.offerMaxSum, 45000)

  await alu2('POST /api/offer/cancel')
  await alu2('POST /api/offer/cancel') // 중복 취소해도 음수나 이중 차감 없음
  s = await st()
  assert.equal(s.offers, 1)
  assert.equal(s.offerMaxSum, 30000)

  // alu2 탈퇴 → alumni -1, members -1
  await alu2('POST /api/leave')
  // stu2 탈퇴 → students -1, members -1
  await stu2('POST /api/leave')
  s = await st()
  assert.equal(s.members, 2)
  assert.equal(s.students, 1)
  assert.equal(s.alumni, 1)
  assert.equal(s.offerMaxSum, 30000)
})

test('오픈 시각 전에는 요청·연결을 막고, 공개 집계는 0으로 숨기되 운영 화면과 오픈 후에는 실제 값을 보여 준다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const stu1 = await joinAs('stu1', 'student', true)
  const stu2 = await joinAs('stu2', 'student', true)
  const alu1 = await joinAs('alu1', 'alumni', true)
  const req1 = await stu1('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 18000, attending: true })
  const req2 = await stu2('POST /api/requests', { way: 'come', place: '창신역', area: '성북구', estimate: 12000, attending: true })
  await alu1(`POST /api/requests/${req1.id}/claim`)

  const future = new Date(Date.now() + 2 * 3600e3).toISOString()
  const closeAt = new Date(Date.now() + 10 * 3600e3).toISOString()
  const proofCloseAt = new Date(Date.now() + 40 * 3600e3).toISOString()
  await op('PUT /api/admin/settings', { openAt: future, closeAt, proofCloseAt })

  assert.equal(await stu1('POST /api/requests', { way: 'come', place: '창신역', area: '노원구', estimate: 15000, attending: true }), 'NOT_YET')
  assert.equal(await alu1(`POST /api/requests/${req2.id}/claim`), 'NOT_YET')

  const pub = await as(null)('GET /api/state')
  assert.deepEqual([pub.waiting, pub.linked, pub.done, pub.doneSum], [0, 0, 0, 0])
  assert.equal(pub.members, 3)

  const adm = await op('GET /api/admin')
  assert.deepEqual([adm.waiting, adm.linked, adm.done, adm.doneSum], [1, 1, 0, 0])

  await op('PUT /api/admin/settings', { openAt: new Date(Date.now() - 60e3).toISOString(), closeAt, proofCloseAt })
  const opened = await as(null)('GET /api/state')
  assert.deepEqual([opened.waiting, opened.linked, opened.done, opened.doneSum], [1, 1, 0, 0])
})

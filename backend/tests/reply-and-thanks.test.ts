import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { joinAs, op, resetTable, upload, window } from './setup.ts'
const { TableName, db, get } = await import('../src/db.ts')

beforeEach(async () => { await resetTable(); await op('PUT /api/admin/settings', window) })

const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }

test('입금 확인 뒤에도 선배에게 한마디를 한 번 남길 수 있다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await upload(s, id)
  await s(`POST /api/requests/${id}/receipt`, paper)
  assert.equal(await s(`POST /api/requests/${id}/thanks`, { thanks: '미리 감사' }), 'CHANGED')
  await a(`POST /api/requests/${id}/sent`)
  await s(`POST /api/requests/${id}/confirm`)
  assert.equal((await a('GET /api/me')).requests[0].thanks, undefined)

  assert.equal(await s(`POST /api/requests/${id}/thanks`, { thanks: '늦은 시간 감사합니다!' }), null)
  const reqS = (await s('GET /api/me')).requests[0], reqA = (await a('GET /api/me')).requests[0]
  assert.equal(reqS.thanks, '늦은 시간 감사합니다!')
  assert.equal(reqA.thanks, '늦은 시간 감사합니다!')
  assert.ok(reqA.thanksAt)
  // 다른 학생은 남의 요청에 한마디를 달 수 없다
  const s2 = await joinAs('s2', 'student')
  assert.equal(await s2(`POST /api/requests/${id}/thanks`, { thanks: '타인 시도' }), 'NOT_FOUND')
  // 같은 내용 재전송은 통과, 다른 내용으로 수정은 불가
  assert.equal(await s(`POST /api/requests/${id}/thanks`, { thanks: '늦은 시간 감사합니다!' }), null)
  assert.equal(await s(`POST /api/requests/${id}/thanks`, { thanks: '바꾸기 시도' }), 'CHANGED')
})

test('문의에 답변이 달리면 작성자의 /api/me 알림 목록에 내려온다', async () => {
  const s1 = await joinAs('s1', 'student'), s2 = await joinAs('s2', 'student')
  const { id } = await s1('POST /api/inquiries', { title: '질문 있어요', body: '오전 6시 이후에도 되나요?', secret: true })
  assert.deepEqual((await s1('GET /api/me')).answeredInquiries, [])

  await op(`POST /api/admin/inquiries/${id}`, { answer: '네, 12월 30일까지 가능합니다.' })
  const me1 = await s1('GET /api/me'), me2 = await s2('GET /api/me')
  assert.equal(me1.answeredInquiries.length, 1)
  assert.equal(me1.answeredInquiries[0].id, id)
  assert.equal(me1.answeredInquiries[0].title, '질문 있어요')
  assert.ok(me1.answeredInquiries[0].answeredAt)
  assert.deepEqual(me2.answeredInquiries, [])
})

test('신고 처리 시 답장을 남기면 신고자에게 전달되고, 처리된 신고의 식별값은 지워진다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`)
  await s('POST /api/reports', { target: 'request', id, reason: '입금이 늦어요' })
  const [rep] = (await op('GET /api/admin')).reports

  assert.equal(await op(`POST /api/admin/reports/${rep.id}`, { action: 'skip', reply: '3시간 뒤 다른 선배 찾기를 눌러 주세요.' }), null)
  const stored = await get<any>(`REPORT#${rep.id}`)
  assert.equal(stored.reporterId, undefined)
  assert.equal(stored.againstId, undefined)
  assert.equal(stored.reply, '3시간 뒤 다른 선배 찾기를 눌러 주세요.')

  const meS = await s('GET /api/me'), meA = await a('GET /api/me')
  assert.equal(meS.reportReplies.length, 1)
  assert.equal(meS.reportReplies[0].reply, '3시간 뒤 다른 선배 찾기를 눌러 주세요.')
  assert.deepEqual(meA.reportReplies, [])
})

test('선배가 자러 감 상태를 켜면 매칭된 재학생 화면에 표시되고 끄면 사라진다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  assert.equal(await s('POST /api/away', { away: true }), 'WRONG_ROLE')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`)
  assert.equal((await s('GET /api/me')).requests[0].sponsorAway, undefined)

  assert.equal(await a('POST /api/away', { away: true }), null)
  assert.equal((await a('GET /api/me')).profile.away, true)
  assert.equal((await s('GET /api/me')).requests[0].sponsorAway, true)

  assert.equal(await a('POST /api/away', { away: false }), null)
  assert.equal((await a('GET /api/me')).profile.away, false)
  assert.equal((await s('GET /api/me')).requests[0].sponsorAway, undefined)
})

test('신고자가 적히기 전에 들어온 신고: 맡은 선배를 신고한 것은 답장이 가고, 누군지 알 수 없는 신고는 답장을 받지 않는다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`)
  await s('POST /api/reports', { target: 'request', id, reason: '입금이 늦어요' })
  await a('POST /api/reports', { target: 'request', id, reason: '영수증이 이상해요' })
  // 12-29 01:14 전의 신고처럼 만든다
  const drop = (pk: string, field: string) => db.send(new UpdateCommand({ TableName, Key: { pk }, UpdateExpression: `REMOVE ${field}` }))
  for (const r of (await op('GET /api/admin')).reports) await drop(`REPORT#${r.id}`, 'reporterId')
  for (const u of ['s1', 'a1']) await drop(`USER#${u}`, 'reportIds')
  const rows = (await op('GET /api/admin')).reports, bySponsor = rows.find((r: any) => r.against === 'student'), byStudent = rows.find((r: any) => r.against === 'sponsor')
  assert.equal(byStudent.canReply, true)
  assert.equal(bySponsor.canReply, false)

  assert.equal(await op(`POST /api/admin/reports/${byStudent.id}`, { action: 'skip', reply: '조금만 기다려 주세요.' }), null)
  assert.deepEqual((await s('GET /api/me')).reportReplies.map((r: any) => r.reply), ['조금만 기다려 주세요.'])
  // 신고자를 알 수 없는 신고에 답장을 보내도 처리 자체는 성공하고 고아 답장은 저장하지 않는다
  assert.equal(await op(`POST /api/admin/reports/${bySponsor.id}`, { action: 'skip', reply: '갈 곳 없는 답장' }), null)
  assert.equal((await get<any>(`REPORT#${bySponsor.id}`)).reply, undefined)
})

test('신고자가 이미 탈퇴했거나 차단된 선배의 상태 변경은 안전하게 막힌다', async () => {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni')
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); await upload(s, id)
  await s(`POST /api/requests/${id}/receipt`, paper)
  await a(`POST /api/requests/${id}/sent`)
  await s(`POST /api/requests/${id}/confirm`)
  await s('POST /api/reports', { target: 'request', id, reason: '확인 부탁드려요' })
  const [rep] = (await op('GET /api/admin')).reports
  await s('POST /api/leave')
  // 신고자가 탈퇴한 뒤에도 답장을 적어 처리하면 오류 없이 정리되고 답장은 남기지 않는다
  assert.equal(await op(`POST /api/admin/reports/${rep.id}`, { action: 'ban', reply: '확인했습니다.' }), null)
  assert.equal((await get<any>(`REPORT#${rep.id}`)).reply, undefined)
  // 차단된 선배는 활동 상태를 바꿀 수 없다
  assert.equal(await a('POST /api/away', { away: true }), 'BANNED')
})

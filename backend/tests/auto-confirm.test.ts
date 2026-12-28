import assert from 'node:assert/strict'
import test, { beforeEach, mock } from 'node:test'
import { as, joinAs, op, photos, resetTable, upload, window } from './setup.ts'
const { get } = await import('../src/db.ts')
const { mailer } = await import('../src/mail.ts')
const { sweepSent } = await import('../src/requests.ts')
const { UpdateCommand } = await import('@aws-sdk/lib-dynamodb')
const { db, TableName } = await import('../src/db.ts')

const storage = {
  ticket: async () => ({ url: 'u', fields: {} }),
  read: async (k: string) => photos.get(k) ?? null,
  write: async (k: string, b: Buffer) => photos.set(k, b),
  view: async (k: string) => `signed:${k}`,
  remove: async (k: string) => photos.delete(k),
}

beforeEach(async () => { mock.restoreAll(); await resetTable(); await op('PUT /api/admin/settings', window) })
const ask = { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }
const paper = { kind: 'other', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동' }
const H = 3600e3

async function toSent(idTag = '1') {
  const s = await joinAs(`s${idTag}`, 'student'), a = await joinAs(`a${idTag}`, 'alumni')
  const { id } = await s('POST /api/requests', ask)
  await a(`POST /api/requests/${id}/claim`)
  await upload(s, id)
  await s(`POST /api/requests/${id}/receipt`, paper)
  assert.equal(await a(`POST /api/requests/${id}/sent`), null)
  const sentAt = Date.parse((await get<any>(`REQ#${id}`))!.sentAt)
  return { s, a, id: id as string, sentAt }
}

test('선배 송금 완료 누적(sentCount·sentSum)과 매칭 누적 금액, 운영 단계별 집계가 맞는다', async () => {
  const { s, a, id } = await toSent('1')
  let st = await as(null)('GET /api/state')
  assert.deepEqual([st.linked, st.matchedSum, st.sentCount, st.sentSum, st.done, st.doneSum], [1, 18000, 1, 18000, 0, 0])

  await a(`POST /api/requests/${id}/cheer`, { cheer: '고생했어요!' })
  await s(`POST /api/requests/${id}/confirm`)
  st = await as(null)('GET /api/state')
  // 입금 확인이 돼도 선배 송금 완료 누적은 줄지 않고 그대로 유지된다.
  assert.deepEqual([st.linked, st.matchedSum, st.sentCount, st.sentSum, st.done, st.doneSum], [1, 18000, 1, 18000, 1, 18000])

  const adm = await op('GET /api/admin')
  assert.deepEqual(adm.stages.done, { count: 1, sum: 18000 })
  assert.deepEqual(adm.stages.sent, { count: 0, sum: 0 })
})

test('12시간 알림 메일은 한 번만 보내고, 24시간 무응답이면 자동 입금 확인·계좌·사진 삭제가 된다', async () => {
  const mailLog: string[] = []
  mock.method(mailer, 'send', async (to: string) => { mailLog.push(to.split('@')[0]!) })
  const { s, a, id, sentAt } = await toSent('2')
  await a(`POST /api/requests/${id}/cheer`, { cheer: '조심히 가요!' })
  mailLog.length = 0

  // 11시간: 알림도 자동 확인도 없음
  let r = await sweepSent(storage, sentAt + 11 * H)
  assert.deepEqual(r, { reminded: 0, confirmed: 0, skipped: 0 })
  assert.deepEqual(mailLog, [])

  // 12시간: 학생에게 알림 메일 1회 발송, 재실행 시 중복 발송 없음
  r = await sweepSent(storage, sentAt + 12 * H)
  assert.deepEqual(r, { reminded: 1, confirmed: 0, skipped: 0 })
  assert.deepEqual(mailLog, ['s2'])
  r = await sweepSent(storage, sentAt + 13 * H)
  assert.deepEqual(r, { reminded: 0, confirmed: 0, skipped: 1 })
  assert.deepEqual(mailLog, ['s2'])

  // 24시간: 자동 입금 확인, 계좌·사진·listKey 삭제, 선배 한마디 노출, sentCount 유지
  r = await sweepSent(storage, sentAt + 24 * H)
  assert.deepEqual(r, { reminded: 0, confirmed: 1, skipped: 0 })
  const row = await get<any>(`REQ#${id}`)
  assert.equal(row.status, 'done')
  assert.equal(row.autoDone, true)
  assert.equal(row.listKey, undefined)
  assert.equal(await get(`PAY#${id}`), undefined)
  assert.equal([...photos.keys()].filter((k) => k.includes(id)).length, 0)
  assert.equal((await s('GET /api/me')).requests[0].autoDone, true)

  const st = await as(null)('GET /api/state')
  assert.deepEqual([st.sentCount, st.sentSum, st.done, st.doneSum], [1, 18000, 1, 18000])
  assert.equal(st.cheers[0].text, '조심히 가요!')
})

test('안 들어왔어요 버튼이나 선배 신고가 열려 있으면 24시간이 지나도 자동 확인하지 않는다', async () => {
  const one = await toSent('3')
  const two = await toSent('4')
  await one.s(`POST /api/requests/${one.id}/missing`)
  await two.s('POST /api/reports', { target: 'request', id: two.id, reason: '입금 확인이 안 돼요' })

  const r = await sweepSent(storage, Math.max(one.sentAt, two.sentAt) + 25 * H)
  assert.deepEqual(r, { reminded: 0, confirmed: 0, skipped: 2 })
  assert.equal((await get<any>(`REQ#${one.id}`)).status, 'sent')
  assert.equal((await get<any>(`REQ#${two.id}`)).status, 'sent')
  assert.ok(await get(`PAY#${one.id}`))
  assert.ok(await get(`PAY#${two.id}`))
})

/** 송금 집계와 SENT 목록이 생기기 전에 선배가 보냈다고 표시한 건처럼 되돌린다. */
async function beforeCounting(id: string) {
  await db.send(new UpdateCommand({ TableName, Key: { pk: `REQ#${id}` }, UpdateExpression: 'REMOVE listKey, listAt' }))
  await db.send(new UpdateCommand({ TableName, Key: { pk: 'SETTINGS' }, UpdateExpression: 'ADD sentCount :c, sentSum :s', ExpressionAttributeValues: { ':c': -1, ':s': -18000 } }))
}
const sentTotal = async () => { const st = await get<any>('SETTINGS'); return [st.sentCount, st.sentSum] }

test('집계가 생기기 전에 보냈다고 표시한 건도 한 번만 세고 12시간 알림·24시간 자동 확인을 한다', async () => {
  const { id, sentAt } = await toSent('5')
  await beforeCounting(id)
  await sweepSent(storage, sentAt + H)
  assert.deepEqual(await sentTotal(), [1, 18000])
  assert.deepEqual([(await get<any>(`REQ#${id}`)).listKey, (await get<any>(`REQ#${id}`)).listAt], ['SENT', new Date(sentAt).toISOString()])
  await sweepSent(storage, sentAt + 2 * H)
  assert.deepEqual(await sentTotal(), [1, 18000])
  assert.equal((await sweepSent(storage, sentAt + 12 * H)).reminded, 1)
  assert.equal((await sweepSent(storage, sentAt + 24 * H)).confirmed, 1)
  assert.deepEqual(await sentTotal(), [1, 18000])
})

test('집계 전에 표시한 건을 바로 확인하면 그때 세고, 다른 선배를 찾으면 남의 송금을 빼지 않는다', async () => {
  const one = await toSent('6'), two = await toSent('7'), three = await toSent('8')
  await beforeCounting(one.id); await beforeCounting(two.id)
  assert.deepEqual(await sentTotal(), [1, 18000]) // three만 세어져 있다
  assert.equal(await one.s(`POST /api/requests/${one.id}/confirm`), null)
  assert.deepEqual(await sentTotal(), [2, 36000])
  await two.s(`POST /api/requests/${two.id}/missing`)
  const report = (await op('GET /api/admin')).reports[0]
  assert.equal(await op(`POST /api/admin/reports/${report.id}`, { action: 'hide' }), null)
  assert.equal((await get<any>(`REQ#${two.id}`)).status, 'open')
  assert.deepEqual(await sentTotal(), [2, 36000])
  assert.equal((await get<any>(`REQ#${three.id}`)).status, 'sent')
})

test('한 번에 처리할 수보다 많아도 이미 알렸거나 다투는 건에 막히지 않고 다음 차례로 넘어간다', async () => {
  const all = [await toSent('10'), await toSent('11'), await toSent('12'), await toSent('13')]
  await all[0]!.s(`POST /api/requests/${all[0]!.id}/missing`)
  const at = Math.max(...all.map((x) => x.sentAt)) + 12 * H
  assert.equal((await sweepSent(storage, at, 2)).reminded, 2)
  assert.equal((await sweepSent(storage, at, 2)).reminded, 1)
  assert.equal((await sweepSent(storage, at, 2)).reminded, 0)
})

test('선배가 학생을 신고해 처리를 기다리는 건은 자동 확인으로 사진을 지우지 않는다', async () => {
  const { a, id, sentAt } = await toSent('14')
  assert.equal(await a('POST /api/reports', { target: 'request', id, reason: '영수증이 이상해요' }), null)
  assert.equal((await sweepSent(storage, sentAt + 25 * H)).confirmed, 0)
  assert.equal((await get<any>(`REQ#${id}`)).status, 'sent')
  assert.ok([...photos.keys()].some((k) => k.includes(id)))
  const report = (await op('GET /api/admin')).reports[0]
  assert.equal(await op(`POST /api/admin/reports/${report.id}`, { action: 'skip' }), null)
  assert.equal((await sweepSent(storage, sentAt + 25 * H)).confirmed, 1)
})

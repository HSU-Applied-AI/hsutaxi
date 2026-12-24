import { UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { TableName, db, get, list, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'
import { reopen, withdraw, type Request } from './requests.ts'
import { close, type Ride } from './rides.ts'
import { publicState, settings } from './settings.ts'
import { userKey, type User } from './users.ts'

type Report = { pk: string; id: string; target: 'request' | 'ride'; targetId: string; againstId: string; reason: string; createdAt: string }
const MAX_REPORTS = 10
const find = (r: Pick<Report, 'target' | 'targetId'>): Promise<Request | Ride | undefined> => (r.target === 'request' ? get<Request>(`REQ#${r.targetId}`) : get<Ride>(`RIDE#${r.targetId}`))

export async function report(u: User, b: Body) {
  const id = randomUUID(), createdAt = new Date().toISOString(), target = oneOf(b.target, ['request', 'ride']), targetId = text(b.id, 36, 36)
  const t = await find({ target, targetId })
  check(t, 'NOT_FOUND')
  // 학생이 자기 요청을 신고하면 상대는 맡은 선배다
  const againstId = 'hostId' in t ? t.hostId : t.studentId === u.id ? t.sponsorId : t.studentId
  check(againstId && againstId !== u.id, 'BAD_INPUT')
  await tx([
    [{ Put: { TableName, Item: { pk: `REPORT#${id}`, id, reporterId: u.id, target, targetId, againstId, reason: text(b.reason, 2, 200), createdAt, listKey: 'REPORT', listAt: createdAt, ttl: config.purgeAt } } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'ADD reports :one', ConditionExpression: 'reports < :max', ExpressionAttributeValues: { ':one': 1, ':max': MAX_REPORTS } } }, 'TOO_MANY'],
  ])
}

export async function overview() {
  const [state, s, reports] = await Promise.all([publicState(), settings(), list<Report>('REPORT')])
  const rows = await Promise.all(reports.map(async (r) => {
    const t = await find(r)
    return { id: r.id, target: r.target, targetId: r.targetId, reason: r.reason, createdAt: r.createdAt, area: t?.area, hasPhoto: !!t && 'photo' in t, against: !t || 'hostId' in t ? 'host' : t.studentId === r.againstId ? 'student' : 'sponsor' }
  }))
  return { ...state, used: s.used, reports: rows }
}

/** skip 넘김 · hide 글 내림 · ban 글 내리고 이용 막음. 이미 송금한 요청은 건드리지 않는다. */
export async function resolve(id: string, b: Body) {
  const action = oneOf(b.action, ['skip', 'hide', 'ban']), r = await get<Report>(`REPORT#${id}`)
  check(r, 'NOT_FOUND')
  const t = action === 'skip' ? undefined : await find(r)
  if (t && 'hostId' in t) await close(t)
  else if (t && t.studentId === r.againstId) { if (['open', 'claimed', 'receipt'].includes(t.status)) await withdraw(t) }
  else if (t && t.sponsorId === r.againstId && ['claimed', 'receipt'].includes(t.status)) await reopen(t) // 선배가 문제면 학생 요청은 살려 다른 선배를 찾게 한다
  if (action === 'ban') await db.send(new UpdateCommand({ TableName, Key: userKey(r.againstId), UpdateExpression: 'SET banned = :y', ExpressionAttributeValues: { ':y': true } }))
  await db.send(new UpdateCommand({ TableName, Key: { pk: r.pk }, UpdateExpression: 'SET resolvedAs = :a REMOVE listKey, listAt', ExpressionAttributeValues: { ':a': action } }))
}

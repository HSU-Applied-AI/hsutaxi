import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { TableName, get, list, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'
import { dropAll, reopen, withdraw, type Request } from './requests.ts'
import { close, leave, type Ride } from './rides.ts'
import { publicState, settings } from './settings.ts'
import { userKey, type User } from './users.ts'

type Report = { pk: string; id: string; target: 'request' | 'ride'; targetId: string; againstId: string; reason: string; createdAt: string; resolvedAs?: string }
const MAX_REPORTS = 10
const find = (r: Pick<Report, 'target' | 'targetId'>): Promise<Request | Ride | undefined> => (r.target === 'request' ? get<Request>(`REQ#${r.targetId}`) : get<Ride>(`RIDE#${r.targetId}`))

export async function report(u: User, b: Body) {
  const id = randomUUID(), createdAt = new Date().toISOString(), target = oneOf(b.target, ['request', 'ride']), targetId = text(b.id, 36, 36)
  const t = await find({ target, targetId })
  check(u.reports < MAX_REPORTS, 'TOO_MANY')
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
  return { ...state, used: s.used, rev: s.rev, reports: rows }
}

/** skip 넘김 · hide 글 내림 · ban 글 내리고 이용 막음(그 사람의 다른 요청·맡은 후배·합승 방도 정리). 이미 송금한 요청은 건드리지 않는다. */
export async function resolve(id: string, b: Body) {
  const action = oneOf(b.action, ['skip', 'hide', 'ban']), r = await get<Report>(`REPORT#${id}`)
  check(r, 'NOT_FOUND')
  if (r.resolvedAs) return check(r.resolvedAs === action, 'CHANGED') // 다른 운영자가 먼저 처리했다
  if (action === 'ban') {
    // 먼저 막아야 정리하는 사이에 새로 올리거나 맡지 못한다. 중간에 끊겨도 신고가 남아 있어 다시 누르면 이어진다.
    await tx([[{ Update: { TableName, Key: userKey(r.againstId), UpdateExpression: 'SET banned = :y', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':y': true } } }, 'NOT_FOUND']])
    const u = (await get<User>(userKey(r.againstId).pk))!
    await dropAll(u); if (u.rideId) await leave(u, u.rideId)
  }
  const t = action === 'skip' ? undefined : await find(r)
  if (t && 'hostId' in t) await close(t)
  else if (t && t.studentId === r.againstId) { if (['open', 'claimed', 'receipt'].includes(t.status)) await withdraw(t) }
  else if (t && t.sponsorId === r.againstId && ['claimed', 'receipt'].includes(t.status)) await reopen(t) // 선배가 문제면 학생 요청은 살려 다른 선배를 찾게 한다
  await tx([[{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'SET resolvedAs = :a REMOVE listKey, listAt', ConditionExpression: 'attribute_not_exists(resolvedAs)', ExpressionAttributeValues: { ':a': action } } }, 'CHANGED']])
}

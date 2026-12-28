import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { TableName, type Step } from './db.ts'

export type Against = 'student' | 'sponsor' | 'host' | 'guest'
export type Report = { pk: string; id: string; target: 'request' | 'ride'; targetId: string; /** 두 식별값은 처리가 끝나면 지운다 */ reporterId?: string; againstId?: string; against: Against; reason: string; createdAt: string; resolvedAs?: string; reply?: string; repliedAt?: string }

export function writeReport(r: Pick<Report, 'target' | 'targetId' | 'against' | 'reason'> & { againstId: string; reporterId?: string }, id: string = randomUUID()): Step {
  const createdAt = new Date().toISOString()
  return [{ Put: { TableName, Item: { ...r, pk: `REPORT#${id}`, id, createdAt, listKey: 'REPORT', listAt: createdAt, ttl: config.purgeAt } } }, 'CHANGED']
}
/** 일이 풀려 더 볼 필요가 없는 신고를 목록에서 내린다. 운영자가 먼저 처리했으면 그 결과를 남긴다. */
export const settleReport = (id: string): Step =>
  [{ Update: { TableName, Key: { pk: `REPORT#${id}` }, UpdateExpression: 'SET resolvedAs = if_not_exists(resolvedAs, :a) REMOVE listKey, listAt, reporterId, againstId', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':a': 'settled' } } }, 'CHANGED']

import { PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { HARD, defaultSettings } from './config.ts'
import { TableName, count, db, get } from './db.ts'
import { check } from './errors.ts'
import { time, won, type Body } from './input.ts'

/** used: 맡기로 한 금액 합, linked: 연결된 건수, done·doneSum: 입금까지 확인된 건수와 금액 */
export type Settings = typeof defaultSettings & { used: number; linked: number; done: number; doneSum: number }

export async function settings(): Promise<Settings> {
  const s = await get<Settings>('SETTINGS')
  if (s) return s
  await db.send(new PutCommand({ TableName, Item: { pk: 'SETTINGS', ...defaultSettings, used: 0, linked: 0, done: 0, doneSum: 0 }, ConditionExpression: 'attribute_not_exists(pk)' }))
    .catch((e) => { if (e.name !== 'ConditionalCheckFailedException') throw e })
  return (await get<Settings>('SETTINGS'))!
}

export function needOpen(s: Settings, now = new Date().toISOString()) {
  check(!s.paused, 'PAUSED'); check(now >= s.openAt, 'NOT_YET'); check(now <= s.closeAt, 'CLOSED')
}

export async function publicState() {
  const [s, waiting] = await Promise.all([settings(), count('OPEN')])
  const { openAt, closeAt, proofCloseAt, paused, perPerson, totalCap, linked, done, doneSum } = s
  return { now: new Date().toISOString(), openAt, closeAt, proofCloseAt, paused, perPerson, totalCap, linked, done, doneSum, waiting }
}

export async function saveSettings(b: Body) {
  const openAt = time(b.openAt), closeAt = time(b.closeAt), proofCloseAt = time(b.proofCloseAt)
  check(openAt < closeAt && closeAt <= proofCloseAt, 'BAD_TIME'); check(typeof b.paused === 'boolean', 'BAD_INPUT')
  await settings()
  await db.send(new UpdateCommand({
    TableName, Key: { pk: 'SETTINGS' },
    UpdateExpression: 'SET openAt = :o, closeAt = :c, proofCloseAt = :p, paused = :s, perPerson = :n, totalCap = :t',
    ExpressionAttributeValues: { ':o': openAt, ':c': closeAt, ':p': proofCloseAt, ':s': b.paused, ':n': won(b.perPerson, 1000, HARD.perPerson), ':t': won(b.totalCap, 0, HARD.totalCap) },
  }))
}

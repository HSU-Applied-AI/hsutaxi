import { randomUUID } from 'node:crypto'
import { RIDE_SEATS, config } from './config.ts'
import { TableName, get, list as query, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, time, type Body } from './input.ts'
import { needOpen, settings } from './settings.ts'
import { userKey, type User } from './users.ts'

export type Ride = { pk: string; id: string; hostId: string; area: string; meet: string; departAt: string; who: 'any' | 'women' | 'men'; chat: string; members: Set<string>; people: number }
const GONE = 30 * 60e3
const gone = (r: Ride) => Date.parse(r.departAt) < Date.now() - GONE

/** 한 사람은 한 방에만. 없어졌거나 이미 떠난 방에 묶여 있으면 풀린 것으로 본다. */
async function seat(u: User, rideId: string): Promise<Parameters<typeof tx>[0][number]> {
  const old = u.rideId ? await get<Ride>(`RIDE#${u.rideId}`) : undefined
  check(!old || gone(old) || !old.members.has(u.id), 'ALREADY_RIDING')
  return [{ Update: {
    TableName, Key: userKey(u.id), UpdateExpression: 'SET rideId = :n', ConditionExpression: `banned = :no AND ${u.rideId ? 'rideId = :o' : 'attribute_not_exists(rideId)'}`,
    ExpressionAttributeValues: { ':n': rideId, ':no': false, ...(u.rideId ? { ':o': u.rideId } : {}) },
  } }, 'ALREADY_RIDING']
}

export async function list(u: User) {
  const rows = await query<Ride>('RIDE', new Date(Date.now() - GONE).toISOString())
  return rows.map((r) => {
    const joined = r.members.has(u.id)
    return { id: r.id, area: r.area, meet: r.meet, departAt: r.departAt, who: r.who, people: r.people, host: r.hostId === u.id, joined, chat: joined ? r.chat : undefined }
  })
}

export async function create(u: User, b: Body) {
  const s = await settings(); needOpen(s)
  const departAt = time(b.departAt), id = randomUUID()
  check(Date.parse(departAt) > Date.now() && departAt <= s.closeAt, 'BAD_TIME')
  check(typeof b.chat === 'string' && b.chat.length < 200 && /^https:\/\/open\.kakao\.com\/[\w/?=&-]+$/.test(b.chat), 'BAD_CHAT')
  await tx([
    [{ Put: { TableName, Item: { pk: `RIDE#${id}`, id, hostId: u.id, area: text(b.area, 2, 20), meet: text(b.meet, 2, 30), departAt, who: oneOf(b.who, ['any', 'women', 'men']), chat: b.chat, members: new Set([u.id]), people: 1, listKey: 'RIDE', listAt: departAt, ttl: config.purgeAt } } }, 'CHANGED'],
    await seat(u, id),
  ])
  return { id }
}

export async function join(u: User, id: string) {
  const [s, r] = await Promise.all([settings(), get<Ride>(`RIDE#${id}`)])
  if (r?.members.has(u.id)) return // 두 번 누른 것
  needOpen(s); check(r && Date.parse(r.departAt) > Date.now(), 'RIDE_GONE'); check(r.people < RIDE_SEATS, 'RIDE_FULL')
  await tx([
    [{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'ADD members :m, people :one', ConditionExpression: 'attribute_exists(pk) AND people < :max', ExpressionAttributeValues: { ':m': new Set([u.id]), ':one': 1, ':max': RIDE_SEATS } } }, 'RIDE_FULL'],
    await seat(u, id),
  ])
}

export const close = (r: Ride) => tx([[{ Delete: { TableName, Key: { pk: r.pk } } }, 'CHANGED']])
/** 방장이 나가면 방을 닫는다. */
export async function leave(u: User, id: string) {
  const r = await get<Ride>(`RIDE#${id}`)
  if (!r || !r.members.has(u.id)) return
  if (r.hostId === u.id) return close(r)
  await tx([
    [{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'ADD people :n DELETE members :m', ConditionExpression: 'contains(members, :u)', ExpressionAttributeValues: { ':n': -1, ':m': new Set([u.id]), ':u': u.id } } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'REMOVE rideId', ConditionExpression: 'rideId = :r', ExpressionAttributeValues: { ':r': id } } }, 'CHANGED'],
  ])
}

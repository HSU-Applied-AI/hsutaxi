import { randomUUID } from 'node:crypto'
import { PLACES, RIDE_SEATS, WAYS, config } from './config.ts'
import { TableName, get, list as query, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, time, won, type Body } from './input.ts'
import { needOpen, settings } from './settings.ts'
import { userKey, type User } from './users.ts'

export type Ride = { pk: string; id: string; hostId: string; way: 'home' | 'come'; area: string; meet: string; departAt: string; who: 'any' | 'women' | 'men'; chat: string; fare?: number; members: Set<string>; people: number }
const GONE = 30 * 60e3
const gone = (r: Ride) => Date.parse(r.departAt) < Date.now() - GONE

/** 한 사람은 한 방에만. 없어졌거나 이미 떠난 방에 묶여 있으면 풀린 것으로 본다. */
async function seat(u: User, rideId: string): Promise<Step> {
  const old = u.rideId ? await get<Ride>(`RIDE#${u.rideId}`) : undefined
  check(!old || gone(old) || !old.members.has(u.id), 'ALREADY_RIDING')
  return [{ Update: {
    TableName, Key: userKey(u.id), UpdateExpression: 'SET rideId = :n', ConditionExpression: `banned = :no AND ${u.rideId ? 'rideId = :o' : 'attribute_not_exists(rideId)'}`,
    ExpressionAttributeValues: { ':n': rideId, ':no': false, ...(u.rideId ? { ':o': u.rideId } : {}) },
  } }, 'ALREADY_RIDING']
}

export async function list(u: User) {
  const rows = await query<Ride & { listAt: string }>('RIDE', new Date(Date.now() - GONE).toISOString())
  // 오픈채팅 주소는 목록 색인에 없다. 들어간 방 것만 따로 읽는다.
  return Promise.all(rows.map(async (r) => {
    const joined = r.members.has(u.id), chat = joined ? (await get<Ride>(`RIDE#${r.id}`))?.chat : undefined
    return { id: r.id, way: r.way, area: r.area, meet: r.meet, departAt: r.listAt, who: r.who, people: r.people, host: r.hostId === u.id, joined, chat, fare: r.fare }
  }))
}

export async function create(u: User, b: Body) {
  const s = await settings(); needOpen(s)
  const departAt = time(b.departAt), id = randomUUID()
  check(Date.parse(departAt) > Date.now() && departAt <= s.closeAt, 'BAD_TIME')
  const way = oneOf(b.way, WAYS), meet = text(b.meet, 2, 30)
  // 집으로 가는 방은 학교 근처에서만 모인다. 학교로 오는 방은 각자 동네에서 모이므로 묶지 않는다.
  check(way === 'come' || PLACES.some((p) => meet === p || meet.startsWith(p + ' ')), 'BAD_INPUT')
  check(typeof b.chat === 'string' && b.chat.length < 200 && /^https:\/\/open\.kakao\.com\/[\w/?=&-]+$/.test(b.chat), 'BAD_CHAT')
  await tx([
    [{ Put: { TableName, Item: { pk: `RIDE#${id}`, id, hostId: u.id, way, area: text(b.area, 2, 20), meet, departAt, who: oneOf(b.who, ['any', 'women', 'men']), chat: b.chat, fare: won(b.fare, 1000, 1_000_000), members: new Set([u.id]), people: 1, listKey: 'RIDE', listAt: departAt, ttl: config.purgeAt } } }, 'CHANGED'],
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
/** 방장만 닫을 수 있다. 이미 닫힌 방이면 그대로 둔다. */
export async function closeMine(u: User, id: string) {
  const r = await get<Ride>(`RIDE#${id}`)
  if (!r) return
  check(r.hostId === u.id, 'NOT_FOUND')
  await tx([[{ Delete: { TableName, Key: { pk: r.pk }, ConditionExpression: 'hostId = :u', ExpressionAttributeValues: { ':u': u.id } } }, 'CHANGED']])
}
/** 막힌 사람을 방에서 뺀다. 방장이었으면 닫는다. 오픈채팅이 그 사람 것이라 남은 사람에게 넘기면 안 된다. */
export async function evict(u: User) {
  const r = u.rideId ? await get<Ride>(`RIDE#${u.rideId}`) : undefined
  if (r) await (r.hostId === u.id ? close(r) : leave(u, r.id))
}
/** 방장이 나가면 남은 사람 중 하나가 방장이 된다. 혼자였으면 닫는다. */
export async function leave(u: User, id: string) {
  const r = await get<Ride>(`RIDE#${id}`)
  if (!r || !r.members.has(u.id)) return
  const next = r.hostId === u.id ? [...r.members].find((m) => m !== u.id) : r.hostId
  await tx([
    next
      ? [{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'SET hostId = :next ADD people :n DELETE members :m', ConditionExpression: 'hostId = :host AND contains(members, :u) AND contains(members, :next)', ExpressionAttributeValues: { ':n': -1, ':m': new Set([u.id]), ':u': u.id, ':host': r.hostId, ':next': next } } }, 'CHANGED']
      : [{ Delete: { TableName, Key: { pk: r.pk }, ConditionExpression: 'people = :one AND contains(members, :u)', ExpressionAttributeValues: { ':one': 1, ':u': u.id } } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'REMOVE rideId', ConditionExpression: 'rideId = :r', ExpressionAttributeValues: { ':r': id } } }, 'CHANGED'],
  ])
}

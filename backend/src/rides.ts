import { randomUUID } from 'node:crypto'
import { goneId } from './auth.ts'
import { PLACES, RIDE_SEATS, TALK, TALK_MAIL_MINUTES, WAYS, config } from './config.ts'
import { TableName, get, list as query, settle, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, time, won, type Body } from './input.ts'
import { notify } from './mail.ts'
import { needOpen, settings } from './settings.ts'
import { userKey, type User } from './users.ts'

export type Ride = { pk: string; id: string; hostId: string; way: 'home' | 'come'; area: string; meet: string; departAt: string; who: 'any' | 'women' | 'men'; /** 카카오톡 오픈채팅 주소. 없어도 된다. */ chat?: string; fare?: number; members: Set<string>; people: number
  /** 방 안 대화. 목록 색인에는 복사되지 않고, 방을 닫으면 함께 지워진다. */ talk?: Line[]; /** 누가 들어왔다고 방장에게 메일을 보낸 시각 */ mailedAt?: string; /** 신고로 내보낸 사람의 표시(goneId). 다시 못 들어온다. */ refused?: Set<string> }
/** by에는 구글 식별값 대신 되돌릴 수 없는 표시를 남긴다. 방을 나온 뒤 탈퇴해도 식별값이 남지 않는다. 12-28 밤에 먼저 저장된 줄에는 식별값이 있을 수 있어, 견줄 때 늘 goneId로 맞춘다. */
type Line = { by: string; at: string; text: string }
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
  const rows = (await query<Ride & { listAt: string }>('RIDE', new Date(Date.now() - GONE).toISOString())).filter((r) => !r.refused?.has(goneId(u.id)))
  // 오픈채팅 주소와 대화는 목록 색인에 없다. 들어간 방 것만 따로 읽는다.
  return Promise.all(rows.map(async (r) => {
    const joined = r.members.has(u.id), full = joined ? await get<Ride>(`RIDE#${r.id}`) : undefined
    return { id: r.id, way: r.way, area: r.area, meet: r.meet, departAt: r.listAt, who: r.who, people: r.people, host: r.hostId === u.id, joined, chat: full?.chat, talks: full && (full.talk?.length ?? 0), fare: r.fare }
  }))
}

export async function create(u: User, b: Body) {
  const s = await settings(); needOpen(s)
  const departAt = time(b.departAt), id = randomUUID()
  check(Date.parse(departAt) > Date.now() && departAt <= s.closeAt, 'BAD_TIME')
  const way = oneOf(b.way, WAYS), meet = text(b.meet, 2, 30)
  // 집으로 가는 방은 학교 근처에서만 모인다. 학교로 오는 방은 각자 동네에서 모이므로 묶지 않는다.
  check(way === 'come' || PLACES.some((p) => meet === p || meet.startsWith(p + ' ')), 'BAD_INPUT')
  const chat = b.chat === undefined || b.chat === '' ? undefined : b.chat
  check(chat === undefined || typeof chat === 'string' && chat.length < 200 && /^https:\/\/open\.kakao\.com\/[\w/?=&-]+$/.test(chat), 'BAD_CHAT')
  await tx([
    [{ Put: { TableName, Item: { pk: `RIDE#${id}`, id, hostId: u.id, way, area: text(b.area, 2, 20), meet, departAt, who: oneOf(b.who, ['any', 'women', 'men']), chat, fare: won(b.fare, 1000, 1_000_000), members: new Set([u.id]), people: 1, listKey: 'RIDE', listAt: departAt, ttl: config.purgeAt } } }, 'CHANGED'],
    await seat(u, id),
  ])
  return { id }
}

export async function join(u: User, id: string) {
  const [s, r] = await Promise.all([settings(), get<Ride>(`RIDE#${id}`)])
  if (r?.members.has(u.id)) return // 두 번 누른 것
  needOpen(s); check(r && Date.parse(r.departAt) > Date.now() && !r.refused?.has(goneId(u.id)), 'RIDE_GONE'); check(r.people < RIDE_SEATS, 'RIDE_FULL')
  // 들어왔다 나갔다를 되풀이해도 방장에게 메일이 쌓이지 않게 한다.
  const tell = quiet(r.mailedAt), at = new Date().toISOString()
  await tx([
    [{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: `ADD members :m, people :one${tell ? ' SET mailedAt = :at' : ''}`, ConditionExpression: 'attribute_exists(pk) AND people < :max AND NOT contains(refused, :mark)', ExpressionAttributeValues: { ':mark': goneId(u.id), ':m': new Set([u.id]), ':one': 1, ':max': RIDE_SEATS, ...(tell ? { ':at': at } : {}) } } }, 'RIDE_FULL'],
    await seat(u, id),
  ])
  if (tell) await notify(r.hostId)
}
/** 마지막으로 알릴 일이 있은 지 충분히 지났는지 */
const quiet = (last?: string) => !last || Date.parse(last) < Date.now() - TALK_MAIL_MINUTES * 60e3

/** 방에서 부르는 이름을 찾아 주는 함수. 이름이나 학번 대신 방장과 참여자 번호로만 부른다. 번호는 말을 꺼낸 순서라, 방장이 아니고 말한 적도 없으면 없다. */
export function namesIn(r: Ride) {
  const host = goneId(r.hostId), guests = [...new Set((r.talk ?? []).map((l) => goneId(l.by)))].filter((by) => by !== host)
  return (id: string) => { const by = goneId(id), n = guests.indexOf(by); return by === host ? '방장' : n < 0 ? undefined : `참여자 ${n + 1}` }
}
/** 방에 있는 사람에게 보이는 대화 */
export function lines(r: Ride, me?: string) {
  const name = namesIn(r), mine = me && goneId(me)
  return (r.talk ?? []).map((l) => ({ who: name(l.by)!, mine: goneId(l.by) === mine, at: l.at, text: l.text }))
}
/** 신고할 사람을 화면에서 고른 이름과 그 사람이 쓴 말의 시각으로 찾는다. 그사이 번호가 밀려 둘이 어긋나면 없다. 엉뚱한 사람을 신고하지 않게 한다. */
export function speaker(r: Ride, who: unknown, at: unknown) {
  const name = namesIn(r), l = r.talk?.find((x) => x.at === at && name(x.by) === who)
  return l && goneId(l.by)
}
async function inside(u: User, id: string) {
  const r = await get<Ride>(`RIDE#${id}`)
  check(r && r.members.has(u.id) && !gone(r), 'RIDE_GONE')
  return r
}
/** 인원도 함께 준다. 그사이 누가 들어오거나 나갔으면 화면이 방 목록을 다시 읽는다. */
export const talk = async (u: User, id: string) => { const r = await inside(u, id); return { people: r.people, lines: lines(r, u.id) } }
export async function say(u: User, id: string, b: Body) {
  const line: Line = { by: goneId(u.id), at: new Date().toISOString(), text: text(b.text, 1, TALK.letters) }, r = await inside(u, id), last = r.talk?.at(-1)
  check((r.talk?.length ?? 0) < TALK.lines, 'TALK_FULL')
  await tx([[{ Update: {
    TableName, Key: { pk: r.pk }, UpdateExpression: 'SET #talk = list_append(if_not_exists(#talk, :none), :line)', ConditionExpression: 'contains(members, :u) AND (attribute_not_exists(#talk) OR size(#talk) < :max)',
    ExpressionAttributeNames: { '#talk': 'talk' }, ExpressionAttributeValues: { ':none': [], ':line': [line], ':u': u.id, ':max': TALK.lines },
  } }, 'RIDE_GONE']])
  if (quiet(last?.at)) await notify(...[...r.members].filter((m) => m !== u.id))
  return talk(u, id)
}
/** 탈퇴하거나 막힌 사람이 지금 방에 남긴 말을 지운다. */
export const hush = (u: Pick<User, 'id'>, id: string) => settle(async () => {
  const r = await get<Ride>(`RIDE#${id}`), keep = r?.talk?.filter((l) => goneId(l.by) !== goneId(u.id))
  if (!r?.talk || !keep || keep.length === r.talk.length) return
  await tx([[{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'SET #talk = :keep', ConditionExpression: 'size(#talk) = :n', ExpressionAttributeNames: { '#talk': 'talk' }, ExpressionAttributeValues: { ':keep': keep, ':n': r.talk.length } } }, 'CHANGED']])
})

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
  if (r?.hostId === u.id) await close(r)
  else if (r) { await hush(u, r.id); await leave(u, r.id) }
}
/** 신고로 내보낸다. 방장이면 방을 닫고, 아니면 그 사람이 쓴 말만 지우고 다시 못 들어오게 한다. 이미 나간 사람이어도 된다. */
export async function expel(r: Ride, id: string) {
  if (goneId(r.hostId) === goneId(id)) return close(r)
  await tx([[{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'ADD refused :who', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':who': new Set([goneId(id)]) } } }, 'CHANGED']])
  await hush({ id }, r.id); await leave({ id }, r.id)
}
/** 방장이 나가면 남은 사람 중 하나가 방장이 된다. 혼자였으면 닫는다. */
export async function leave(u: Pick<User, 'id'>, id: string) {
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

import { goneId } from './auth.ts'
import { HARD, MAX_QUITS, config } from './config.ts'
import { TableName, get, list, quietly, settle, tx, type Step } from './db.ts'
import { Fail, check } from './errors.ts'
import { won, type Body } from './input.ts'
import { cost, link, load, type Request } from './requests.ts'
import { bumpCounts, settings } from './settings.ts'
import { findUser, userKey, type User } from './users.ts'

/** 선배가 미리 올려 둔 도움. 한 선배에 하나. 한 사람에게 max원까지, 앞으로 left명 */
type Offer = { pk: string; max: number; left: number; createdAt: string }
const key = (id: string) => ({ pk: `OFFER#${id}` })
const SAME_CLICK = 10e3

export async function mine(u: User) {
  const o = u.role === 'alumni' ? await get<Offer>(key(u.id).pk) : undefined
  return o ? { max: o.max, left: o.left } : null
}

export async function save(u: User, b: Body) {
  const s = await settings()
  // 사람 수 제한은 없다. 약속한 돈이 전체 한도를 넘을 때만 막는다.
  const max = won(b.max, 1000, s.perPerson, 'OVER_LIMIT'), left = won(b.count, 1, Math.floor(HARD.totalCap / max)), createdAt = new Date().toISOString(), tag = `${max}/${left}`
  // 두 번 눌러 두 배로 돕게 되는 일을 막는다. 첫 번째 것이 이미 이어져 사라졌어도 같은 클릭이면 다시 올리지 않는다.
  const recent = new Date(Date.now() - SAME_CLICK).toISOString()
  if (u.offerTag === tag && u.offeredAt! > recent) return
  check(!s.paused, 'PAUSED'); check(createdAt <= s.proofCloseAt, 'CLOSED'); check((u.quits ?? 0) < MAX_QUITS, 'TOO_MANY_QUITS')
  const prev = await get<Offer>(key(u.id).pk)
  const delta = max * left - (prev ? prev.max * prev.left : 0)
  const cnt = bumpCounts({ offerMaxSum: delta })
  const guard = prev
    ? { ConditionExpression: '#max = :pmax AND #left = :pleft AND createdAt = :pat', ExpressionAttributeNames: { '#max': 'max', '#left': 'left' }, ExpressionAttributeValues: { ':pmax': prev.max, ':pleft': prev.left, ':pat': prev.createdAt } }
    : { ConditionExpression: 'attribute_not_exists(pk)' }
  await tx([
    [{ Put: { TableName, Item: { ...key(u.id), max, left, createdAt, listKey: 'OFFER', listAt: createdAt, ttl: config.purgeAt }, ...guard } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'SET offeredAt = :at, offerTag = :tag', ConditionExpression: 'banned = :no AND (attribute_not_exists(offeredAt) OR offeredAt <= :recent OR offerTag <> :tag)', ExpressionAttributeValues: { ':at': createdAt, ':tag': tag, ':recent': recent, ':no': false } } }, 'CHANGED'],
    ...(cnt ? [cnt] : []),
  ])
  await matchOffer(u.id)
}

/** 이미 이어진 요청은 그대로 둔다. */
export async function cancel(u: User) {
  await settle(async () => {
    const prev = await get<Offer>(key(u.id).pk)
    const cnt = prev ? bumpCounts({ offerMaxSum: -(prev.max * prev.left) }) : null
    await tx([
      [prev
        ? { Delete: { TableName, Key: key(u.id), ConditionExpression: '#left = :left AND createdAt = :at', ExpressionAttributeNames: { '#left': 'left' }, ExpressionAttributeValues: { ':left': prev.left, ':at': prev.createdAt } } }
        : { Delete: { TableName, Key: key(u.id), ConditionExpression: 'attribute_not_exists(pk)' } },
      'CHANGED'],
      [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'REMOVE offeredAt, offerTag', ConditionExpression: 'attribute_exists(pk)' } }, 'CHANGED'],
      ...(cnt ? [cnt] : []),
    ])
  })
}

/** 요청 하나와 도움 하나를 잇는다. 남은 사람 수를 줄이는 일까지 한 트랜잭션이라 약속한 사람 수를 넘지 않는다. */
async function pair(reqId: string, sponsorId: string) {
  const [s, r, u, o] = await Promise.all([settings(), load(reqId), findUser(sponsorId), get<Offer>(key(sponsorId).pk)])
  check(o && u && !u.banned, 'OFFER_GONE'); check(cost(r) <= o.max && !r.avoid?.has(goneId(sponsorId)), 'NO_FIT')
  const same = { ConditionExpression: '#left = :left AND createdAt = :at', ExpressionAttributeNames: { '#left': 'left' } }, was = { ':left': o.left, ':at': o.createdAt }
  const use: Step = o.left > 1
    ? [{ Update: { TableName, Key: key(sponsorId), ...same, UpdateExpression: 'SET #left = :next', ExpressionAttributeValues: { ...was, ':next': o.left - 1 } } }, 'OFFER_GONE']
    : [{ Delete: { TableName, Key: key(sponsorId), ...same, ExpressionAttributeValues: was } }, 'OFFER_GONE']
  await link(r, u, s, [use], { offerMaxSum: -o.max })
}
/** 한 번에 이만큼(ms)만 잇는다. 여러 명을 약속해도 함수 제한 시간(10초)을 넘지 않고, 나머지는 화면이 30초마다 다시 읽을 때 잇는다. */
const BUDGET = 5000
/** 하나씩 잇는다. stop에 든 이유면 더 찾지 않는다. */
async function each<T>(rows: T[], one: (row: T) => Promise<void>, stop: string[], once: boolean) {
  const until = Date.now() + BUDGET
  for (const row of rows) {
    if (Date.now() > until) return
    try { await settle(() => one(row)); if (once) return } catch (e) {
      if (!(e instanceof Fail)) throw e
      if (['PAUSED', 'NOT_YET', 'CLOSED', 'TOTAL_FULL', ...stop].includes(e.code)) return
    }
  }
}
/** 기다리는 요청 하나를, 금액이 맞는 도움 중 가장 먼저 올린 것과 잇는다. */
export const matchRequest = (id: string) => quietly('match', async () => {
  const r = await get<Request>(`REQ#${id}`)
  if (r?.status !== 'open') return
  const fit = (await list<Offer>('OFFER')).filter((o) => o.max >= cost(r))
  await each(fit, (o) => pair(id, o.pk.slice('OFFER#'.length)), ['ALREADY_TAKEN', 'NOT_FOUND'], true)
})
/** 도움 하나를, 금액이 맞는 요청 중 가장 오래 기다린 것부터 잇는다. */
export const matchOffer = (sponsorId: string) => quietly('match', async () => {
  const o = await get<Offer>(key(sponsorId).pk)
  if (!o) return
  const fit = (await list<Request>('OPEN')).filter((r) => cost(r) <= o.max)
  await each(fit, (r) => pair(r.id, sponsorId), ['OFFER_GONE', 'TOO_MANY_QUITS'], false)
})

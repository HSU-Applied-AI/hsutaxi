import { randomUUID } from 'node:crypto'
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { goneId } from './auth.ts'
import { cheerText, dropCheer, showCheer } from './cheers.ts'
import { AUTO_CONFIRM_HOURS, MAX_QUITS, MISSING_MINUTES, NUDGE_HOURS, PLACES, REMATCH_HOURS, WAYS, config } from './config.ts'
import { TableName, db, get, list, quietly, settle, tx, type Step } from './db.ts'
import { Fail, check } from './errors.ts'
import { oneOf, text, won, type Body } from './input.ts'
import { cleanJpeg } from './jpeg.ts'
import { notify } from './mail.ts'
import { dropPay, keepPay, livePay, putPay } from './pay.ts'
import { settleReport, writeReport } from './reports.ts'
import { needOpen, settings, type Settings } from './settings.ts'
import { photoRemoval, type Storage } from './storage.ts'
import { SLOT, reqIds, userKey, type User } from './users.ts'

/** open 기다림 → claimed 선배가 맡음 → receipt 영수증 올림 → sent 보냄 → done 입금 확인. 그만두면 cancelled */
export type Request = {
  pk: string; id: string; version: number; status: 'open' | 'claimed' | 'receipt' | 'sent' | 'done' | 'cancelled'
  studentId: string; sponsorId?: string; sponsorSchool?: boolean; sponsorYear?: string; sponsorUniv?: string; way: 'home' | 'come'; /** 학교 쪽에서 타거나(home) 내리는(come) 곳 */ place: string; area: string; estimate: number; amount?: number
  /** app: 타고 내린 곳이 보이는 택시 앱 기록, other: 장소가 없는 종이 영수증이나 친구에게 보낸 이체 내역 */
  kind?: 'app' | 'other'; photo?: string; /** 총회 참석 사진. 입금을 확인하면 지운다. */ attend?: string; thanks?: string; thanksAt?: string
  /** 선배가 남긴 한마디. 입금을 확인하면 첫 화면에도 올린다. cheerOff: 운영자가 내려서 다시 쓸 수 없다 */
  cheer?: string; cheerOff?: boolean
  /** 선배가 영수증을 돌려보낸 이유와 시각. waitFrom: 처음 영수증을 올린 시각(돌려보내도 다시 기다리지 않게) */
  returned?: string; returnedAt?: string; waitFrom?: string; reopenedAt?: string
  /** 보냈다는데 안 들어왔다고 한 시각, 선배가 다시 확인한 시각, 그때 만든 신고, 이 일로 이미 한 번 선배를 바꿨는지, 분쟁 중 한도에 유보해 둔 금액 */
  missingAt?: string; resentAt?: string; reportId?: string; missedBefore?: boolean; held?: number
  /** 학생이나 운영자가 연결을 끊은 선배. 같은 요청을 다시 맡지 못한다. */
  refused?: Set<string>
  /** 한 번 이어졌던 선배. 미리 돕기로는 다시 잇지 않는다. */
  avoid?: Set<string>
  createdAt: string; claimedAt?: string; receiptAt?: string; sentAt?: string; /** 영수증을 올려 달라는 메일을 보낸 시각 */ nudgedAt?: string; doneAt?: string; autoDone?: boolean; listKey?: string; listAt?: string
}
export type What = 'photo' | 'attend'
type Money = { used?: number; held?: number; linked?: number; sentCount?: number; sentSum?: number; done?: number; doneSum?: number; offerMaxSum?: number }

const noSponsor = { sponsorId: undefined, sponsorSchool: undefined, sponsorYear: undefined, sponsorUniv: undefined }
/** 연결이 풀릴 때 지우는, 그 선배와의 진행 기록 */
const noProgress = { claimedAt: undefined, receiptAt: undefined, sentAt: undefined, nudgedAt: undefined, waitFrom: undefined, returned: undefined, returnedAt: undefined, missingAt: undefined, resentAt: undefined, reportId: undefined, cheer: undefined, cheerOff: undefined }
/** 선배가 맡았지만 아직 보내지 않은 상태 */
const unsent = (r: Request) => r.status === 'claimed' || r.status === 'receipt'
/** 연결을 끊어도 되는 상태. 보냈다고 한 건은 안 들어왔다는 말이 있어야 끊는다. */
export const breakable = (r: Request) => unsent(r) || (r.status === 'sent' && !!r.missingAt)
export const cost = (r: Pick<Request, 'amount' | 'estimate'>) => r.amount ?? r.estimate
/** 현재 전체 한도(used)에 잡혀 있는 이 요청의 금액. 송금 표시 후 연결이 풀리면 held를 유지해 잘못 풀리거나 이중 집계되지 않게 한다. */
export const reserved = (r: Pick<Request, 'sponsorId' | 'amount' | 'estimate' | 'held'>) => r.sponsorId ? Math.max(cost(r), r.held ?? 0) : (r.held ?? 0)
const now = () => new Date().toISOString()

/** 선배 쪽 기록에서 이 요청을 뺀다. 보낸 뒤 탈퇴한 선배는 지울 기록이 없다. */
const unlink = (r: Request, quit = false) => (r.sponsorId!.startsWith('GONE#') ? [] : [sponsor(r.sponsorId!, r.id, quit ? 'quit' : r.status === 'sent' ? 'dropSent' : 'drop')])

export async function load(id: unknown): Promise<Request> {
  const r = typeof id === 'string' ? await get<Request>(`REQ#${id}`) : undefined
  check(r, 'NOT_FOUND')
  return r
}

/** 읽은 뒤 누가 먼저 바꿨으면(version이 다르면) 실패한다. set에서 undefined인 칸은 지운다. */
export function change(r: Request, set: Partial<Request>, code = 'CHANGED'): Step {
  const names: Record<string, string> = { '#version': 'version' }, values: Record<string, unknown> = { ':v': r.version, ':one': 1 }
  const put: string[] = ['#version = #version + :one'], drop: string[] = []
  for (const [k, v] of Object.entries(set)) {
    names[`#${k}`] = k
    if (v === undefined) drop.push(`#${k}`); else { put.push(`#${k} = :${k}`); values[`:${k}`] = v }
  }
  return [{ Update: {
    TableName, Key: { pk: r.pk }, ConditionExpression: '#version = :v', ExpressionAttributeNames: names, ExpressionAttributeValues: values,
    UpdateExpression: `SET ${put.join(', ')}${drop.length ? ` REMOVE ${drop.join(', ')}` : ''}`,
  } }, code]
}
/** guard를 주면 그 한도 안일 때만 바꾼다. open이면 운영자가 멈추지 않았을 때만 */
function money(m: Money, guard?: { room: number; cap: number; open: boolean }): Step {
  const e = Object.entries(m).filter(([, v]) => v !== undefined && v !== 0) as [string, number][]
  const names = Object.fromEntries([...e.map(([k]) => [`#${k}`, k]), ...(guard ? [['#used', 'used']] : [])])
  const values = { ...Object.fromEntries(e.map(([k, v]) => [`:${k}`, v])), ...(guard ? { ':room': guard.room, ':cap': guard.cap, ...(guard.open ? { ':no': false } : {}) } : {}) }
  if (!e.length && guard) {
    const ConditionExpression = `#used <= :room AND totalCap = :cap${guard.open ? ' AND paused = :no' : ''}`
    return [{ ConditionCheck: { TableName, Key: { pk: 'SETTINGS' }, ExpressionAttributeNames: names, ExpressionAttributeValues: values, ConditionExpression } }, 'TOTAL_FULL']
  }
  return [{ Update: {
    TableName, Key: { pk: 'SETTINGS' }, UpdateExpression: 'ADD ' + e.map(([k]) => `#${k} :${k}`).join(', '),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ...(guard ? { ConditionExpression: `#used <= :room AND totalCap = :cap${guard.open ? ' AND paused = :no' : ''}` } : {}),
  } }, 'TOTAL_FULL']
}
/** 선배 쪽 기록: 맡은 목록과 아직 안 보낸 건수 */
function sponsor(id: string, reqId: string, how: 'take' | 'drop' | 'quit' | 'dropSent' | 'paid'): Step {
  const Key = userKey(id), set = new Set([reqId])
  if (how === 'take') return [{ Update: { TableName, Key, UpdateExpression: 'ADD claims :s, unsent :n', ConditionExpression: 'banned = :no AND (attribute_not_exists(quits) OR quits < :quits)', ExpressionAttributeValues: { ':s': set, ':n': 1, ':quits': MAX_QUITS, ':no': false } } }, 'CHANGED']
  if (how === 'paid') return [{ Update: { TableName, Key, UpdateExpression: 'ADD unsent :n', ExpressionAttributeValues: { ':n': -1 } } }, 'CHANGED']
  if (how === 'dropSent') return [{ Update: { TableName, Key, UpdateExpression: 'DELETE claims :s', ExpressionAttributeValues: { ':s': set } } }, 'CHANGED']
  if (how === 'quit') return [{ Update: { TableName, Key, UpdateExpression: 'ADD unsent :n, quits :one DELETE claims :s', ExpressionAttributeValues: { ':s': set, ':n': -1, ':one': 1 } } }, 'CHANGED']
  return [{ Update: { TableName, Key, UpdateExpression: 'ADD unsent :n DELETE claims :s', ExpressionAttributeValues: { ':s': set, ':n': -1 } } }, 'CHANGED']
}

export async function create(u: User, b: Body) {
  const way = oneOf(b.way, WAYS), { req, got } = SLOT[way]
  const s = await settings(); needOpen(s); check(!u[req] && !u[got], 'ALREADY_REQUESTED') // 길마다 한 번씩
  const estimate = won(b.estimate, 1000, s.perPerson, 'OVER_LIMIT'), id = randomUUID(), createdAt = now()
  check(b.attending === true, 'BAD_INPUT')
  await tx([
    [{ Put: { TableName, Item: { pk: `REQ#${id}`, id, version: 1, status: 'open', studentId: u.id, way, place: oneOf(b.place, PLACES), area: text(b.area, 2, 20), estimate, createdAt, listKey: 'OPEN', listAt: createdAt, ttl: config.purgeAt }, ConditionExpression: 'attribute_not_exists(pk)' } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: `SET ${req} = :r`, ConditionExpression: `attribute_not_exists(${req}) AND attribute_not_exists(${got}) AND banned = :no`, ExpressionAttributeValues: { ':r': id, ':no': false } } }, 'ALREADY_REQUESTED'],
  ])
  return { id }
}

/** 요청을 내린다. 학생이 취소할 때와 운영자가 신고를 처리할 때 같이 쓴다. */
export async function withdraw(r: Request, st?: Storage) {
  const { req, got } = SLOT[r.way]
  const nextHeld = r.status === 'sent' ? Math.max(r.held ?? 0, cost(r)) : r.held
  const wasSent = r.status === 'sent'
  const usedDelta = (nextHeld ?? 0) - reserved(r)
  const heldDelta = (nextHeld ?? 0) - (r.held ?? 0)
  const linkedDelta = r.sponsorId ? -1 : 0
  const markGot = r.missedBefore || wasSent
  const cleanup = photoRemoval([r.photo, r.attend, uploadKey(r, 'photo'), uploadKey(r, 'attend')])
  await tx([
    change(r, { status: 'cancelled', photo: undefined, attend: undefined, ...noSponsor, ...(wasSent ? { held: nextHeld } : {}), listKey: undefined, listAt: undefined }),
    dropPay(r.id), cleanup.step,
    [{ Update: { TableName, Key: userKey(r.studentId), UpdateExpression: `${markGot ? `SET ${got} = :y ` : ''}REMOVE ${req} ADD past :r`, ConditionExpression: `${req} = :id`, ExpressionAttributeValues: { ':r': new Set([r.id]), ':id': r.id, ...(markGot ? { ':y': true } : {}) } } }, 'CHANGED'], // 안 들어왔다고 해서 바꾼 적이 있으면 받았을 수도 있으니 새로 요청할 수 없다
    ...(usedDelta || linkedDelta || heldDelta || wasSent ? [money({ used: usedDelta, linked: linkedDelta, held: heldDelta, ...(wasSent ? { sentCount: -1, sentSum: -cost(r) } : {}) })] : []),
    ...(r.sponsorId ? unlink(r) : []),
  ])
  if (st) await cleanup.remove(st)
}
export async function cancel(u: User, id: unknown, st: Storage) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND')
  if (r.status === 'cancelled') return
  const closed = now() > (await settings()).proofCloseAt
  check((r.status === 'open' || r.status === 'claimed') && (!r.photo || closed) || (r.status === 'receipt' && closed), 'CHANGED')
  await withdraw(r, st)
}

export async function openList(u: User) {
  const rows = (await list<Request>('OPEN')).filter((r) => !r.refused?.has(goneId(u.id)))
  return rows.map((r) => ({ id: r.id, way: r.way, place: r.place, area: r.area, amount: cost(r), arrived: !!r.photo, createdAt: r.listAt }))
}

export async function claim(u: User, id: unknown) {
  const [s, r] = await Promise.all([settings(), load(id)])
  if (r.sponsorId === u.id && unsent(r)) return
  await link(r, u, s)
}
/** 선배와 요청을 잇는다. 직접 맡을 때와 미리 돕기가 같은 조건을 지킨다. more에는 함께 바뀌어야 하는 것을 넣는다. */
export async function link(r: Request, u: User, s: Settings, more: Step[] = [], extraMoney: Money = {}) {
  const delta = Math.max(cost(r), r.held ?? 0) - reserved(r), at = now()
  check(!r.refused?.has(goneId(u.id)), 'ALREADY_TAKEN')
  check(!s.paused, 'PAUSED'); check(at >= s.openAt, 'NOT_YET'); check(at <= s.proofCloseAt, 'CLOSED'); check(r.status === 'open', 'ALREADY_TAKEN'); check((u.quits ?? 0) < MAX_QUITS, 'TOO_MANY_QUITS'); check(s.used + delta <= s.totalCap, 'TOTAL_FULL')
  const ready = !!r.photo && !!(await livePay(r.id)) // 계좌가 이미 지워졌으면 학생이 다시 적어야 한다
  await tx([
    change(r, { status: ready ? 'receipt' : 'claimed', sponsorId: u.id, sponsorSchool: u.school, sponsorYear: u.studentNo, sponsorUniv: u.univ, claimedAt: at, receiptAt: ready ? at : undefined, reopenedAt: undefined, listKey: undefined, listAt: undefined }, 'ALREADY_TAKEN'),
    sponsor(u.id, r.id, 'take'),
    money({ used: delta, linked: 1, ...extraMoney }, { room: s.totalCap - delta, cap: s.totalCap, open: true }),
    ...more,
  ])
  await notify(r.studentId, more.length ? u.id : undefined) // 직접 맡은 선배는 이미 안다
}

/** 연결을 풀고 다시 목록에 올린다. refuse면 그 선배는 이 요청을 다시 맡지 못한다. quit이면 영수증을 보고 스스로 끊은 횟수에 넣는다. */
export async function reopen(r: Request, refuse = false, tell = true, quit = false) {
  const id = goneId(r.sponsorId!) // 식별값을 그대로 쌓아 두지 않는다
  const wasSent = r.status === 'sent'
  const nextHeld = wasSent ? Math.max(r.held ?? 0, cost(r)) : r.held
  const usedDelta = (nextHeld ?? 0) - reserved(r)
  const heldDelta = (nextHeld ?? 0) - (r.held ?? 0)
  await tx([change(r, { status: 'open', ...noSponsor, ...noProgress, avoid: new Set([...(r.avoid ?? []), id]), ...(refuse ? { refused: new Set([...(r.refused ?? []), id]) } : {}), ...(wasSent ? { missedBefore: true, held: nextHeld } : {}), reopenedAt: now(), listKey: 'OPEN', listAt: r.createdAt }), ...unlink(r, quit), money({ used: usedDelta, linked: -1, held: heldDelta, ...(wasSent ? { sentCount: -1, sentSum: -cost(r) } : {}) }), ...(wasSent ? await keepPay(r.id, false) : [])]) // 송금 표시 때 3일로 줄인 계좌 보관을 되돌려 다음 선배가 쓰게 한다
  if (tell) await notify(r.studentId)
}
export async function release(u: User, id: unknown) {
  const r = await load(id)
  if (r.status === 'open') return // 이미 그만 맡았다
  check(r.sponsorId === u.id, 'NOT_FOUND'); check(unsent(r), 'CHANGED')
  await reopen(r, !!r.photo, true, !!r.photo) // 영수증을 이미 봤으면 다시 맡지 못한다
}
/** 막힌 사람의 요청을 내리고, 맡고 있던 후배는 다른 선배를 찾게 한다. 보냈다고 했고 학생도 아무 말 없는 것은 그대로 둔다. */
export async function dropAll(u: User) {
  for (const id of [...reqIds(u), ...(u.claims ?? [])]) {
    const r = await get<Request>(`REQ#${id}`)
    if (r?.studentId === u.id && (r.status === 'open' || unsent(r))) await withdraw(r)
    else if (r?.sponsorId === u.id && breakable(r)) await reopen(r, true)
    else if (r?.sponsorId === u.id && r.cheer) await hideCheer(r)
  }
}
/** 영수증 마감이 지났는데 아직 안 올린 연결을 푼다. */
export async function expire(u: User) {
  const rows = (await myRows(u)).filter((r) => r.status === 'claimed')
  if (rows.length && now() > (await settings()).proofCloseAt) for (const r of rows) await reopen(r)
}
const since = (at: string) => Date.now() - Date.parse(at)
/** 안 들어왔다고 해서 바꾸는 것은 한 번뿐이다. 받고도 안 받았다고 하는 일을 막으려고 두 번째부터는 운영자가 푼다. */
const waitedEnough = (r: Request) => r.status === 'receipt'
  ? since(r.waitFrom ?? r.receiptAt!) > REMATCH_HOURS * 3600e3
  : r.status === 'sent' && !!r.missingAt && !r.missedBefore && since(r.resentAt ?? r.missingAt) > MISSING_MINUTES * 60e3
export async function rematch(u: User, id: unknown) {
  const [s, r] = await Promise.all([settings(), load(id)])
  check(r.studentId === u.id, 'NOT_FOUND')
  if (r.status === 'open' && r.photo) return
  check(now() <= s.proofCloseAt, 'CLOSED'); check(waitedEnough(r), 'CHANGED') // 마감 뒤에는 새로 맡을 선배가 없다
  await reopen(r, true, false) // 학생이 직접 눌렀으니 알리지 않는다
}

/** 올리는 곳과 보관하는 곳을 나눈다. 올리는 주소는 2분 동안 살아 있지만, 낸 사진은 다른 이름으로 옮겨 두어 바꿀 수 없다. */
export const uploadKey = (r: Request, what: What) => `receipts/new/${r.id}${what === 'photo' ? '' : '-attend'}.jpg`
/** 집으로 가는 길은 늘 참석 사진을 받는다. 학교로 오는 길은 내린 곳이 안 보이는 영수증일 때만 받는다. 화면(Student.tsx)과 같아야 한다. */
const needAttend = (r: Request, kind: Request['kind']) => r.way === 'home' || kind === 'other'
export async function uploadTicket(u: User, id: unknown, b: Body, st: Storage) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND'); check(r.status === 'claimed', 'CHANGED')
  return st.ticket(uploadKey(r, oneOf(b.what, ['photo', 'attend'])))
}
export async function submitReceipt(u: User, id: unknown, b: Body, st: Storage) {
  const [s, r] = await Promise.all([settings(), load(id)])
  check(r.studentId === u.id, 'NOT_FOUND')
  const amount = Math.min(won(b.actual, 1000, 1_000_000), r.estimate), account = String(b.account ?? '').replace(/[\s-]/g, '')
  check(/^\d{8,16}$/.test(account), 'BAD_INPUT')
  const bank = text(b.bank, 2, 20), holder = text(b.holder, 2, 20), kind = oneOf(b.kind, ['app', 'other'])
  if (r.status === 'receipt' && r.amount === amount && r.kind === kind) {
    const p = await livePay(r.id)
    if (p?.bank === bank && p.account === account && p.holder === holder) return
  }
  check(now() <= s.proofCloseAt, 'CLOSED'); check(r.status === 'claimed', 'CHANGED')
  const more = Math.max(amount, r.held ?? 0) - reserved(r) // 다시 올릴 때는 직전 금액과의 차이만 고치고, 분쟁 유보액(held) 아래로 내리지 않는다
  check(more <= 0 || s.used + more <= s.totalCap, 'TOTAL_FULL')
  // 새로 올린 사진은 확인해서 보관할 이름으로 옮긴다. 새로 올리지 않았으면 전에 낸 것을 그대로 쓴다(돌려받은 뒤 금액이나 계좌만 고칠 때).
  const need: What[] = needAttend(r, kind) ? ['photo', 'attend'] : ['photo'], keep: Partial<Record<What, string>> = {}, fresh: { key: string; body: Buffer; old: string[] }[] = []
  for (const what of need) {
    const sent = await st.read(uploadKey(r, what)), code = what === 'photo' ? 'NO_PHOTO' : 'NO_ATTEND'
    if (!sent && !r[what]) throw new Fail(code, true) // 두 번 눌러 먼저 것이 이미 옮겼을 수 있으니 다시 읽어 본다
    const body = sent && cleanJpeg(sent)
    check(!sent || body, code)
    if (body) fresh.push({ key: `receipts/${r.id}-${randomUUID()}.jpg`, body, old: [uploadKey(r, what), r[what]].filter((k) => !!k) as string[] })
    keep[what] = body ? fresh.at(-1)!.key : r[what]
  }
  const drop = keep.attend ? [] : [uploadKey(r, 'attend'), ...(r.attend ? [r.attend] : [])] // 필요 없는 참석 사진은 남기지 않는다
  for (const f of fresh) await st.write(f.key, f.body)
  try {
    await tx([change(r, { status: 'receipt', amount, kind, photo: keep.photo, attend: keep.attend, receiptAt: now(), returned: undefined, returnedAt: undefined }), putPay(r.id, { bank, account, holder }), ...(more !== 0 ? [money({ used: more }, more > 0 ? { room: s.totalCap - more, cap: s.totalCap, open: false } : undefined)] : [])])
  } catch (e) {
    if (e instanceof Fail) for (const f of fresh) await quietly('photo', () => st.remove(f.key)) // 저장됐는지 모르는 실패면 사진을 남겨 둔다
    throw e
  }
  for (const key of [...fresh.flatMap((f) => f.old), ...drop]) await quietly('photo', () => st.remove(key))
  await notify(r.sponsorId)
}
/** 선배가 이유를 적어 영수증을 돌려보낸다. 연결은 그대로고, 학생이 고쳐서 다시 올린다. */
export async function returnReceipt(u: User, id: unknown, b: Body) {
  const [s, r] = await Promise.all([settings(), load(id)]), returned = text(b.reason, 1, 100)
  check(r.sponsorId === u.id, 'NOT_FOUND')
  if (r.status === 'claimed' && r.returned === returned) return
  check(r.status === 'receipt', 'CHANGED'); check(now() <= s.proofCloseAt, 'CLOSED') // 마감 뒤에는 학생이 다시 올릴 수 없다
  await tx([change(r, { status: 'claimed', returned, returnedAt: now(), receiptAt: undefined, waitFrom: r.waitFrom ?? r.receiptAt })])
  await notify(r.studentId)
}
export const photosVisible = (r: Request) => r.status !== 'done' && r.status !== 'cancelled'

export async function photo(u: User | null, admin: boolean, id: unknown, what: What, st: Storage) {
  const r = await load(id), key = r[what]
  // 입금 확인 또는 취소 뒤에는 누구에게도 새 열람 주소를 발급하지 않는다.
  check(key && photosVisible(r) && (admin || (u && (u.id === r.studentId || u.id === r.sponsorId))), 'NOT_FOUND')
  return { url: await st.view(key) }
}

export async function markSent(u: User, id: unknown) {
  const r = await load(id)
  check(r.sponsorId === u.id, 'NOT_FOUND')
  if (r.status === 'sent' || r.status === 'done') return
  check(r.status === 'receipt', 'CHANGED')
  const sentAt = now()
  await tx([change(r, { status: 'sent', sentAt, listKey: 'SENT', listAt: sentAt }), sponsor(u.id, r.id, 'paid'), money({ sentCount: 1, sentSum: cost(r) }), ...(await keepPay(r.id, true))])
  await notify(r.studentId)
}
/** 학생: 보냈다는데 안 들어왔다. 우리는 은행 기록을 볼 수 없으므로 선배에게 다시 확인을 청하고 운영자에게도 알린다. */
export async function notReceived(u: User, id: unknown) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND')
  check(r.status === 'sent', 'CHANGED')
  if (r.missingAt) return
  const reportId = randomUUID()
  await tx([
    change(r, { missingAt: now(), reportId }),
    ...(await keepPay(r.id, false)), // 다시 보내야 할 수 있으니 해결될 때까지 둔다
    writeReport({ target: 'request', targetId: r.id, againstId: r.sponsorId!, reporterId: u.id, against: 'sponsor', reason: r.missedBefore ? '보냈다는데 안 들어왔대요. 이 학생은 두 번째예요.' : '보냈다는데 안 들어왔대요.' }, reportId),
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'ADD reportIds :idSet', ExpressionAttributeValues: { ':idSet': new Set([reportId]) } } }, 'CHANGED'],
  ])
  await notify(r.sponsorId)
}
/** 선배: 계좌와 이체 내역을 다시 확인했다. 학생이 통장을 볼 시간을 한 번 더 준다. */
export async function resent(u: User, id: unknown) {
  const r = await load(id)
  check(r.sponsorId === u.id, 'NOT_FOUND')
  if (r.status === 'done' || r.resentAt) return
  check(r.status === 'sent' && r.missingAt, 'CHANGED')
  await tx([change(r, { resentAt: now() })])
  await notify(r.studentId)
}
/** 선배: 보낸 뒤에 한마디를 남기거나 고친다. 비우면 지운다. */
export async function setCheer(u: User, id: unknown, b: Body) {
  const r = await load(id), cheer = cheerText(b.cheer)
  check(r.sponsorId === u.id, 'NOT_FOUND'); check(r.status === 'sent' || r.status === 'done', 'CHANGED')
  if (r.cheer === cheer) return
  check(!r.cheerOff, 'CHEER_OFF')
  await tx([change(r, { cheer }), ...(r.status === 'done' ? [cheer ? showCheer(r.id, cheer, r.sponsorYear, r.doneAt!) : dropCheer(r.id)] : [])])
}
/** 운영자가 한마디를 내린다. 그 선배는 이 요청에 다시 쓸 수 없다. */
export async function hideCheer(r: Request) {
  if (r.cheer) await tx([change(r, { cheer: undefined, cheerOff: true }), dropCheer(r.id)])
}
/** 입금을 확인하면 계좌와 사진 열람을 끊고 두 사진을 파기한다. 선배 송금 완료 누적(sentCount·sentSum)은 그대로 둔다. */
async function finish(r: Request, st: Storage, opts: { thanks?: string; autoDone?: boolean } = {}) {
  const doneAt = now(), cleanup = photoRemoval([r.photo, r.attend, uploadKey(r, 'photo'), uploadKey(r, 'attend')])
  await tx([
    change(r, { status: 'done', doneAt, photo: undefined, attend: undefined, held: undefined, listKey: undefined, listAt: undefined, ...(opts.autoDone ? { autoDone: true } : {}), thanks: opts.thanks }),
    dropPay(r.id), cleanup.step,
    money({ done: 1, doneSum: cost(r), ...(r.held ? { held: -r.held } : {}) }),
    ...(r.reportId ? [settleReport(r.reportId)] : []),
    ...(r.cheer ? [showCheer(r.id, r.cheer, r.sponsorYear, doneAt)] : []),
  ])
  await cleanup.remove(st)
  await (opts.autoDone ? notify(r.studentId, r.sponsorId) : notify(r.sponsorId))
}

export async function confirm(u: User, id: unknown, b: Body, st: Storage) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND')
  if (r.status === 'done') return
  check(r.status === 'sent', 'CHANGED')
  await finish(r, st, { thanks: text(b.thanks ?? '', 0, 100) || undefined })
}

/** 학생: 입금 확인(또는 자동 확인) 뒤에 선배에게 한마디를 남긴다. 한 번만 쓸 수 있다. */
export async function setThanks(u: User, id: unknown, b: Body) {
  const r = await load(id), thanks = text(b.thanks, 1, 100)
  check(r.studentId === u.id, 'NOT_FOUND'); check(r.status === 'done', 'CHANGED')
  if (r.thanks === thanks) return
  check(!r.thanks, 'CHANGED')
  await tx([change(r, { thanks, thanksAt: now() })])
  await notify(r.sponsorId)
}

/** SENT 목록이 생기기 전에 보냈다고 표시한 건을 목록에 올려 자동 확인을 받게 한다. 송금 누적은 12-28 18:25에 운영 DB에서 이미 맞췄으므로 여기서 더하지 않는다. */
async function listOldSent() {
  let start: Record<string, any> | undefined
  do {
    const p = await db.send(new ScanCommand({
      TableName, ExclusiveStartKey: start, ConsistentRead: true, ProjectionExpression: 'pk',
      FilterExpression: 'begins_with(pk, :p) AND #st = :sent AND attribute_not_exists(listKey)',
      ExpressionAttributeNames: { '#st': 'status' }, ExpressionAttributeValues: { ':p': 'REQ#', ':sent': 'sent' },
    }))
    for (const { pk } of (p.Items ?? []) as { pk: string }[]) await quietly('sent', () => settle(async () => {
      const r = await get<Request>(pk)
      if (r?.status === 'sent' && !r.listKey) await tx([change(r, { listKey: 'SENT', listAt: r.sentAt })])
    }))
    start = p.LastEvaluatedKey
  } while (start)
}

/**
 * 송금 표시 후 확인이 없는 요청을 오래된 것부터 훑는다. 한 번에 max건까지 처리하고 나머지는 다음 차례에 잇는다.
 * AUTO_CONFIRM_HOURS가 지났고 '안 들어왔어요'나 처리를 기다리는 신고(어느 쪽이 했든)가 없으면 자동으로 입금 확인하고 계좌·사진을 지운다.
 * 확인해 달라는 메일은 선배가 송금 완료를 누를 때 이미 갔다.
 */
export async function sweepSent(st: Storage, at = Date.now(), max = 25) {
  await listOldSent()
  const rows = await list<{ id: string; listAt: string }>('SENT', ' ', 500, false)
  const due = rows.filter((x) => at - Date.parse(x.listAt) >= AUTO_CONFIRM_HOURS * 3600e3)
  let confirmed = 0, skipped = 0
  if (!due.length) return { confirmed, skipped }
  const openReports = await list<{ target?: string; targetId?: string }>('REPORT')
  const disputed = new Set(openReports.filter((x) => x.target === 'request' && x.targetId).map((x) => x.targetId!))
  for (const item of due) {
    if (confirmed >= max) break // 다투는 건은 세지 않아야 뒤의 건이 밀리지 않는다
    try {
      await settle(async () => {
        const r = await get<Request>(`REQ#${item.id}`)
        if (!r || r.status !== 'sent' || !r.sentAt || r.missingAt || disputed.has(r.id)) { skipped++; return }
        if (at - Date.parse(r.sentAt) < AUTO_CONFIRM_HOURS * 3600e3) { skipped++; return }
        await finish(r, st, { autoDone: true })
        confirmed++
      })
    } catch (e) {
      if (e instanceof Fail) skipped++
      else console.error(JSON.stringify({ sweep: 'sent', error: (e as Error).name }))
    }
  }
  console.log(JSON.stringify({ sweep: 'sent', confirmed, skipped }))
  return { confirmed, skipped }
}

/**
 * 선배와 연결되고(돌려받았으면 돌려받고) NUDGE_HOURS가 지나도록 영수증을 안 올린 학생에게 알림 메일을 연결마다 한 번만 보낸다.
 * 함수 제한 시간(10초) 안에 끝나게 budget(ms)만큼만 보내고 나머지는 다음 차례에 잇는다.
 */
export async function sweepReceipts(at = Date.now(), budget = 6000) {
  const began = Date.now(), told = new Set<string>()
  let nudged = 0
  if (at > Date.parse((await settings()).proofCloseAt)) return { nudged }
  const late = (r: Pick<Request, 'claimedAt' | 'returnedAt'>) => at - Date.parse(r.returnedAt ?? r.claimedAt!) >= NUDGE_HOURS * 3600e3
  const due: string[] = []
  let start: Record<string, any> | undefined
  do {
    const p = await db.send(new ScanCommand({
      TableName, ExclusiveStartKey: start, ConsistentRead: true, ProjectionExpression: 'pk, claimedAt, returnedAt',
      FilterExpression: 'begins_with(pk, :p) AND #st = :claimed AND attribute_not_exists(nudgedAt)',
      ExpressionAttributeNames: { '#st': 'status' }, ExpressionAttributeValues: { ':p': 'REQ#', ':claimed': 'claimed' },
    }))
    due.push(...((p.Items ?? []) as Request[]).filter(late).map((r) => r.pk))
    start = p.LastEvaluatedKey
  } while (start)
  for (const pk of due) {
    if (Date.now() - began >= budget) break
    await quietly('nudge', () => settle(async () => {
      const r = await get<Request>(pk)
      if (r?.status !== 'claimed' || r.nudgedAt || !late(r)) return // 그사이 올렸거나 연결이 풀렸다
      await tx([change(r, { nudgedAt: now() })])
      nudged++
      if (!told.has(r.studentId)) { told.add(r.studentId); await notify(r.studentId) } // 두 길을 다 올린 학생에게도 한 통만
    }))
  }
  if (due.length) console.log(JSON.stringify({ sweep: 'receipt', nudged, left: due.length - nudged }))
  return { nudged }
}

export async function myRows(u: User) {
  const ids = [...reqIds(u), ...(u.claims ?? [])]
  return (await Promise.all(ids.map((i) => get<Request>(`REQ#${i}`)))).filter((r): r is Request => !!r && (r.studentId === u.id || r.sponsorId === u.id))
}
export async function mine(u: User) {
  const rows = await myRows(u)
  const open = rows.some(waitedEnough) && now() <= (await settings()).proofCloseAt
  // 계좌는 본인과, 지금 보낼 차례이거나 보낸 선배에게만 보인다. 막힌 사람에게는 보이지 않는다.
  const see = (r: Request) => !u.banned && r.status !== 'done' && r.status !== 'cancelled' && (r.studentId === u.id || r.status === 'receipt' || r.status === 'sent')
  return Promise.all(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(async (r) => {
    const activeSponsor = r.studentId === u.id && r.sponsorId && (r.status === 'claimed' || r.status === 'receipt' || r.status === 'sent')
      ? await get<User>(userKey(r.sponsorId).pk)
      : undefined
    return {
      id: r.id, way: r.way, place: r.status === 'done' && r.sponsorId === u.id ? '' : r.place, area: r.status === 'done' && r.sponsorId === u.id ? '' : r.area, estimate: r.estimate, amount: r.amount, status: r.status, sponsorSchool: r.sponsorSchool, sponsorYear: r.sponsorYear, sponsorUniv: r.sponsorUniv, ...(activeSponsor?.away ? { sponsorAway: true } : {}), kind: r.kind, hasPhoto: photosVisible(r) && !!r.photo, hasAttend: photosVisible(r) && !!r.attend, thanks: r.thanks, thanksAt: r.thanksAt,
      createdAt: r.createdAt, claimedAt: r.claimedAt, receiptAt: r.receiptAt, sentAt: r.sentAt, doneAt: r.doneAt, autoDone: r.autoDone, returned: r.returned, returnedAt: r.returnedAt, reopenedAt: r.reopenedAt, missingAt: r.missingAt, resentAt: r.resentAt, canRematch: r.studentId === u.id && open && waitedEnough(r), missedBefore: r.studentId === u.id ? r.missedBefore : undefined,
      ...(r.sponsorId === u.id ? { cheer: r.cheer, cheerOff: r.cheerOff } : {}),
      ...(see(r) ? await livePay(r.id) : {}),
    }
  }))
}

import { randomUUID } from 'node:crypto'
import { MAX_UNSENT_CLAIMS, REMATCH_HOURS, config } from './config.ts'
import { TableName, get, list, tx } from './db.ts'
import { check } from './errors.ts'
import { text, won, type Body } from './input.ts'
import { needOpen, settings } from './settings.ts'
import type { Storage } from './storage.ts'
import { userKey, type User } from './users.ts'

/** open 기다림 → claimed 선배가 맡음 → receipt 영수증 올림 → sent 보냄 → done 입금 확인. 그만두면 cancelled */
export type Request = {
  pk: string; id: string; version: number; status: 'open' | 'claimed' | 'receipt' | 'sent' | 'done' | 'cancelled'
  studentId: string; sponsorId?: string; sponsorSchool?: boolean; sponsorYear?: string; sponsorDept?: string; area: string; estimate: number; amount?: number
  photo?: string; bank?: string; account?: string; holder?: string; thanks?: string
  createdAt: string; claimedAt?: string; receiptAt?: string; sentAt?: string; doneAt?: string; listKey?: string; listAt?: string
}
type Money = { used?: number; linked?: number; done?: number; doneSum?: number }

const noSponsor = { sponsorId: undefined, sponsorSchool: undefined, sponsorYear: undefined, sponsorDept: undefined }
const cost = (r: Request) => r.amount ?? r.estimate
const now = () => new Date().toISOString()

export async function load(id: unknown): Promise<Request> {
  const r = typeof id === 'string' ? await get<Request>(`REQ#${id}`) : undefined
  check(r, 'NOT_FOUND')
  return r
}

/** 읽은 뒤 누가 먼저 바꿨으면(version이 다르면) 실패한다. set에서 undefined인 칸은 지운다. */
function change(r: Request, set: Partial<Request>, code = 'CHANGED'): Parameters<typeof tx>[0][number] {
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
function money(m: Money, guard?: { room: number; cap: number }): Parameters<typeof tx>[0][number] {
  const e = Object.entries(m)
  return [{ Update: {
    TableName, Key: { pk: 'SETTINGS' }, UpdateExpression: 'ADD ' + e.map(([k]) => `#${k} :${k}`).join(', '),
    ExpressionAttributeNames: Object.fromEntries([...e.map(([k]) => [`#${k}`, k]), ...(guard ? [['#used', 'used']] : [])]),
    ExpressionAttributeValues: { ...Object.fromEntries(e.map(([k, v]) => [`:${k}`, v])), ...(guard ? { ':room': guard.room, ':cap': guard.cap, ':no': false } : {}) },
    ...(guard ? { ConditionExpression: '#used <= :room AND totalCap = :cap AND paused = :no' } : {}),
  } }, 'TOTAL_FULL']
}
/** 선배 쪽 기록: 맡은 목록과 아직 안 보낸 건수 */
function sponsor(id: string, reqId: string, how: 'take' | 'drop' | 'paid'): Parameters<typeof tx>[0][number] {
  const Key = userKey(id), set = new Set([reqId])
  if (how === 'take') return [{ Update: { TableName, Key, UpdateExpression: 'ADD claims :s, unsent :n', ConditionExpression: 'unsent < :max AND banned = :no', ExpressionAttributeValues: { ':s': set, ':n': 1, ':max': MAX_UNSENT_CLAIMS, ':no': false } } }, 'TOO_MANY_CLAIMS']
  if (how === 'paid') return [{ Update: { TableName, Key, UpdateExpression: 'ADD unsent :n', ExpressionAttributeValues: { ':n': -1 } } }, 'CHANGED']
  return [{ Update: { TableName, Key, UpdateExpression: 'ADD unsent :n DELETE claims :s', ExpressionAttributeValues: { ':s': set, ':n': -1 } } }, 'CHANGED']
}

export async function create(u: User, b: Body) {
  const s = await settings(); needOpen(s)
  const estimate = won(b.estimate, 1000, s.perPerson, 'OVER_LIMIT'), id = randomUUID(), createdAt = now()
  check(b.attending === true, 'BAD_INPUT')
  await tx([
    [{ Put: { TableName, Item: { pk: `REQ#${id}`, id, version: 1, status: 'open', studentId: u.id, area: text(b.area, 2, 20), estimate, createdAt, listKey: 'OPEN', listAt: createdAt, ttl: config.purgeAt }, ConditionExpression: 'attribute_not_exists(pk)' } }, 'CHANGED'],
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'SET requestId = :r', ConditionExpression: 'attribute_not_exists(requestId) AND banned = :no', ExpressionAttributeValues: { ':r': id, ':no': false } } }, 'ALREADY_REQUESTED'],
  ])
  return { id }
}

/** 요청을 내린다. 학생이 취소할 때와 운영자가 신고를 처리할 때 같이 쓴다. */
export async function withdraw(r: Request) {
  await tx([
    change(r, { status: 'cancelled', ...noSponsor, listKey: undefined, listAt: undefined, bank: undefined, account: undefined, holder: undefined }),
    [{ Update: { TableName, Key: userKey(r.studentId), UpdateExpression: 'REMOVE requestId' } }, 'CHANGED'],
    ...(r.sponsorId ? [money({ used: -cost(r), linked: -1 }), sponsor(r.sponsorId, r.id, 'drop')] : []),
  ])
}
export async function cancel(u: User, id: unknown) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND'); check((r.status === 'open' || r.status === 'claimed') && !r.photo, 'CHANGED')
  await withdraw(r)
}

export async function openList() {
  const rows = await list<Request>('OPEN')
  return rows.map((r) => ({ id: r.id, area: r.area, amount: cost(r), arrived: !!r.photo, createdAt: r.createdAt }))
}

export async function claim(u: User, id: unknown) {
  const [s, r] = await Promise.all([settings(), load(id)])
  check(!s.paused, 'PAUSED'); check(now() <= s.proofCloseAt, 'CLOSED'); check(r.status === 'open', 'ALREADY_TAKEN'); check(s.used + cost(r) <= s.totalCap, 'TOTAL_FULL')
  const at = now()
  await tx([
    change(r, { status: r.photo ? 'receipt' : 'claimed', sponsorId: u.id, sponsorSchool: u.school, sponsorYear: u.studentNo, sponsorDept: u.dept, claimedAt: at, receiptAt: r.photo ? at : undefined, listKey: undefined, listAt: undefined }, 'ALREADY_TAKEN'),
    sponsor(u.id, r.id, 'take'),
    money({ used: cost(r), linked: 1 }, { room: s.totalCap - cost(r), cap: s.totalCap }),
  ])
}

export async function reopen(r: Request) {
  await tx([change(r, { status: 'open', ...noSponsor, claimedAt: undefined, listKey: 'OPEN', listAt: r.createdAt }), sponsor(r.sponsorId!, r.id, 'drop'), money({ used: -cost(r), linked: -1 })])
}
export async function release(u: User, id: unknown) {
  const r = await load(id)
  check(r.sponsorId === u.id, 'NOT_FOUND'); check(r.status === 'claimed' || r.status === 'receipt', 'CHANGED')
  await reopen(r)
}
const canRematch = (r: Request) => r.status === 'receipt' && Date.now() - Date.parse(r.receiptAt!) > REMATCH_HOURS * 3600e3
export async function rematch(u: User, id: unknown) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND'); check(canRematch(r), 'CHANGED')
  await reopen(r)
}

const photoKey = (r: Request) => `receipts/${r.id}.jpg`
export async function uploadTicket(u: User, id: unknown, st: Storage) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND'); check(r.status === 'claimed', 'CHANGED')
  return st.ticket(photoKey(r))
}
export async function submitReceipt(u: User, id: unknown, b: Body, st: Storage) {
  const [s, r] = await Promise.all([settings(), load(id)])
  check(r.studentId === u.id, 'NOT_FOUND'); check(now() <= s.proofCloseAt, 'CLOSED'); check(r.status === 'claimed', 'CHANGED')
  const amount = Math.min(won(b.actual, 1000, 1_000_000), r.estimate), account = String(b.account ?? '').replace(/[\s-]/g, '')
  check(/^\d{8,16}$/.test(account), 'BAD_INPUT')
  const bank = text(b.bank, 2, 20), holder = text(b.holder, 2, 20)
  check(await st.exists(photoKey(r)), 'NO_PHOTO')
  await tx([change(r, { status: 'receipt', amount, photo: photoKey(r), receiptAt: now(), bank, account, holder }), money({ used: amount - r.estimate })])
}
export async function photo(u: User | null, admin: boolean, id: unknown, st: Storage) {
  const r = await load(id)
  check(r.photo && (admin || (u && (r.studentId === u.id || r.sponsorId === u.id))), 'NOT_FOUND')
  return { url: await st.view(r.photo) }
}

export async function markSent(u: User, id: unknown) {
  const r = await load(id)
  check(r.sponsorId === u.id, 'NOT_FOUND'); check(r.status === 'receipt', 'CHANGED')
  await tx([change(r, { status: 'sent', sentAt: now() }), sponsor(u.id, r.id, 'paid')])
}
/** 입금을 확인하는 순간 계좌 정보를 지운다. */
export async function confirm(u: User, id: unknown, b: Body) {
  const r = await load(id)
  check(r.studentId === u.id, 'NOT_FOUND'); check(r.status === 'sent', 'CHANGED')
  await tx([change(r, { status: 'done', doneAt: now(), bank: undefined, account: undefined, holder: undefined, thanks: text(b.thanks ?? '', 0, 100) || undefined }), money({ done: 1, doneSum: cost(r) })])
}

export async function mine(u: User) {
  const ids = [...(u.requestId ? [u.requestId] : []), ...(u.claims ?? [])]
  const rows = (await Promise.all(ids.map((i) => get<Request>(`REQ#${i}`)))).filter((r): r is Request => !!r && (r.studentId === u.id || r.sponsorId === u.id))
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({
    id: r.id, area: r.area, estimate: r.estimate, amount: r.amount, status: r.status, sponsorSchool: r.sponsorSchool, sponsorYear: r.sponsorYear, sponsorDept: r.sponsorDept, hasPhoto: !!r.photo, thanks: r.thanks,
    createdAt: r.createdAt, receiptAt: r.receiptAt, sentAt: r.sentAt, canRematch: r.studentId === u.id && canRematch(r), bank: r.bank, account: r.account, holder: r.holder,
  }))
}

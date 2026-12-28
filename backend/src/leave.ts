import { goneId, type Session } from './auth.ts'
import { dropCheer } from './cheers.ts'
import { config } from './config.ts'
import { TableName, get, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { cancel as dropOffer } from './offers.ts'
import { change, myRows, uploadKey, withdraw, type Request } from './requests.ts'
import * as rides from './rides.ts'
import { bumpCounts, settings } from './settings.ts'
import { photoRemoval, type Storage } from './storage.ts'
import { dropPay } from './pay.ts'
import { SLOT, userKey, type Gone, type User } from './users.ts'
import type { Inquiry } from './inquiries.ts'
import type { Report } from './reports.ts'

/** 막힌 사람이나 이미 받은 사람이 탈퇴했다 다시 와도 알아볼 수 있게 남긴다. */
export const markGone = (id: string, m: Gone): Step => {
  const on = Object.entries(m).filter(([, v]) => v)
  return [{ Update: { TableName, Key: { pk: goneId(id) }, UpdateExpression: `SET #ttl = :ttl${on.map(([k]) => `, ${k} = :${k}`).join('')}`, ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':ttl': config.purgeAt, ...Object.fromEntries(on.map(([k, v]) => [`:${k}`, v])) } } }, 'CHANGED']
}

/**
 * 탈퇴. 앞의 정리가 끝난 뒤 마지막 한 트랜잭션에서 사람 기록을 지운다.
 * 그사이 새로 이어지거나 방에 들어가면 마지막 조건이 깨져 처음부터 다시 확인한다. 중간에 끊겨도 다시 누르면 이어진다.
 */
export async function leave(s: Session | null, st: Storage) {
  check(s, 'LOGIN_REQUIRED')
  const before = await get<User>(userKey(s.id).pk)
  if (!before) return
  const afterProof = before.role === 'student' && new Date().toISOString() > (await settings()).proofCloseAt
  const unsent = (r: Request) => r.status === 'claimed' || r.status === 'receipt'
  const linked = (r: Request) => unsent(r) || (r.status === 'sent' && r.studentId === s.id)
  const rows = await myRows(before)
  const canWithdraw = (r: Request) => r.studentId === s.id && (r.status === 'open' || (afterProof && unsent(r)))
  check(!rows.some((r) => linked(r) && !canWithdraw(r)), 'STILL_LINKED')
  for (const r of rows) if (canWithdraw(r)) await withdraw(r, st)
  if (before.role === 'alumni') await dropOffer(before)
  if (before.rideId) { await rides.hush(before, before.rideId); await rides.leave(before, before.rideId) }

  const u = await get<User>(userKey(s.id).pk)
  if (!u) return
  const now = await myRows(u), past = await Promise.all([...(u.past ?? [])].map((id) => get<Request>(`REQ#${id}`)))
  check(!now.some((r) => linked(r) || r.status === 'open'), 'STILL_LINKED')
  const mine = [...new Map([...now, ...past].filter((r): r is Request => !!r).map((r) => [r.id, r])).values()]
    .filter((r) => r.studentId === u.id || r.sponsorId === u.id)
  const cuts = mine.map((r) => {
    if (r.studentId !== u.id) return {
      steps: [change(r, { sponsorId: goneId(u.id), cheer: undefined }), ...(r.cheer ? [dropCheer(r.id)] : [])],
    }
    const cleanup = photoRemoval([r.photo, r.attend, uploadKey(r, 'photo'), uploadKey(r, 'attend')])
    const cut: Step = r.status === 'cancelled' && !r.held
      ? [{ Delete: { TableName, Key: { pk: r.pk }, ConditionExpression: '#v = :v', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':v': r.version } } }, 'CHANGED']
      : change(r, { studentId: goneId(u.id), photo: undefined, attend: undefined, thanks: undefined })
    return { steps: [cut, dropPay(r.id), cleanup.step], cleanup }
  })
  // 오래된 기록부터 나눠 정리한다. 각 묶음에는 나중에 다시 지울 사진 주소도 함께 남긴다.
  for (let i = 20; i < cuts.length; i += 20) {
    const batch = cuts.slice(i, i + 20)
    await tx(batch.flatMap((r) => r.steps))
    await Promise.all(batch.map((r) => r.cleanup?.remove(st)))
  }
  const inqs = (await Promise.all([...(u.inquiryIds ?? [])].map((id) => get<Inquiry>(`INQ#${id}`))))
    .filter((r): r is Inquiry => !!r && r.authorId === u.id)
  const inquirySteps: Step[] = inqs.map((r) => r.secret
    ? [{ Delete: { TableName, Key: { pk: r.pk }, ConditionExpression: 'authorId = :u', ExpressionAttributeValues: { ':u': u.id } } }, 'CHANGED']
    : [{ Update: { TableName, Key: { pk: r.pk }, UpdateExpression: 'SET authorId = :gone', ConditionExpression: 'authorId = :u', ExpressionAttributeValues: { ':u': u.id, ':gone': goneId(u.id) } } }, 'CHANGED'])
  const reps = (await Promise.all([...(u.reportIds ?? [])].map((id) => get<Report>(`REPORT#${id}`))))
    .filter((r): r is Report => !!r && r.reporterId === u.id)
  const reportSteps: Step[] = reps.map((r) => [{
    Update: {
      TableName, Key: { pk: r.pk },
      UpdateExpression: 'REMOVE reporterId',
      ConditionExpression: 'reporterId = :u',
      ExpressionAttributeValues: { ':u': u.id },
    },
  }, 'CHANGED'])
  const got = (w: 'home' | 'come') => u[SLOT[w].got] || now.some((r) => r.studentId === u.id && r.way === w && r.status === 'done')
  const gone: Gone = { homeGot: got('home'), comeGot: got('come'), banned: u.banned, quits: u.quits }, keys = ['homeReq', 'comeReq', 'rideId', 'claims', 'past', 'inquiryIds', 'reportIds'] as const
  const still = (k: (typeof keys)[number]) => (u[k] ? `${k} = :${k}` : `attribute_not_exists(${k})`)
  const off = u.role === 'alumni' ? await get<{ max: number; left: number; createdAt: string }>(`OFFER#${u.id}`) : undefined
  const cnt = bumpCounts({
    ...(u.role === 'student' && u.school ? { students: -1 } : u.role === 'alumni' ? { alumni: -1 } : {}),
    ...(off ? { offerMaxSum: -(off.max * off.left) } : {}),
  })
  await tx([
    [{ Delete: { TableName, Key: userKey(u.id), ConditionExpression: `${u.quits ? 'quits = :quits' : 'attribute_not_exists(quits)'} AND unsent = :zero AND banned = :b AND ${keys.map(still).join(' AND ')}`, ExpressionAttributeValues: { ':zero': 0, ':b': u.banned, ...(u.quits ? { ':quits': u.quits } : {}), ...Object.fromEntries(keys.filter((k) => u[k]).map((k) => [`:${k}`, u[k]])) } } }, 'STILL_LINKED'],
    [off
      ? { Delete: { TableName, Key: { pk: `OFFER#${u.id}` }, ConditionExpression: '#max = :omax AND #left = :oleft AND createdAt = :oat', ExpressionAttributeNames: { '#max': 'max', '#left': 'left' }, ExpressionAttributeValues: { ':omax': off.max, ':oleft': off.left, ':oat': off.createdAt } } }
      : { Delete: { TableName, Key: { pk: `OFFER#${u.id}` }, ConditionExpression: 'attribute_not_exists(pk)' } },
    'CHANGED'],
    ...(cnt ? [cnt] : []),
    ...(Object.values(gone).some(Boolean) ? [markGone(u.id, gone)] : []),
    ...inquirySteps,
    ...reportSteps,
    ...cuts.slice(0, 20).flatMap((r) => r.steps),
  ])
  await Promise.all(cuts.slice(0, 20).map((r) => r.cleanup?.remove(st)))
}

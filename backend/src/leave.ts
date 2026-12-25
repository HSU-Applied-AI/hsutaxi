import { goneId, type Session } from './auth.ts'
import { dropCheer } from './cheers.ts'
import { config } from './config.ts'
import { TableName, get, quietly, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { cancel as dropOffer } from './offers.ts'
import { change, myRows, uploadKey, withdraw, type Request } from './requests.ts'
import * as rides from './rides.ts'
import { bumpCounts } from './settings.ts'
import type { Storage } from './storage.ts'
import { SLOT, userKey, type Gone, type User } from './users.ts'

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
  const linked = (r: Request) => r.status === 'claimed' || r.status === 'receipt' || (r.status === 'sent' && r.studentId === s.id)
  const rows = await myRows(before)
  check(!rows.some(linked), 'STILL_LINKED')
  for (const r of rows) if (r.status === 'open') await withdraw(r)
  if (before.role === 'alumni') await dropOffer(before)
  if (before.rideId) await rides.leave(before, before.rideId)

  const u = await get<User>(userKey(s.id).pk)
  if (!u) return
  const now = await myRows(u), past = await Promise.all([...(u.past ?? [])].map((id) => get<Request>(`REQ#${id}`)))
  check(!now.some((r) => linked(r) || r.status === 'open'), 'STILL_LINKED')
  const mine = [...now, ...past].filter((r): r is Request => !!r), photos = mine.filter((r) => r.studentId === u.id).flatMap((r) => [uploadKey(r, 'photo'), uploadKey(r, 'attend'), r.photo, r.attend]).filter((k) => !!k) as string[]
  // 한 트랜잭션은 100건까지다. 넘치는 옛 기록은 먼저 뗀다.
  const cut = mine.map((r) => change(r, r.studentId === u.id ? { studentId: goneId(u.id), photo: undefined, attend: undefined } : { sponsorId: goneId(u.id), cheer: undefined }))
  const cheers = mine.filter((r) => r.sponsorId === u.id && r.cheer).map((r) => dropCheer(r.id)) // 남긴 한마디도 첫 화면에서 내린다
  for (let i = 0; i < cheers.length; i += 90) await tx(cheers.slice(i, i + 90))
  for (let i = 90; i < cut.length; i += 90) await tx(cut.slice(i, i + 90))
  const got = (w: 'home' | 'come') => u[SLOT[w].got] || now.some((r) => r.studentId === u.id && r.way === w && r.status === 'done')
  const gone: Gone = { homeGot: got('home'), comeGot: got('come'), banned: u.banned, quits: u.quits }, keys = ['homeReq', 'comeReq', 'rideId'] as const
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
    ...cut.slice(0, 90),
  ])
  for (const key of photos) await quietly('photo', () => st.remove(key))
}

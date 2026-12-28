import { randomUUID } from 'node:crypto'
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { goneId, isReviewKey, reviewKey } from './auth.ts'
import { adminCheers } from './cheers.ts'
import { waitingCount as waitingInquiries } from './inquiries.ts'
import { TableName, db, get, list, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'
import { markGone } from './leave.ts'
import { notify } from './mail.ts'
import { cancel as dropOffer } from './offers.ts'
import { writeReport, type Report } from './reports.ts'
import { breakable, cost, dropAll, photo, photosVisible, reopen, withdraw, type Request, type What } from './requests.ts'
import { evict, expel, lines, namesIn, speaker, type Ride } from './rides.ts'
import { publicState, settings } from './settings.ts'
import type { Storage } from './storage.ts'
import { byMark, userKey, type User } from './users.ts'

const MAX_REPORTS = 10
const find = (r: Pick<Report, 'target' | 'targetId'>): Promise<Request | Ride | undefined> => (r.target === 'request' ? get<Request>(`REQ#${r.targetId}`) : get<Ride>(`RIDE#${r.targetId}`))

/** 방 신고의 대상. 방 안에서는 말한 사람을 골라 신고하고, 고른 말이 없으면(방 밖이거나 방장이 아직 말이 없으면) 방장이다. */
async function accused(u: User, r: Ride, b: Body): Promise<['host' | 'guest', string]> {
  if (b.at === undefined) return ['host', r.hostId]
  check(r.members.has(u.id), 'NOT_FOUND')
  const mark = speaker(r, b.who, b.at)
  check(mark, 'CHANGED')
  return [mark === goneId(r.hostId) ? 'host' : 'guest', [...r.members].find((id) => goneId(id) === mark) ?? await byMark(mark)]
}
export async function report(u: User, b: Body) {
  const target = oneOf(b.target, ['request', 'ride']), targetId = text(b.id, 36, 36)
  const t = await find({ target, targetId })
  check(u.reports < MAX_REPORTS, 'TOO_MANY')
  check(t, 'NOT_FOUND')
  // 학생이 자기 요청을 신고하면 상대는 맡은 선배다
  const [against, againstId] = 'hostId' in t ? await accused(u, t, b) : t.studentId === u.id ? ['sponsor', t.sponsorId] as const : ['student', t.studentId] as const
  check(againstId && againstId !== u.id, 'BAD_INPUT')
  const id = randomUUID()
  await tx([
    writeReport({ target, targetId, againstId, reporterId: u.id, against, reason: text(b.reason, 2, 200) }, id),
    [{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'ADD reports :one, reportIds :idSet', ConditionExpression: 'reports < :max', ExpressionAttributeValues: { ':one': 1, ':max': MAX_REPORTS, ':idSet': new Set([id]) } } }, 'TOO_MANY'],
  ])
}

/** 입금 다툼의 진행 기록. 계좌와 이름은 싣지 않는다. 시각은 이 신고가 가리키는 선배와의 것일 때만 싣는다. 일반 신고로 미입금을 알린 것도 보낸 뒤에 들어왔으면 싣는다. */
function progress(r: Report & { listAt: string }, t: Request) {
  const same = r.against === 'sponsor' && !!r.againstId && !!t.sponsorId && !!t.sentAt && goneId(t.sponsorId) === goneId(r.againstId) && r.listAt >= t.sentAt
  if (!same && !t.missedBefore) return undefined
  return { amount: cost(t), status: t.status, switched: !!t.missedBefore, ...(same ? { sentAt: t.sentAt, missingAt: t.missingAt, resentAt: t.resentAt } : {}) }
}

/** 답장을 받을 사람. 신고자를 적기 전에 들어온 신고는 학생이 자기 요청의 선배를 신고한 것만 누군지 안다. 탈퇴했으면 받을 사람이 없다. */
function reporterOf(r: Report, t: Request | Ride | undefined) {
  const id = r.reporterId ?? (r.against === 'sponsor' && t && !('hostId' in t) ? t.studentId : undefined)
  return id?.startsWith('GONE#') ? undefined : id
}

/** 방 신고면 그 방에서 부르는 이름(방장, 참여자 2) */
const whom = (r: Report, t: Request | Ride | undefined) => (t && 'hostId' in t && r.againstId ? namesIn(t)(r.againstId) : undefined)
const proofOf = (t: Request | Ride | undefined) => { const p = t && !('hostId' in t) && photosVisible(t) ? t : undefined; return { hasPhoto: !!p?.photo, hasAttend: !!p?.attend } }

/** 단톡방에 알릴 새 신고. 이름·신고 내용·사진은 싣지 않고, 로그인해야 열리는 확인 링크의 열쇠만 준다. */
export async function reportAlerts(seen: (reports: Report[]) => Promise<void>) {
  const reports = await list<Report & { listAt: string }>('REPORT')
  await seen(reports)
  return { reports: await Promise.all(reports.map(async (r) => {
    const t = await find(r), q = t && !('hostId' in t) ? t : undefined
    return { id: r.id, key: reviewKey(r.id), target: r.target, against: r.against, createdAt: r.listAt, way: t?.way, amount: q && cost(q), kind: q?.kind, status: q?.status, missing: !!q?.missingAt, ...proofOf(t) }
  })) }
}

/** 링크를 받은 팀원이 신고 하나를 본다. 로그인한 사람만, 처리가 끝나지 않은 신고만 열리고 볼 때마다 기록한다. 계좌와 이름은 싣지 않는다. */
async function openReview(id: string, key: unknown) {
  check(isReviewKey(id, key), 'NOT_FOUND')
  const r = await get<Report & { listAt: string }>(`REPORT#${id}`)
  check(r && !r.resolvedAs, 'NOT_FOUND')
  return { r, t: await find(r) }
}
type See = (about: (string | undefined)[], targetId: string) => Promise<void>
export async function review(id: string, key: unknown, seen: See) {
  const { r, t } = await openReview(id, key), q = t && !('hostId' in t) ? t : undefined
  await seen([r.againstId], r.id)
  return { id: r.id, target: r.target, against: r.against, whom: whom(r, t), reason: r.reason, createdAt: r.listAt, area: t?.area, way: t?.way, place: q?.place, estimate: q?.estimate, amount: q?.amount, kind: q?.kind, status: q?.status, receiptAt: q?.receiptAt, returned: q?.returned, ...proofOf(t), progress: q ? progress(r, q) : undefined, talk: t && 'hostId' in t ? lines(t).slice(-50).map(({ who, at, text }) => ({ who, at, text })) : undefined }
}
export async function reviewPhoto(id: string, key: unknown, what: What, st: Storage, seen: See) {
  const { r, t } = await openReview(id, key)
  check(t && !('hostId' in t), 'NOT_FOUND')
  await seen([t.studentId], t.id)
  return photo(null, true, r.targetId, what, st)
}

/** 운영 화면용 단계별 건수·금액. 개인정보 없이 상태와 금액 칸만 읽는다. */
type StageKey = Request['status']
type StageStat = { count: number; sum: number }
async function stageCounts(): Promise<Record<StageKey, StageStat>> {
  const out: Record<StageKey, StageStat> = {
    open: { count: 0, sum: 0 },
    claimed: { count: 0, sum: 0 },
    receipt: { count: 0, sum: 0 },
    sent: { count: 0, sum: 0 },
    done: { count: 0, sum: 0 },
    cancelled: { count: 0, sum: 0 },
  }
  let start: Record<string, any> | undefined
  do {
    const r = await db.send(new ScanCommand({
      TableName,
      FilterExpression: 'begins_with(pk, :p)',
      ProjectionExpression: '#st, estimate, amount',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: { ':p': 'REQ#' },
      ExclusiveStartKey: start,
    }))
    for (const item of (r.Items ?? []) as Partial<Request>[]) {
      if (item.status && item.status in out) {
        out[item.status].count += 1
        out[item.status].sum += cost({ estimate: item.estimate ?? 0, amount: item.amount })
      }
    }
    start = r.LastEvaluatedKey
  } while (start)
  return out
}

export async function overview(seen: (reports: Report[]) => Promise<void>) {
  const [state, s, reports, cheers, inquiriesWaiting, stages] = await Promise.all([publicState(true), settings(), list<Report & { listAt: string }>('REPORT'), adminCheers(), waitingInquiries(), stageCounts()])
  await seen(reports)
  const rows = await Promise.all(reports.map(async (r) => {
    const t = await find(r)
    return { id: r.id, target: r.target, targetId: r.targetId, reason: r.reason, createdAt: r.listAt, area: t?.area, ...proofOf(t), against: r.against, whom: whom(r, t), canReply: !!reporterOf(r, t), progress: t && !('hostId' in t) ? progress(r, t) : undefined }
  }))
  return { ...state, used: s.used, held: s.held ?? 0, rev: s.rev, reports: rows, cheers, inquiriesWaiting, stages }
}

/** 가입해 있는 사람을 막고, 그 사람의 요청·맡은 후배·미리 돕기·합승 방을 정리한다. */
export async function shut(id: string) {
  await tx([[{ Update: { TableName, Key: userKey(id), UpdateExpression: 'SET banned = :y', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':y': true } } }, 'CHANGED']])
  const u = await get<User>(userKey(id).pk)
  check(u, 'CHANGED')
  if (u.banCleaned) return
  await dropOffer(u); await dropAll(u); await evict(u)
  // 마지막 단계까지 끝난 계정에만 표시한다. 탈퇴 후 새로 생긴 계정에는 쓰지 않는다.
  await tx([[{ Update: { TableName, Key: userKey(id), UpdateExpression: 'SET banCleaned = :y', ConditionExpression: 'banned = :y AND createdAt = :at', ExpressionAttributeValues: { ':y': true, ':at': u.createdAt } } }, 'CHANGED']])
}

/** skip 넘김 · hide 글 내림(같이 타기 방의 참여자면 그 사람만 내보냄) · ban 글 내리고 이용 막음(그 사람의 다른 요청·맡은 후배·합승 방도 정리). 보냈다고 한 요청은 그 뒤에 학생이 신고했을 때만 선배와 끊는다. */
export async function resolve(id: string, b: Body) {
  const action = oneOf(b.action, ['skip', 'hide', 'ban']), r = await get<Report>(`REPORT#${id}`)
  const reply = b.reply === undefined || b.reply === null ? '' : text(b.reply, 0, 300)
  check(r, 'NOT_FOUND')
  if (r.resolvedAs) return check(r.resolvedAs === action, 'CHANGED') // 다른 운영자가 먼저 처리했다
  const who = r.againstId!, found = await find(r)
  const rawTo = reply ? reporterOf(r, found) : undefined
  const to = rawTo && (await get<User>(userKey(rawTo).pk)) ? rawTo : undefined
  if (action === 'ban') {
    // 먼저 막아야 정리하는 사이에 새로 올리거나 맡지 못한다. 중간에 끊겨도 신고가 남아 있어 다시 누르면 이어진다.
    // 이미 탈퇴했으면 다시 가입하지 못하게만 한다.
    if (!(await get<User>(userKey(who).pk))) await tx([markGone(who, { banned: true })])
    else await shut(who)
  }
  const t = action === 'skip' ? undefined : found, same = (id?: string) => !!id && goneId(id) === goneId(who)
  if (t && 'hostId' in t) await expel(t, who)
  else if (t && same(t.studentId)) { if (['open', 'claimed', 'receipt'].includes(t.status)) await withdraw(t) }
  // 선배가 문제면 학생 요청은 살려 다른 선배를 찾게 한다. 화면이 '돈이 안 들어왔으면 신고해 주세요'라고 안내하므로,
  // 보냈다고 한 뒤에 들어온 신고면 '안 들어왔어요'를 누르지 않았어도 끊는다. 입금을 확인한 요청(done)은 그대로 둔다.
  else if (t && same(t.sponsorId) && (breakable(t) || (t.status === 'sent' && r.createdAt >= t.sentAt!))) await reopen(t, true)
  const sendReply = to ? reply : ''
  const repliedAt = sendReply ? new Date().toISOString() : undefined
  await tx([[{
    Update: {
      TableName, Key: { pk: r.pk },
      UpdateExpression: sendReply
        ? 'SET resolvedAs = :a, reply = :reply, repliedAt = :repliedAt REMOVE listKey, listAt, reporterId, againstId'
        : 'SET resolvedAs = :a REMOVE listKey, listAt, reporterId, againstId',
      ConditionExpression: 'attribute_not_exists(resolvedAs)',
      ExpressionAttributeValues: sendReply ? { ':a': action, ':reply': sendReply, ':repliedAt': repliedAt } : { ':a': action },
    },
  }, 'CHANGED'],
  // 신고자를 적기 전의 신고는 신고한 사람 쪽에도 번호가 없어, 이어 줘야 답장이 보인다
  ...(to && !r.reporterId ? [[{ Update: { TableName, Key: userKey(to), UpdateExpression: 'ADD reportIds :ids', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':ids': new Set([r.id]) } } }, 'CHANGED'] as Step] : []),
  ])
  if (to) await notify(to)
}

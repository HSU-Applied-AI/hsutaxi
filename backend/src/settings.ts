import { PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { publicCheers } from './cheers.ts'
import { HARD, defaultSettings } from './config.ts'
import { TableName, count, db, get, tx, type Step } from './db.ts'
import { check } from './errors.ts'
import { time, won, type Body } from './input.ts'

/** rev: 운영자가 저장할 때마다 1씩 는다. used: 전체 한도에 잡힌 금액 합(연결액+분쟁 유보액), held: 분쟁 중 한도에 유보된 금액 합, linked: 연결된 건수, sentCount·sentSum: 선배가 송금 완료로 표시한 누적 건수와 금액(입금 확인 건 포함), done·doneSum: 입금까지 확인된 건수와 금액, students·alumni·offerMaxSum: 가입자·미리 돕기 약속 최대액 원자 집계 */
export type Settings = typeof defaultSettings & { rev: number; used: number; held?: number; linked: number; sentCount?: number; sentSum?: number; done: number; doneSum: number; students?: number; alumni?: number; offerMaxSum?: number; /** 전체 한도를 새 기본값으로 올렸거나 운영자가 정한 적이 있다 */ capSet?: true }

const LEGACY_OPEN_AT = '2026-12-27T03:00:00.000Z'
/** 처음 저장된 전체 한도. 한 번만 새 기본값으로 올리고, 그 뒤 운영자가 정한 값은 건드리지 않는다. */
const LEGACY_CAP = 5_000_000

export async function settings(): Promise<Settings> {
  const s = await get<Settings>('SETTINGS')
  if (s) {
    if (s.openAt === LEGACY_OPEN_AT) {
      await db.send(new UpdateCommand({
        TableName, Key: { pk: 'SETTINGS' },
        ConditionExpression: 'openAt = :old',
        UpdateExpression: 'SET openAt = :new',
        ExpressionAttributeValues: { ':old': LEGACY_OPEN_AT, ':new': defaultSettings.openAt },
      })).catch((e) => { if (e.name !== 'ConditionalCheckFailedException') throw e })
      return (await get<Settings>('SETTINGS'))!
    }
    if (s.totalCap === LEGACY_CAP && !s.capSet) {
      await db.send(new UpdateCommand({
        TableName, Key: { pk: 'SETTINGS' },
        ConditionExpression: 'totalCap = :old AND attribute_not_exists(capSet)',
        UpdateExpression: 'SET totalCap = :new, capSet = :yes',
        ExpressionAttributeValues: { ':old': LEGACY_CAP, ':new': defaultSettings.totalCap, ':yes': true },
      })).catch((e) => { if (e.name !== 'ConditionalCheckFailedException') throw e })
      return (await get<Settings>('SETTINGS'))!
    }
    return s
  }
  await db.send(new PutCommand({ TableName, Item: { pk: 'SETTINGS', ...defaultSettings, rev: 0, used: 0, held: 0, linked: 0, sentCount: 0, sentSum: 0, done: 0, doneSum: 0, students: 0, alumni: 0, offerMaxSum: 0 }, ConditionExpression: 'attribute_not_exists(pk)' }))
    .catch((e) => { if (e.name !== 'ConditionalCheckFailedException') throw e })
  return (await get<Settings>('SETTINGS'))!
}

export function needOpen(s: Settings, now = new Date().toISOString()) {
  check(!s.paused, 'PAUSED'); check(now >= s.openAt, 'NOT_YET'); check(now <= s.closeAt, 'CLOSED')
}

/** 가입자·약속 최대액 집계 칸을 원자적으로 더하거나 뺀다. Scan 없이 SETTINGS 한 줄에만 기록한다. */
export function bumpCounts(d: { students?: number; alumni?: number; offerMaxSum?: number }): Step | null {
  const e = Object.entries(d).filter(([, v]) => typeof v === 'number' && v !== 0) as [string, number][]
  if (!e.length) return null
  return [{ Update: {
    TableName, Key: { pk: 'SETTINGS' },
    UpdateExpression: 'ADD ' + e.map(([k]) => `#${k} :${k}`).join(', '),
    ExpressionAttributeNames: Object.fromEntries(e.map(([k]) => [`#${k}`, k])),
    ExpressionAttributeValues: Object.fromEntries(e.map(([k, v]) => [`:${k}`, v])),
  } }, 'CHANGED']
}

export async function publicState(includePreOpen = false) {
  const [s, waiting, offers, cheers] = await Promise.all([settings(), count('OPEN'), count('OFFER'), publicCheers()])
  const now = new Date().toISOString()
  const { openAt, closeAt, proofCloseAt, paused, perPerson, totalCap, linked, done, doneSum } = s
  const countOpen = includePreOpen || now >= openAt
  const matchedSum = Math.max(0, s.used - (s.held ?? 0))
  const sentCount = typeof s.sentCount === 'number' && s.sentCount >= 0 ? s.sentCount : 0
  const sentSum = typeof s.sentSum === 'number' && s.sentSum >= 0 ? s.sentSum : 0
  const students = typeof s.students === 'number' && s.students >= 0 ? s.students : undefined
  const alumni = typeof s.alumni === 'number' && s.alumni >= 0 ? s.alumni : undefined
  const members = students !== undefined && alumni !== undefined ? students + alumni : undefined
  const offerMaxSum = typeof s.offerMaxSum === 'number' && s.offerMaxSum >= 0 ? s.offerMaxSum : undefined
  return {
    now, openAt, closeAt, proofCloseAt, paused, perPerson, totalCap,
    linked: countOpen ? linked : 0,
    matchedSum: countOpen ? matchedSum : 0,
    sentCount: countOpen ? sentCount : 0,
    sentSum: countOpen ? sentSum : 0,
    done: countOpen ? done : 0,
    doneSum: countOpen ? doneSum : 0,
    waiting: countOpen ? waiting : 0,
    offers, cheers,
    ...(members !== undefined ? { members } : {}),
    ...(students !== undefined ? { students } : {}),
    ...(alumni !== undefined ? { alumni } : {}),
    ...(offerMaxSum !== undefined ? { offerMaxSum } : {}),
  }
}

/** 긴급 멈춤과 다시 열기. 다른 설정은 건드리지 않는다. rev를 올려, 그 전에 열어 둔 운영자 화면이 옛 값으로 덮어쓰지 못하게 한다. */
export async function setPaused(paused: unknown) {
  check(typeof paused === 'boolean', 'BAD_INPUT')
  if ((await settings()).paused !== paused) await tx([[{ Update: {
    TableName, Key: { pk: 'SETTINGS' }, UpdateExpression: 'SET paused = :p ADD rev :one', ExpressionAttributeValues: { ':p': paused, ':one': 1 },
  } }, 'CHANGED']])
  return { paused }
}

/** 보낸 칸만 바꾼다. 화면이 읽을 때 받은 rev를 같이 보내면, 그사이 다른 운영자가 바꿨을 때 덮어쓰지 않고 CHANGED로 알린다. */
export async function saveSettings(b: Body) {
  const s = await settings(), at = (k: 'openAt' | 'closeAt' | 'proofCloseAt') => (b[k] === undefined ? s[k] : time(b[k]))
  check(b.rev === undefined || b.rev === s.rev, 'CHANGED')
  const openAt = at('openAt'), closeAt = at('closeAt'), proofCloseAt = at('proofCloseAt'), paused = b.paused ?? s.paused
  check(openAt < closeAt && closeAt <= proofCloseAt, 'BAD_TIME'); check(typeof paused === 'boolean', 'BAD_INPUT')
  await tx([[{ Update: {
    TableName, Key: { pk: 'SETTINGS' }, ConditionExpression: 'rev = :r',
    UpdateExpression: 'SET openAt = :o, closeAt = :c, proofCloseAt = :p, paused = :s, perPerson = :n, totalCap = :t, capSet = :yes, rev = :next',
    ExpressionAttributeValues: { ':o': openAt, ':c': closeAt, ':p': proofCloseAt, ':s': paused, ':n': won(b.perPerson ?? s.perPerson, 1000, HARD.perPerson), ':t': won(b.totalCap ?? s.totalCap, 0, HARD.totalCap), ':r': s.rev, ':next': s.rev + 1, ':yes': true },
  } }, 'CHANGED']])
}

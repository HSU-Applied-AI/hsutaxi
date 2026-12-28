import { goneId, type Session } from './auth.ts'
import { WAYS, config } from './config.ts'
import { ScanCommand } from '@aws-sdk/lib-dynamodb'
import { TableName, db, get, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'
import { bumpCounts } from './settings.ts'

export type User = {
  id: string; role: 'student' | 'alumni'; name: string; /** 선배가 안 적었으면 한성대를 다니지 않은 후원자이고, 후배에게 '익명의 선배님'으로 보인다 */ studentNo?: string; dept?: string; email: string; school: boolean; univ?: string; consent: string; agreed: string[]; consentAt: string
  mail: boolean; away?: boolean; banned: boolean; banCleaned?: boolean; createdAt: string; homeReq?: string; comeReq?: string; rideId?: string; /** 마지막으로 미리 돕기를 올린 시각과 내용 */ offeredAt?: string; offerTag?: string
  /** 그 길의 택시비를 이미 받았다. 탈퇴했다 다시 와도 이어진다. */
  homeGot?: boolean; comeGot?: boolean
  /** 취소한 요청들. 탈퇴할 때 이름표를 떼려고 적어 둔다. */
  past?: Set<string>
  claims?: Set<string>; /** 영수증을 본 뒤 보내지 않고 끊은 횟수 */ quits?: number; unsent: number; reports: number; reportIds?: Set<string>
  /** 문의게시판 작성 건수와 번호 목록. 탈퇴 시 비밀글 삭제·공개글 익명화에 쓴다. */
  inquiries?: number; inquiryIds?: Set<string>
}
/** 탈퇴한 사람이 남기는 전부: 길마다 이미 받았는지, 막힌 사람인지, 영수증을 보고 끊은 횟수 */
export type Gone = { homeGot?: boolean; comeGot?: boolean; banned?: boolean; quits?: number }
/** 택시비는 길마다 한 번씩 받는다. req는 그 길의 요청 번호, got은 이미 받았다는 표시를 적는 칸 */
export const SLOT = { home: { req: 'homeReq', got: 'homeGot' }, come: { req: 'comeReq', got: 'comeGot' } } as const
export const reqIds = (u: User) => WAYS.flatMap((w) => u[SLOT[w].req] ?? [])
export const userKey = (id: string) => ({ pk: `USER#${id}` })

/** 사람 기록. 보냈다고 하고 탈퇴했다 다시 가입하면 앞 요청의 신고로 막은 표시가 탈퇴 기록에만 남으므로 둘 다 본다. */
export async function findUser(id: string): Promise<User | undefined> {
  const [u, gone] = await Promise.all([get<User>(userKey(id).pk), get<Gone>(goneId(id))])
  return u && gone?.banned ? { ...u, banned: true } : u
}

/** 되돌릴 수 없는 표시(goneId)만 남은 회원을 찾는다. 방을 나간 뒤에 신고된 사람을 막을 때만 쓴다. 탈퇴했으면 표시를 그대로 돌려준다. */
export async function byMark(mark: string): Promise<string> {
  let start: Record<string, any> | undefined
  do {
    const p = await db.send(new ScanCommand({ TableName, ExclusiveStartKey: start, ConsistentRead: true, ProjectionExpression: 'pk', FilterExpression: 'begins_with(pk, :p)', ExpressionAttributeValues: { ':p': 'USER#' } }))
    const hit = ((p.Items ?? []) as { pk: string }[]).map((x) => x.pk.slice('USER#'.length)).find((id) => goneId(id) === mark)
    if (hit) return hit
    start = p.LastEvaluatedKey
  } while (start)
  return mark
}

export async function needUser(s: Session | null, role?: User['role']): Promise<User> {
  check(s, 'LOGIN_REQUIRED')
  const u = await findUser(s.id)
  check(u, 'PROFILE_REQUIRED'); check(!u.banned, 'BANNED'); check(!role || u.role === role, 'WRONG_ROLE')
  check(role !== 'student' || (s.school && u.school), 'SCHOOL_ACCOUNT_REQUIRED') // 가입 때만이 아니라 쓸 때마다 본다
  return u
}

/** 동의는 종류마다 따로 받는다. 하나라도 빠지면 가입할 수 없다. */
const MUST_AGREE = { student: ['terms', 'privacy', 'attend', 'share', 'age'], alumni: ['terms', 'privacy', 'share', 'age'] }

/** 다른 학교 후원자가 적은 학교 이름. 후배에게 보이므로 연락처나 주소가 섞이지 않게 글자만 받는다. 비었거나 우리 학교면 undefined */
function otherUniv(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const name = text(v, 2, 20)
  check(/^[가-힣A-Za-z ]+$/.test(name), 'BAD_INPUT')
  return config.schoolNames.includes(name.replaceAll(' ', '')) ? undefined : name
}

export async function join(s: Session | null, b: Body) {
  check(s, 'LOGIN_REQUIRED')
  const role = oneOf(b.role, ['student', 'alumni'])
  check(role === 'alumni' || s.school, 'SCHOOL_ACCOUNT_REQUIRED')
  // 선배는 입학 연도 두 자리(18학번이면 18)만 받는다. 맡은 후배에게 '18학번 선배 부기'로 보인다. 트랙제라 과는 묻지 않는다. 한성대를 다니지 않은 후원자는 비운다.
  const studentNo = role === 'alumni' && (b.studentNo === undefined || b.studentNo === null || b.studentNo === '') ? undefined : b.studentNo
  check(studentNo === undefined ? role === 'alumni' : typeof studentNo === 'string' && (role === 'alumni' ? /^\d{2}$/ : /^\d{2,10}$/).test(studentNo), 'BAD_INPUT')
  const gone = await get<Gone>(goneId(s.id))
  check(!gone?.banned, 'BANNED')
  const agreed = MUST_AGREE[role], now = new Date().toISOString()
  check(Array.isArray(b.agreed) && agreed.every((k) => (b.agreed as unknown[]).includes(k)), 'CONSENT_REQUIRED')
  const Item = {
    ...userKey(s.id), id: s.id, role, name: text(b.name, 2, 20), studentNo, dept: role === 'student' ? text(b.dept, 2, 30) : undefined, email: s.email, school: s.school,
    univ: role === 'alumni' && !s.school ? otherUniv(b.univ) : undefined, consent: text(b.consent, 1, 30), agreed, consentAt: now, mail: true, homeGot: gone?.homeGot, comeGot: gone?.comeGot, quits: gone?.quits, banned: false, unsent: 0, reports: 0, createdAt: now, ttl: config.purgeAt,
  }
  const old = await get<User>(Item.pk)
  if (old) return check(old.role === role && old.name === Item.name && old.studentNo === Item.studentNo, 'ALREADY_JOINED') // 두 번 누른 것
  const cnt = bumpCounts(role === 'student' && s.school ? { students: 1 } : role === 'alumni' ? { alumni: 1 } : {})
  await tx([[{ Put: { TableName, Item, ConditionExpression: 'attribute_not_exists(pk)' } }, 'ALREADY_JOINED'], ...(cnt ? [cnt] : [])])
}

/** 메일 알림을 켜고 끈다. */
export async function setMail(u: User, b: Body) {
  check(typeof b.mail === 'boolean', 'BAD_INPUT')
  await tx([[{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'SET mail = :m', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':m': b.mail } } }, 'PROFILE_REQUIRED']])
}

/** 선배 활동 상태(자러 감 / 깨어 있음)를 바꾼다. */
export async function setAway(u: User, b: Body) {
  check(typeof b.away === 'boolean', 'BAD_INPUT')
  await tx([[{ Update: { TableName, Key: userKey(u.id), UpdateExpression: 'SET away = :a', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':a': b.away } } }, 'PROFILE_REQUIRED']])
}

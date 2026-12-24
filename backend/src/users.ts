import type { Session } from './auth.ts'
import { config } from './config.ts'
import { TableName, get, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'

export type User = {
  id: string; role: 'student' | 'alumni'; name: string; studentNo: string; dept?: string; email: string; school: boolean; consent: string
  banned: boolean; createdAt: string; requestId?: string; rideId?: string; claims?: Set<string>; unsent: number; reports: number
}
export const userKey = (id: string) => ({ pk: `USER#${id}` })

export async function needUser(s: Session | null, role?: User['role']): Promise<User> {
  check(s, 'LOGIN_REQUIRED')
  const u = await get<User>(`USER#${s.id}`)
  check(u, 'PROFILE_REQUIRED'); check(!u.banned, 'BANNED'); check(!role || u.role === role, 'WRONG_ROLE')
  return u
}

export async function join(s: Session | null, b: Body) {
  check(s, 'LOGIN_REQUIRED')
  const role = oneOf(b.role, ['student', 'alumni'])
  check(role === 'alumni' || s.school, 'SCHOOL_ACCOUNT_REQUIRED')
  // 선배는 입학 연도 두 자리(18학번이면 18)만 받는다. 맡은 후배에게 '18학번 선배 부기'로 보인다. 트랙제라 과는 묻지 않는다.
  check(typeof b.studentNo === 'string' && (role === 'alumni' ? /^\d{2}$/ : /^\d{2,10}$/).test(b.studentNo), 'BAD_INPUT')
  const Item = {
    ...userKey(s.id), id: s.id, role, name: text(b.name, 2, 20), studentNo: b.studentNo, dept: role === 'student' ? text(b.dept, 2, 30) : undefined, email: s.email, school: s.school,
    consent: text(b.consent, 1, 30), banned: false, unsent: 0, reports: 0, createdAt: new Date().toISOString(), ttl: config.purgeAt,
  }
  const old = await get<User>(Item.pk)
  if (old) return check(old.role === role && old.name === Item.name && old.studentNo === Item.studentNo, 'ALREADY_JOINED') // 두 번 누른 것
  await tx([[{ Put: { TableName, Item, ConditionExpression: 'attribute_not_exists(pk)' } }, 'ALREADY_JOINED']])
}

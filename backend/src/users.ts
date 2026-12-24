import { PutCommand } from '@aws-sdk/lib-dynamodb'
import type { Session } from './auth.ts'
import { config } from './config.ts'
import { TableName, db, get } from './db.ts'
import { Fail, check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'

export type User = {
  id: string; role: 'student' | 'alumni'; name: string; studentNo: string; dept: string; email: string; school: boolean; consent: string; agreed: string[]
  banned: boolean; createdAt: string; requestId?: string; rideId?: string; claims?: Set<string>; unsent: number; reports: number
}
export const userKey = (id: string) => ({ pk: `USER#${id}` })

export async function needUser(s: Session | null, role?: User['role']): Promise<User> {
  check(s, 'LOGIN_REQUIRED')
  const u = await get<User>(`USER#${s.id}`)
  check(u, 'PROFILE_REQUIRED'); check(!u.banned, 'BANNED'); check(!role || u.role === role, 'WRONG_ROLE')
  return u
}

/** 따로 받아야 하는 동의. 학생은 계좌와 영수증이 선배에게 넘어가므로 제3자 제공 동의가 더 있다. */
const CONSENTS = { student: ['terms', 'privacy', 'sensitive', 'share'], alumni: ['terms', 'privacy', 'sensitive'] }

export async function join(s: Session | null, b: Body) {
  check(s, 'LOGIN_REQUIRED')
  const role = oneOf(b.role, ['student', 'alumni'])
  check(role === 'alumni' || s.school, 'SCHOOL_ACCOUNT_REQUIRED')
  check(typeof b.studentNo === 'string' && /^\d{2,10}$/.test(b.studentNo), 'BAD_INPUT')
  const agreed = CONSENTS[role]
  check(Array.isArray(b.agreed) && agreed.every((c) => (b.agreed as unknown[]).includes(c)), 'CONSENT_REQUIRED')
  const Item = {
    ...userKey(s.id), id: s.id, role, name: text(b.name, 2, 20), studentNo: b.studentNo, dept: text(b.dept, 2, 30), email: s.email, school: s.school,
    consent: text(b.consent, 1, 30), agreed, banned: false, unsent: 0, reports: 0, createdAt: new Date().toISOString(), ttl: config.purgeAt,
  }
  await db.send(new PutCommand({ TableName, Item, ConditionExpression: 'attribute_not_exists(pk)' }))
    .catch((e) => { throw e.name === 'ConditionalCheckFailedException' ? new Fail('ALREADY_JOINED') : e })
}

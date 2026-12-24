import { isAdmin, type Session } from './auth.ts'
import { get, quietly } from './db.ts'
import { matchOffer, matchRequest, mine as myOffer } from './offers.ts'
import * as requests from './requests.ts'
import { reqIds, type User } from './users.ts'

/** 화면이 30초마다 부른다. 그 김에 밀린 일도 한다: 마감이 지난 연결 풀기, 동시에 올라와 서로 못 본 요청과 도움 잇기. */
export async function me(s: Session | null) {
  if (!s) return null
  const u = await get<User>(`USER#${s.id}`), base = { email: s.email, school: s.school, admin: isAdmin(s) }
  if (!u) return { ...base, profile: null, requests: [], offer: null }
  await quietly('expire', () => requests.expire(u))
  if (!u.banned) await (u.role === 'student' ? Promise.all(reqIds(u).map(matchRequest)) : matchOffer(u.id))
  const now = (await get<User>(`USER#${s.id}`)) ?? u, [rows, offer] = await Promise.all([requests.mine(now), myOffer(now)])
  return { ...base, profile: { role: u.role, name: u.name, dept: u.dept, year: u.role === 'alumni' ? u.studentNo : undefined, univ: u.univ, banned: u.banned, mail: u.mail }, requests: rows, offer }
}

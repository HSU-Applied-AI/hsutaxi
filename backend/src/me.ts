import { shut } from './admin.ts'
import { isAdmin, type Session } from './auth.ts'
import { get, quietly } from './db.ts'
import type { Inquiry } from './inquiries.ts'
import { matchOffer, matchRequest, mine as myOffer } from './offers.ts'
import type { Report } from './reports.ts'
import * as requests from './requests.ts'
import { findUser, reqIds } from './users.ts'

/** 화면이 20초마다 부른다. 그 김에 밀린 일도 한다: 마감이 지난 연결 풀기, 동시에 올라와 서로 못 본 요청과 도움 잇기. */
export async function me(s: Session | null) {
  if (!s) return null
  const id = s.id, u = await findUser(id), base = { email: s.email, school: s.school, admin: isAdmin(s) }
  if (!u) return { ...base, profile: null, requests: [], offer: null }
  if (u.banned) {
    if (!u.banCleaned) await quietly('ban', () => shut(id))
  } else {
    await quietly('expire', () => requests.expire(u))
    await (u.role === 'student' ? Promise.all(reqIds(u).map(matchRequest)) : matchOffer(u.id))
  }
  const now = (await findUser(id)) ?? u
  const [rows, offer, inqs, reps] = await Promise.all([
    requests.mine(now),
    myOffer(now),
    Promise.all([...(now.inquiryIds ?? [])].map((i) => get<Inquiry>(`INQ#${i}`))),
    Promise.all([...(now.reportIds ?? [])].map((i) => get<Report>(`REPORT#${i}`))),
  ])
  const answeredInquiries = inqs
    .filter((r): r is Inquiry & { answer: string; answeredAt: string } => !!r && r.authorId === now.id && !!r.answer && !!r.answeredAt)
    .map((r) => ({ id: r.id, title: r.title, answeredAt: r.answeredAt }))
  const reportReplies = reps
    .filter((r): r is Report & { reply: string; repliedAt: string } => !!r && !!r.reply && !!r.repliedAt)
    .map((r) => ({ id: r.id, reply: r.reply, repliedAt: r.repliedAt }))
  return {
    ...base,
    profile: { role: now.role, name: now.name, dept: now.dept, year: now.role === 'alumni' ? now.studentNo : undefined, univ: now.univ, banned: now.banned, mail: now.mail, ...(now.role === 'alumni' ? { away: !!now.away } : {}) },
    requests: rows,
    offer,
    answeredInquiries,
    reportReplies,
  }
}

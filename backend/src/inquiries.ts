import { randomUUID } from 'node:crypto'
import { config } from './config.ts'
import { TableName, get, list, tx } from './db.ts'
import { check } from './errors.ts'
import { oneOf, text, type Body } from './input.ts'
import { notify } from './mail.ts'
import { userKey, type User } from './users.ts'

export type Inquiry = {
  pk: string
  id: string
  authorId: string
  authorRole: 'student' | 'alumni'
  /** 이름·이메일·학번 전체는 저장하지 않는다. */
  authorLabel: string
  secret: boolean
  title: string
  body: string
  answer?: string
  answeredAt?: string
  createdAt: string
}

const MAX_INQUIRIES = 10
const SHOWN = 100
export const TITLE_MAX = 60
export const BODY_MAX = 500
export const ANSWER_MAX = 500

/** 줄바꿈은 남기고 제어 문자만 없앤다. */
function multiline(v: unknown, min: number, max: number): string {
  check(typeof v === 'string', 'BAD_INPUT')
  const s = v
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === '\n' ? '\n' : ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  check(s.length >= min && s.length <= max, 'BAD_INPUT')
  return s
}

const labelOf = (u: User) => (u.role === 'student' ? '재학생' : u.studentNo ? `${u.studentNo}학번 선배` : '익명의 선배님')
const keyOf = (id: string) => ({ pk: `INQ#${id}` })

/** 목록 색인(LISTED, 20칸 한도)에 칸을 더하지 않도록 번호만 읽고 본문은 직접 읽는다. */
async function loadRecent(max = SHOWN): Promise<Inquiry[]> {
  const ptrs = await list<{ id: string }>('INQUIRY', ' ', max, true)
  const rows = await Promise.all(ptrs.map((p) => get<Inquiry>(keyOf(p.id).pk)))
  return rows.filter((r): r is Inquiry => !!r)
}

export async function waitingCount(): Promise<number> {
  const rows = await loadRecent(200)
  return rows.filter((r) => !r.answer).length
}

/** 비밀글은 작성자와 운영자에게만 본문과 답변을 내려준다. */
export async function listInquiries(viewerId?: string, admin = false) {
  const rows = await loadRecent(SHOWN)
  return rows.map((r) => {
    const mine = !!viewerId && r.authorId === viewerId
    const visible = !r.secret || mine || admin
    if (!visible) {
      return {
        id: r.id,
        secret: true,
        title: '비밀글이에요',
        authorLabel: r.authorLabel,
        createdAt: r.createdAt,
        answered: !!r.answer,
        mine: false,
        canDelete: false,
      }
    }
    return {
      id: r.id,
      secret: r.secret,
      title: r.title,
      body: r.body,
      authorLabel: r.authorLabel,
      createdAt: r.createdAt,
      answered: !!r.answer,
      answer: r.answer,
      answeredAt: r.answeredAt,
      mine,
      canDelete: mine || admin,
    }
  })
}

/** 운영자 화면·문의 REST API 공통 응답. authorId·이름·이메일·학번 전체는 내보내지 않는다. */
export function toAdminView(r: Inquiry) {
  return {
    id: r.id,
    secret: r.secret,
    title: r.title,
    body: r.body,
    authorLabel: r.authorLabel,
    authorRole: r.authorRole,
    createdAt: r.createdAt,
    answered: !!r.answer,
    answer: r.answer,
    answeredAt: r.answeredAt,
  }
}

export async function listAdmin(filter: string | undefined, seen: (rows: Inquiry[]) => Promise<void>) {
  const mode = !filter || filter === 'all' ? 'all' : oneOf(filter, ['waiting', 'answered'])
  const all = await loadRecent(200)
  const rows = mode === 'waiting' ? all.filter((r) => !r.answer) : mode === 'answered' ? all.filter((r) => !!r.answer) : all
  await seen(rows)
  return {
    inquiries: rows.map(toAdminView),
    waiting: all.filter((r) => !r.answer).length,
    total: all.length,
  }
}

export async function load(id: string): Promise<Inquiry> {
  const r = await get<Inquiry>(keyOf(id).pk)
  check(r, 'NOT_FOUND')
  return r
}

export async function create(u: User, b: Body) {
  check(typeof b.secret === 'boolean', 'BAD_INPUT')
  const title = text(b.title, 2, TITLE_MAX)
  const body = multiline(b.body, 2, BODY_MAX)
  const id = randomUUID(), createdAt = new Date().toISOString()
  const item: Inquiry = {
    ...keyOf(id),
    id,
    authorId: u.id,
    authorRole: u.role,
    authorLabel: labelOf(u),
    secret: b.secret,
    title,
    body,
    createdAt,
  }
  await tx([
    [{ Put: { TableName, Item: { ...item, listKey: 'INQUIRY', listAt: createdAt, ttl: config.purgeAt } } }, 'CHANGED'],
    [{
      Update: {
        TableName,
        Key: userKey(u.id),
        UpdateExpression: 'SET inquiries = if_not_exists(inquiries, :zero) + :one ADD inquiryIds :idSet',
        ConditionExpression: 'banned = :no AND (attribute_not_exists(inquiries) OR inquiries < :max)',
        ExpressionAttributeValues: { ':zero': 0, ':one': 1, ':max': MAX_INQUIRIES, ':no': false, ':idSet': new Set([id]) },
      },
    }, 'TOO_MANY'],
  ])
  return { id }
}

export async function remove(viewer: User | null, admin: boolean, id: string) {
  const r = await get<Inquiry>(keyOf(id).pk)
  if (!r) return
  check(admin || (viewer && r.authorId === viewer.id), 'NOT_FOUND')
  await tx([[{
    Delete: {
      TableName,
      Key: keyOf(id),
      ConditionExpression: admin ? 'attribute_exists(pk)' : 'authorId = :u',
      ...(admin ? {} : { ExpressionAttributeValues: { ':u': viewer!.id } }),
    },
  }, 'CHANGED']])
}

/** 운영자 답변 저장. 비워서 보내면 답변을 지운다. */
export async function answer(id: string, b: Body) {
  const r = await load(id)
  check(b.answer === undefined || b.answer === null || typeof b.answer === 'string', 'BAD_INPUT')
  const raw = typeof b.answer === 'string' ? b.answer.trim() : ''
  if (!raw) {
    await tx([[{
      Update: {
        TableName,
        Key: keyOf(id),
        UpdateExpression: 'REMOVE answer, answeredAt',
        ConditionExpression: 'attribute_exists(pk)',
      },
    }, 'CHANGED']])
    return { answered: false }
  }
  const textAns = multiline(b.answer, 1, ANSWER_MAX)
  const answeredAt = new Date().toISOString()
  await tx([[{
    Update: {
      TableName,
      Key: keyOf(id),
      UpdateExpression: 'SET answer = :a, answeredAt = :at',
      ConditionExpression: 'attribute_exists(pk)',
      ExpressionAttributeValues: { ':a': textAns, ':at': answeredAt },
    },
  }, 'CHANGED']])
  await notify(r.authorId)
  return { answered: true, answeredAt }
}

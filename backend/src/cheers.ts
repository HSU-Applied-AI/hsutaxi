import { config } from './config.ts'
import { TableName, list, type Step } from './db.ts'
import { check } from './errors.ts'
import { text } from './input.ts'

/** 선배 한마디. 누구나 보는 첫 화면에 나가므로, 후배가 입금을 확인한 것만 올리고 연락처나 주소로 보이는 글은 받지 않는다. */
export const CHEER_MAX = 60
/** 첫 화면에 보내는 수. 최근 것부터 (운영자 목록과 같은 상한) */
const SHOWN = 500

/** 비워서 보내면 지운다는 뜻이다. */
export function cheerText(v: unknown): string | undefined {
  const s = text(v ?? '', 0, CHEER_MAX)
  check(!/(\d[\s._·\p{Pd}\u1160]*){7}|@|:\/\/|www\.|\.(com|net|org|kr|me|gg|io|ly)\b/iu.test(s.normalize('NFKC')), 'NO_CONTACT')
  return s || undefined
}

/** 목록 색인에는 더 복사할 자리가 없어(20칸) 이미 있는 칸을 쓴다. reason: 한마디, who: 선배 학번. 선배 식별값은 넣지 않는다. */
type Row = { id: string; reason: string; who?: string }
export const showCheer = (id: string, cheer: string, year: string | undefined, at: string): Step =>
  [{ Put: { TableName, Item: { pk: `CHEER#${id}`, id, reason: cheer, who: year, listKey: 'CHEER', listAt: at, ttl: config.purgeAt } } }, 'CHANGED']
export const dropCheer = (id: string): Step => [{ Delete: { TableName, Key: { pk: `CHEER#${id}` } } }, 'CHANGED']

/** id는 요청 번호라 운영자에게만 준다. */
export const adminCheers = async () => (await list<Row>('CHEER', ' ', SHOWN, true)).map((r) => ({ id: r.id, text: r.reason, year: r.who }))
export const publicCheers = async () => (await list<Row>('CHEER', ' ', SHOWN, true)).map((r) => ({ text: r.reason, year: r.who }))

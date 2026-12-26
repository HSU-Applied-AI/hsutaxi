import { createHash, randomUUID } from 'node:crypto'
import { PutCommand } from '@aws-sdk/lib-dynamodb'
import { goneId, type Session } from './auth.ts'
import { LOG_YEARS } from './config.ts'
import { TableName, db } from './db.ts'

/**
 * 운영자가 언제 어디서 누구 정보를 보고 무엇을 했는지 남긴다. 일을 하기 전에 적고, 적지 못하면 그 일도 하지 않는다.
 * about은 정보의 주인이다. 식별값 대신 탈퇴 표시와 같은 되돌릴 수 없는 값으로 남긴다.
 */
export type Seen = { what: 'login' | 'overview' | 'photo' | 'attend' | 'settings' | 'report' | 'cheer' | 'inquiry'; target?: string[]; about?: (string | undefined)[]; detail?: string }
export async function audit(s: Session, from: string, e: Seen, hourly = false) {
  const at = new Date().toISOString(), about = [...new Set((e.about ?? []).filter((x) => !!x).map((x) => goneId(x!)))]
  // 운영자 화면은 30초마다 저절로 새로 읽는다. 같은 사람이 같은 내용을 다시 본 것은 한 시간에 한 번만 남긴다.
  const id = hourly ? createHash('sha256').update(JSON.stringify([s.id, from, e.what, e.target, at.slice(0, 13)])).digest('hex') : randomUUID()
  const Item = { pk: `LOG#${id}`, listKey: 'LOG', listAt: at, who: s.email, from, what: e.what, target: e.target, about, detail: e.detail, ttl: Math.floor(Date.now() / 1000) + LOG_YEARS * 366 * 86400 }
  await db.send(new PutCommand({ TableName, Item, ConditionExpression: 'attribute_not_exists(pk)' })).catch((err) => { if (err.name !== 'ConditionalCheckFailedException') throw err })
}

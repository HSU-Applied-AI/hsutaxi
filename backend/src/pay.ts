import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { ACCOUNT_DAYS, config } from './config.ts'
import { TableName, get, type Step } from './db.ts'

/**
 * 받을 계좌. 요청 기록과 떼어 두어 목록 색인에 복사되지 않고, 지울 시각(ttl)도 따로 갖는다.
 * DynamoDB는 ttl이 지난 뒤 며칠 안에 지운다. 그동안에도 livePay로만 읽으므로 아무에게도 보이지 않는다.
 * account·holder는 PAY_ENC_KEY(SESSION_SECRET과 분리)에서 파생한 키로 AES-256-GCM 암호화해 저장한다.
 */
export type Pay = { bank: string; account: string; holder: string }
const key = (id: string) => ({ pk: `PAY#${id}` })
const nowSec = () => Math.floor(Date.now() / 1000)
const ENC_PREFIX = 'enc:v1:'

function encKey(): Buffer {
  const secret = config.payEncKey
  if (!secret) throw new Error('PAY_ENC_KEY required for pay encryption')
  return Buffer.from(hkdfSync('sha256', secret, 'hansung-motsun-pay-v1', 'aes-256-gcm', 32))
}

export function encryptField(id: string, field: 'account' | 'holder', plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encKey(), iv)
  cipher.setAAD(Buffer.from(`PAY#${id}:${field}`))
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`
}

export function decryptField(id: string, field: 'account' | 'holder', value: string): string {
  if (!value.startsWith(ENC_PREFIX)) return value // 기존 평문 레코드 하위호환
  const parts = value.slice(ENC_PREFIX.length).split(':')
  if (parts.length !== 3) throw new Error('Invalid encrypted pay field')
  const [ivB64, tagB64, ctB64] = parts as [string, string, string]
  const decipher = createDecipheriv('aes-256-gcm', encKey(), Buffer.from(ivB64, 'base64url'))
  decipher.setAAD(Buffer.from(`PAY#${id}:${field}`))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8')
}

export async function livePay(id: string): Promise<Pay | undefined> {
  const p = await get<Pay & { ttl: number }>(key(id).pk)
  if (!p || p.ttl <= nowSec()) return undefined
  return {
    bank: p.bank,
    account: decryptField(id, 'account', p.account),
    holder: decryptField(id, 'holder', p.holder),
  }
}
export const putPay = (id: string, p: Pay): Step => [
  {
    Put: {
      TableName,
      Item: {
        ...key(id),
        bank: p.bank,
        account: encryptField(id, 'account', p.account),
        holder: encryptField(id, 'holder', p.holder),
        ttl: config.purgeAt,
      },
    },
  },
  'CHANGED',
]
export const dropPay = (id: string): Step => [{ Delete: { TableName, Key: key(id) } }, 'CHANGED']
/** soon이면 며칠 뒤 지우고, 아니면 PURGE_AT까지 둔다. 이미 지울 때가 된 계좌는 되살리지 않는다. */
export async function keepPay(id: string, soon: boolean): Promise<Step[]> {
  if (!(await livePay(id))) return []
  const ttl = soon ? Math.min(nowSec() + ACCOUNT_DAYS * 86400, config.purgeAt) : config.purgeAt
  return [[{ Update: { TableName, Key: key(id), UpdateExpression: 'SET #ttl = :ttl', ConditionExpression: '#ttl > :now', ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':ttl': ttl, ':now': nowSec() } } }, 'CHANGED']]
}

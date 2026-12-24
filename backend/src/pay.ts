import { ACCOUNT_DAYS, config } from './config.ts'
import { TableName, get, type Step } from './db.ts'

/**
 * 받을 계좌. 요청 기록과 떼어 두어 목록 색인에 복사되지 않고, 지울 시각(ttl)도 따로 갖는다.
 * DynamoDB는 ttl이 지난 뒤 며칠 안에 지운다. 그동안에도 livePay로만 읽으므로 아무에게도 보이지 않는다.
 */
export type Pay = { bank: string; account: string; holder: string }
const key = (id: string) => ({ pk: `PAY#${id}` })
const nowSec = () => Math.floor(Date.now() / 1000)

export async function livePay(id: string): Promise<Pay | undefined> {
  const p = await get<Pay & { ttl: number }>(key(id).pk)
  return p && p.ttl > nowSec() ? { bank: p.bank, account: p.account, holder: p.holder } : undefined
}
export const putPay = (id: string, p: Pay): Step => [{ Put: { TableName, Item: { ...key(id), ...p, ttl: config.purgeAt } } }, 'CHANGED']
export const dropPay = (id: string): Step => [{ Delete: { TableName, Key: key(id) } }, 'CHANGED']
/** soon이면 며칠 뒤 지우고, 아니면 PURGE_AT까지 둔다. 이미 지울 때가 된 계좌는 되살리지 않는다. */
export async function keepPay(id: string, soon: boolean): Promise<Step[]> {
  if (!(await livePay(id))) return []
  const ttl = soon ? Math.min(nowSec() + ACCOUNT_DAYS * 86400, config.purgeAt) : config.purgeAt
  return [[{ Update: { TableName, Key: key(id), UpdateExpression: 'SET #ttl = :ttl', ConditionExpression: '#ttl > :now', ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':ttl': ttl, ':now': nowSec() } } }, 'CHANGED']]
}

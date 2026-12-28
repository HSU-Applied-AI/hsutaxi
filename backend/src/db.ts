import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'
import { setTimeout as sleep } from 'node:timers/promises'
import { config } from './config.ts'
import { Fail } from './errors.ts'

const local = process.env.DYNAMODB_ENDPOINT
export const raw = new DynamoDBClient(local ? { endpoint: local, region: 'local', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {})
export const db = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } })
export const TableName = config.table

type Write = NonNullable<TransactWriteCommandInput['TransactItems']>[number]
/** 한 단계와, 조건이 깨졌을 때 돌려줄 코드 */
export type Step = [Write, string]

/**
 * 여러 항목을 한 번에 바꾼다. 전부 되거나 전부 안 된다.
 * 이미 있는 기록을 고칠 때는 한 줄이라도 이 함수를 쓴다. 그냥 고치면 다른 트랜잭션과 부딪쳤을 때 바로 실패한다.
 * 단계마다 조건이 깨졌을 때 돌려줄 코드를 함께 적는다. 단순 충돌(동시에 같은 줄을 만짐)은 잠깐 쉬고 다시 한다.
 */
export async function tx(steps: Step[]) {
  for (let i = 0; ; i++) {
    try {
      await db.send(new TransactWriteCommand({ TransactItems: steps.map(([s]) => s) }))
      return
    } catch (e: any) {
      const reasons: { Code?: string }[] = e.CancellationReasons ?? []
      const broken = reasons.findIndex((r) => r.Code === 'ConditionalCheckFailed')
      if (broken >= 0) throw new Fail(steps[broken]![1], true)
      const busy = ['TransactionInProgressException', 'ThrottlingException'].includes(e.name) || reasons.some((r) => ['TransactionConflict', 'ThrottlingError', 'ProvisionedThroughputExceeded'].includes(r.Code ?? ''))
      if (!busy) throw e
      if (i >= 9) throw new Fail('BUSY')
      await sleep(Math.random() * 25 * 2 ** Math.min(i, 5))
    }
  }
}

/** 누가 먼저 바꿔서 실패했으면 새로 읽고 다시 한다. 그래야 정확한 이유를 알려 주고, 두 번 누른 것은 성공으로 끝난다. */
export async function settle<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await run() } catch (e) { if (!(e instanceof Fail && e.raced) || i >= 4) throw e }
  }
}

/** 곁들여 하는 일. 실패해도 원래 하려던 일은 성공으로 끝낸다. */
export async function quietly(what: string, run: () => Promise<unknown>) {
  try { await run() } catch (e) { if (!(e instanceof Fail)) console.error(JSON.stringify({ aside: what, error: (e as Error).name })) }
}

export async function get<T>(pk: string): Promise<T | undefined> {
  return (await db.send(new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }))).Item as T | undefined
}

/**
 * 목록 색인에 복사되는 칸. list로 읽은 기록에는 이것과 pk·listKey·listAt만 있다고 보고 쓴다. DynamoDB 한도는 20개다. 만든 시각은 listAt과 같아 넣지 않는다.
 * 시험용 표는 이대로 만든다. 배포 쪽(infra/data.tf)이 전부 복사해도 돌아가지만, 똑같이 줄여야 개인정보가 덜 퍼진다.
 */
export const LISTED = ['id', 'way', 'place', 'area', 'estimate', 'amount', 'photo', 'refused', 'max', 'target', 'targetId', 'reason', 'against', 'againstId', 'meet', 'who', 'hostId', 'members', 'people', 'fare']
/** 목록 색인: OPEN(기다리는 요청) · SENT(선배 송금 표시 후 확인 대기) · RIDE(합승 방) · REPORT(안 본 신고) · OFFER(미리 돕기) · LOG(운영자 기록) · CHEER(선배 한마디). newest면 최근 것부터 */
export async function list<T>(listKey: string, from = ' ', max = 500, newest = false): Promise<T[]> {
  const out: T[] = []
  let start: Record<string, any> | undefined
  do {
    const r = await db.send(new QueryCommand({
      TableName, IndexName: 'listed', KeyConditionExpression: 'listKey = :k AND listAt >= :f', ExpressionAttributeValues: { ':k': listKey, ':f': from }, Limit: max - out.length, ScanIndexForward: !newest, ExclusiveStartKey: start,
    }))
    out.push(...((r.Items ?? []) as T[])); start = r.LastEvaluatedKey
  } while (start && out.length < max)
  return out
}
export async function count(listKey: string): Promise<number> {
  let n = 0, start: Record<string, any> | undefined
  do {
    const r = await db.send(new QueryCommand({
      TableName, IndexName: 'listed', Select: 'COUNT', KeyConditionExpression: 'listKey = :k', ExpressionAttributeValues: { ':k': listKey }, ExclusiveStartKey: start,
    }))
    n += r.Count ?? 0; start = r.LastEvaluatedKey
  } while (start)
  return n
}

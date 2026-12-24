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

export async function get<T>(pk: string): Promise<T | undefined> {
  return (await db.send(new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }))).Item as T | undefined
}

/** 목록 색인: OPEN(기다리는 요청) · RIDE(합승 방) · REPORT(안 본 신고) */
export async function list<T>(listKey: string, from = ' ', limit = 100): Promise<T[]> {
  const r = await db.send(new QueryCommand({
    TableName, IndexName: 'list', KeyConditionExpression: 'listKey = :k AND listAt >= :f', ExpressionAttributeValues: { ':k': listKey, ':f': from }, Limit: limit,
  }))
  return (r.Items ?? []) as T[]
}
export async function count(listKey: string): Promise<number> {
  let n = 0, start: Record<string, any> | undefined
  do {
    const r = await db.send(new QueryCommand({
      TableName, IndexName: 'list', Select: 'COUNT', KeyConditionExpression: 'listKey = :k', ExpressionAttributeValues: { ':k': listKey }, ExclusiveStartKey: start,
    }))
    n += r.Count ?? 0; start = r.LastEvaluatedKey
  } while (start)
  return n
}

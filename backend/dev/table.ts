import { CreateTableCommand, DeleteTableCommand } from '@aws-sdk/client-dynamodb'
import { LISTED, TableName, raw } from '../src/db.ts'

/** infra/data.tf와 같은 모양이어야 한다. 색인에 복사하는 칸은 이쪽이 기준이다(TODO.md). */
export async function resetTable() {
  await raw.send(new DeleteTableCommand({ TableName })).catch(() => {})
  await raw.send(new CreateTableCommand({
    TableName, BillingMode: 'PAY_PER_REQUEST', KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'listKey', AttributeType: 'S' }, { AttributeName: 'listAt', AttributeType: 'S' }],
    GlobalSecondaryIndexes: [{ IndexName: 'listed', KeySchema: [{ AttributeName: 'listKey', KeyType: 'HASH' }, { AttributeName: 'listAt', KeyType: 'RANGE' }], Projection: { ProjectionType: 'INCLUDE', NonKeyAttributes: LISTED } }],
  }))
}

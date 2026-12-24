import { CreateTableCommand, DeleteTableCommand } from '@aws-sdk/client-dynamodb'
import { TableName, raw } from '../src/db.ts'

/** infra 저장소의 dynamodb.tf와 같은 모양이어야 한다. */
export async function resetTable() {
  await raw.send(new DeleteTableCommand({ TableName })).catch(() => {})
  await raw.send(new CreateTableCommand({
    TableName, BillingMode: 'PAY_PER_REQUEST', KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'listKey', AttributeType: 'S' }, { AttributeName: 'listAt', AttributeType: 'S' }],
    GlobalSecondaryIndexes: [{ IndexName: 'list', KeySchema: [{ AttributeName: 'listKey', KeyType: 'HASH' }, { AttributeName: 'listAt', KeyType: 'RANGE' }], Projection: { ProjectionType: 'ALL' } }],
  }))
}

import { DynamoDBClient, ScanCommand, DeleteItemCommand } from "@aws-sdk/client-dynamodb";
import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";

const ddb = new DynamoDBClient({});
const s3 = new S3Client({});

/**
 * PURGE_AT 이후 개인정보가 포함된 만료 DynamoDB 항목(ttl <= now)과
 * 비공개 영수증 S3 객체(receipts/)를 확정 파기한다.
 * DynamoDB 네이티브 TTL의 최대 48시간 지연을 보완하기 위한 일일 크론 함수.
 */
export const handler = async () => {
  const tableName = process.env.TABLE_NAME;
  const bucket = process.env.RECEIPT_BUCKET;
  const purgeAtIso = process.env.PURGE_AT;

  const purgeEpoch = Math.floor(Date.parse(purgeAtIso || "") / 1000);
  const nowEpoch = Math.floor(Date.now() / 1000);

  if (!Number.isFinite(purgeEpoch) || nowEpoch < purgeEpoch) {
    const summary = {
      status: "pending",
      now: new Date(nowEpoch * 1000).toISOString(),
      purgeAt: purgeAtIso,
    };
    console.log(JSON.stringify(summary));
    return summary;
  }

  let deletedObjects = 0;
  let continuationToken;
  do {
    const listed = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: "receipts/",
        ContinuationToken: continuationToken,
      }),
    );
    const objs = (listed.Contents || []).map((o) => ({ Key: o.Key }));
    if (objs.length > 0) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: objs, Quiet: true },
        }),
      );
      deletedObjects += objs.length;
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);

  let deletedItems = 0;
  let lastKey;
  do {
    const scanned = await ddb.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: "attribute_exists(#t) AND #t <= :now",
        ExpressionAttributeNames: { "#t": "ttl" },
        ExpressionAttributeValues: { ":now": { N: String(nowEpoch) } },
        ProjectionExpression: "pk",
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const item of scanned.Items || []) {
      await ddb.send(new DeleteItemCommand({ TableName: tableName, Key: { pk: item.pk } }));
      deletedItems += 1;
    }
    lastKey = scanned.LastEvaluatedKey;
  } while (lastKey);

  const summary = {
    status: "purged",
    now: new Date(nowEpoch * 1000).toISOString(),
    purgeAt: purgeAtIso,
    deletedObjects,
    deletedItems,
  };
  console.log(JSON.stringify(summary));
  return summary;
};

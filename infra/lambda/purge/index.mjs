import { DynamoDBClient, ScanCommand, DeleteItemCommand } from "@aws-sdk/client-dynamodb";
import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";

const ddb = new DynamoDBClient({});
const s3 = new S3Client({});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * S3 DeleteObjects는 일부 객체 삭제가 실패해도 HTTP 200을 반환할 수 있다.
 * Quiet: false로 응답을 받아 Deleted/Errors를 개별 확인하고 실패 키만 재시도한다.
 */
async function deleteS3BatchWithRetry(bucket, objects, maxAttempts = 3) {
  let pending = objects;
  let deleted = 0;
  let lastErrors = [];

  for (let attempt = 1; attempt <= maxAttempts && pending.length > 0; attempt += 1) {
    const res = await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: pending, Quiet: false },
      }),
    );
    deleted += (res.Deleted || []).length;
    lastErrors = res.Errors || [];
    if (lastErrors.length === 0) {
      pending = [];
      break;
    }
    pending = lastErrors.filter((e) => e.Key).map((e) => ({ Key: e.Key }));
    if (attempt < maxAttempts && pending.length > 0) {
      await sleep(250 * attempt);
    }
  }

  return {
    deleted,
    failed: pending.length,
    errorCodes: lastErrors.map((e) => e.Code || "Unknown").slice(0, 10),
  };
}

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
  let failedObjects = 0;
  const s3ErrorCodes = new Set();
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
      const batch = await deleteS3BatchWithRetry(bucket, objs);
      deletedObjects += batch.deleted;
      failedObjects += batch.failed;
      for (const code of batch.errorCodes) s3ErrorCodes.add(code);
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);

  // 파기 직후 잔존 객체가 남아 있는지 1회 확인한다.
  const verifyLeft = await s3.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: "receipts/",
      MaxKeys: 10,
    }),
  );
  const remainingObjects = (verifyLeft.Contents || []).length;

  let deletedItems = 0;
  let failedItems = 0;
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
      try {
        await ddb.send(new DeleteItemCommand({ TableName: tableName, Key: { pk: item.pk } }));
        deletedItems += 1;
      } catch (err) {
        failedItems += 1;
        console.error(JSON.stringify({ step: "ddb_delete_error", code: err?.name || "Unknown" }));
      }
    }
    lastKey = scanned.LastEvaluatedKey;
  } while (lastKey);

  const hasFailure = failedObjects > 0 || remainingObjects > 0 || failedItems > 0;
  const summary = {
    status: hasFailure ? "partial_failure" : "purged",
    now: new Date(nowEpoch * 1000).toISOString(),
    purgeAt: purgeAtIso,
    deletedObjects,
    failedObjects,
    remainingObjects,
    s3ErrorCodes: [...s3ErrorCodes],
    deletedItems,
    failedItems,
  };
  console.log(JSON.stringify(summary));

  if (hasFailure) {
    throw new Error(
      `Purge incomplete: failedObjects=${failedObjects}, remainingObjects=${remainingObjects}, failedItems=${failedItems}`,
    );
  }
  return summary;
};

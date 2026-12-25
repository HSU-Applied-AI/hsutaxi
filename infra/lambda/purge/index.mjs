import { DynamoDBClient, ScanCommand, DeleteItemCommand, UpdateItemCommand } from "@aws-sdk/client-dynamodb";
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

async function removeReceipts(bucket) {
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

  return { deletedObjects, failedObjects, remainingObjects, s3ErrorCodes: [...s3ErrorCodes] };
}

export const handler = async () => {
  const tableName = process.env.TABLE_NAME;
  const bucket = process.env.RECEIPT_BUCKET;
  const purgeEpoch = Math.floor(Date.parse(process.env.PURGE_AT || "") / 1000);
  const now = { N: String(Math.floor(Date.now() / 1000)) };
  const due = Number.isFinite(purgeEpoch) && Number(now.N) >= purgeEpoch;
  const photos = due ? await removeReceipts(bucket) : { deletedObjects: 0, failedObjects: 0, remainingObjects: 0 };

  let deletedItems = 0;
  let failedItems = 0;
  let lastKey;
  do {
    const scanned = await ddb.send(new ScanCommand({
      TableName: tableName,
      FilterExpression: "(begins_with(pk, :photo) AND #after <= :now) OR (#status = :done AND (attribute_exists(photo) OR attribute_exists(attend)))" + (due ? " OR #t <= :now" : ""),
      ExpressionAttributeNames: { "#after": "after", "#status": "status", "#v": "version", ...(due ? { "#t": "ttl" } : {}) },
      ExpressionAttributeValues: { ":now": now, ":photo": { S: "PHOTO_DELETE#" }, ":done": { S: "done" } },
      ProjectionExpression: "pk, #status, photo, attend, objects, #v",
      ExclusiveStartKey: lastKey,
    }));
    for (const item of scanned.Items || []) {
      try {
        const Key = { pk: item.pk };
        if (item.pk.S.startsWith("PHOTO_DELETE#")) {
          const keys = (item.objects?.L || []).map((object) => ({ Key: object.S }));
          const result = await deleteS3BatchWithRetry(bucket, keys);
          if (result.failed) throw new Error("PhotoDeleteIncomplete");
          await ddb.send(new DeleteItemCommand({ TableName: tableName, Key }));
        } else if (item.status?.S === "done" && (item.photo || item.attend)) {
          // 이전 버전에서 확인이 끝나고도 남은 사진을 정리한다.
          const keys = [item.photo?.S, item.attend?.S].filter(Boolean).map((Key) => ({ Key }));
          const result = await deleteS3BatchWithRetry(bucket, keys);
          if (result.failed) throw new Error("PhotoDeleteIncomplete");
          await ddb.send(new UpdateItemCommand({
            TableName: tableName, Key,
            ConditionExpression: "#v = :v",
            UpdateExpression: "SET #v = #v + :one REMOVE photo, attend",
            ExpressionAttributeNames: { "#v": "version" },
            ExpressionAttributeValues: { ":v": item.version, ":one": { N: "1" } },
          }));
        } else {
          await ddb.send(new DeleteItemCommand({
            TableName: tableName, Key,
            ConditionExpression: "#t <= :now",
            ExpressionAttributeNames: { "#t": "ttl" },
            ExpressionAttributeValues: { ":now": now },
          }));
        }
        deletedItems += 1;
      } catch (err) {
        if (err?.name === "ConditionalCheckFailedException") continue;
        failedItems += 1;
        console.error(JSON.stringify({ step: "purge_item", code: err?.name || "Unknown" }));
      }
    }
    lastKey = scanned.LastEvaluatedKey;
  } while (lastKey);

  const failed = photos.failedObjects > 0 || photos.remainingObjects > 0 || failedItems > 0;
  const summary = { status: failed ? "partial_failure" : "purged", ...photos, deletedItems, failedItems };
  console.log(JSON.stringify(summary));
  if (failed) throw new Error("Purge incomplete");
  return summary;
};

import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { config } from './config.ts'
import { TableName, quietly, type Step } from './db.ts'

export interface Storage {
  ticket(key: string): Promise<{ url: string; fields: Record<string, string> }>
  /** 없으면 null */
  read(key: string): Promise<Buffer | null>
  write(key: string, body: Buffer): Promise<unknown>
  view(key: string): Promise<string>
  remove(key: string): Promise<unknown>
}
const s3 = new S3Client({})

/** 영수증 사진은 비공개 보관함에 두고, 올릴 때와 볼 때마다 짧게 열리는 주소를 만든다. */
export const s3Storage: Storage = {
  ticket: (Key) => createPresignedPost(s3, {
    Bucket: config.bucket, Key, Expires: 120, Fields: { 'Content-Type': 'image/jpeg' }, Conditions: [['content-length-range', 1, 5 * 1024 * 1024], { 'Content-Type': 'image/jpeg' }],
  }),
  read: (Key) => s3.send(new GetObjectCommand({ Bucket: config.bucket, Key })).then(async (r) => Buffer.from(await r.Body!.transformToByteArray()), (e) => { if (e.name === 'NoSuchKey') return null; throw e }),
  write: (Key, Body) => s3.send(new PutObjectCommand({ Bucket: config.bucket, Key, Body, ContentType: 'image/jpeg' })),
  view: (Key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: config.bucket, Key, ResponseCacheControl: 'no-store' }), { expiresIn: 60 }),
  remove: (Key) => s3.send(new DeleteObjectCommand({ Bucket: config.bucket, Key })),
}

/** 접근을 끊는 트랜잭션에 삭제 대상도 같이 남긴다. 아직 유효한 업로드 주소는 만료 뒤 다시 정리한다. */
export function photoRemoval(keys: (string | undefined)[]) {
  const objects = [...new Set(keys.filter((key): key is string => !!key))]
  const pk = `PHOTO_DELETE#${randomUUID()}`
  const after = Math.ceil(Date.now() / 1000) + 180
  const step: Step = [{ Put: { TableName, Item: { pk, objects, after } } }, 'CHANGED']
  return {
    step,
    remove: (st: Storage) => Promise.all(objects.map((key) => quietly('photo', () => st.remove(key)))),
  }
}

import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { SAMPLE } from '../dev/photo.ts'
import { joinAs, op, photos, resetTable, window } from './setup.ts'
const { cleanJpeg } = await import('../src/jpeg.ts')
const { get } = await import('../src/db.ts')

beforeEach(async () => { photos.clear(); await resetTable(); await op('PUT /api/admin/settings', window) })
const paper = (o = {}) => ({ kind: 'app', actual: 18000, bank: '국민은행', account: '123-456-789012', holder: '홍길동', ...o })
const part = (m: number, body: string) => { const b = Buffer.from(body), h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]) }
const withPart = (p: Buffer) => Buffer.concat([SAMPLE.subarray(0, 2), p, SAMPLE.subarray(2)])
async function claimed() {
  const s = await joinAs('s1', 'student'), a = await joinAs('a1', 'alumni'), { id } = await s('POST /api/requests', { way: 'come', place: '창신역', area: '노원구', estimate: 20000, attending: true })
  await a(`POST /api/requests/${id}/claim`); return { s, a, id: id as string, url: `POST /api/requests/${id}`, up: `receipts/new/${id}.jpg` }
}
const stored = async (id: string) => (await get<any>(`REQ#${id}`))!.photo as string

test('JPEG가 아니거나 깨진 파일은 받지 않는다', () => {
  assert.ok(cleanJpeg(SAMPLE))
  const huge = Buffer.from(SAMPLE), at = huge.indexOf(Buffer.from([0xff, 0xc0])); assert.ok(at > 0); huge.writeUInt16BE(60000, at + 5)
  const bad = { 빈것: Buffer.alloc(0), PNG: Buffer.from('89504e470d0a1a0a0000', 'hex'), PDF: Buffer.from('%PDF-1.7 ...'), HTML: Buffer.from('<script>alert(1)</script>'), 껍데기: Buffer.from('ffd8ffd9', 'hex'), 앞만JPEG: Buffer.concat([SAMPLE.subarray(0, 4), Buffer.from('<script>')]), 잘림: SAMPLE.subarray(0, -2), 너무큰그림: huge, 너무큰파일: Buffer.concat([SAMPLE, Buffer.alloc(5 * 1024 * 1024)]) }
  for (const [name, b] of Object.entries(bad)) assert.equal(cleanJpeg(b), null, name)
  for (let i = 0; i < SAMPLE.length; i++) assert.equal(cleanJpeg(SAMPLE.subarray(0, i)), null) // 어디서 잘려도 오류 없이 거절
})

test('촬영 위치·설명글과 사진 뒤에 붙인 다른 파일은 빼고 보관한다', () => {
  for (const b of [withPart(part(0xe1, 'Exif GPS')), withPart(part(0xfe, '설명글')), Buffer.concat([SAMPLE, Buffer.from('PK 몰래 붙인 파일')])]) assert.deepEqual(cleanJpeg(b), cleanJpeg(SAMPLE))
})

test('가짜 파일을 내면 상태와 금액이 그대로고, 제대로 올리면 이어진다', async () => {
  const { s, url, up, id } = await claimed()
  assert.equal(await s(`${url}/receipt`, paper()), 'NO_PHOTO'); photos.set(up, Buffer.from('%PDF-1.7')); assert.equal(await s(`${url}/receipt`, paper()), 'NO_PHOTO')
  assert.equal((await s('GET /api/me')).requests[0].status, 'claimed'); assert.equal((await op('GET /api/admin')).used, 20000); assert.equal(photos.size, 1)
  await s(`${url}/upload`, { what: 'photo' }); assert.equal(await s(`${url}/receipt`, paper()), null); assert.deepEqual([...photos.keys()], [await stored(id)])
})

test('낸 뒤에 올리는 주소로 다른 사진을 보내도 낸 사진은 바뀌지 않는다', async () => {
  const { s, a, url, up, id } = await claimed(); await s(`${url}/upload`, { what: 'photo' }); await s(`${url}/receipt`, paper()); const key = await stored(id), was = photos.get(key)
  photos.set(up, Buffer.from('바꿔치기')); assert.equal((await a(`GET /api/requests/${id}/photo`)).url, `signed:${key}`); assert.notEqual(key, up); assert.equal(photos.get(key), was)
})

test('동시에 여러 번 내도 사진은 하나만 남고, 돌려받으면 새 사진으로 바뀐다', async () => {
  const { s, a, url, id } = await claimed(); await s(`${url}/upload`, { what: 'photo' })
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => s(`${url}/receipt`, paper()))), [null, null, null, null]); const one = await stored(id); assert.deepEqual([...photos.keys()], [one])
  await a(`${url}/return`, { reason: '흐려요' }); await s(`${url}/upload`, { what: 'photo' }); assert.equal(await s(`${url}/receipt`, paper()), null)
  const two = await stored(id); assert.notEqual(two, one); assert.deepEqual([...photos.keys()], [two])
  await a(`${url}/return`, { reason: '계좌가 달라요' }); assert.equal(await s(`${url}/receipt`, paper({ account: '99999999999' })), null); assert.equal(await stored(id), two) // 사진은 그대로 쓴다
})

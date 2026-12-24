import assert from 'node:assert/strict'
import test from 'node:test'
import { joinAs, op, resetTable, window } from './setup.ts'
const { LISTED, list } = await import('../src/db.ts')

test('목록 색인에 복사하는 칸은 DynamoDB 한도인 20개를 넘지 않는다', () => { assert.ok(LISTED.length <= 20, `${LISTED.length}개`) }) // DynamoDB Local은 넘어도 받아 준다

test('목록 색인에는 학생·신고자 식별값과 오픈채팅 주소가 복사되지 않고, 들어간 사람은 주소를 본다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('student-one', 'student'), z = await joinAs('s2', 'student'), a = await joinAs('alumni-one', 'alumni'), chat = 'https://open.kakao.com/o/abc'
  const { id } = await s('POST /api/requests', { way: 'home', place: '창신역', area: '노원구', estimate: 20000, attending: true }); await a('POST /api/reports', { target: 'request', id, reason: '이상해요' })
  const departAt = new Date(Date.now() + 3600e3).toISOString(); await s('POST /api/rides', { way: 'home', area: '노원구', meet: '한성대 정문', departAt, who: 'any', chat, fare: 24000 })
  const [r] = await list<any>('OPEN'), [p] = await list<any>('REPORT'), [d] = await list<any>('RIDE')
  assert.equal(r.studentId, undefined); assert.equal(p.reporterId, undefined); assert.equal(d.chat, undefined)
  assert.ok((await a('GET /api/requests'))[0].createdAt); assert.ok((await op('GET /api/admin')).reports[0].createdAt) // 색인에 없어도 화면에는 만든 시각이 간다
  assert.deepEqual([(await s('GET /api/rides'))[0].chat, (await z('GET /api/rides'))[0].chat, (await z('GET /api/rides'))[0].departAt], [chat, undefined, departAt])
})

test('인프라의 listed 색인 칸이 LISTED와 같다', async () => {
  const { readFile } = await import('node:fs/promises')
  const tf = await readFile(new URL('../../infra/data.tf', import.meta.url), 'utf8')
  const keys = tf.match(/non_key_attributes\s*=\s*\[([^\]]*)\]/)![1]!.match(/"([^"]+)"/g)!.map((s) => s.slice(1, -1))
  assert.deepEqual(keys.sort(), [...LISTED].sort())
})

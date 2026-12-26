import assert from 'node:assert/strict'
import test from 'node:test'
import { ADMIN_TOKEN, as, joinAs, op, resetTable, window } from './setup.ts'
const { respond } = await import('../src/handler.ts')
const { db, get, list, TableName } = await import('../src/db.ts')
const { goneId } = await import('../src/auth.ts')
const { ScanCommand } = await import('@aws-sdk/lib-dynamodb')

async function withToken(token: string | null, route: string, body?: unknown, query?: Record<string, string>) {
  const [method, rawPath] = route.split(' ')
  const headers: Record<string, string> = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (method !== 'GET' && method !== 'DELETE') headers['content-type'] = 'application/json'
  const r = await respond({
    rawPath,
    queryStringParameters: query,
    cookies: [],
    headers,
    body: body === undefined ? '' : JSON.stringify(body),
    requestContext: { http: { method } },
  } as any, {} as any)
  return { status: r.statusCode, cookies: r.cookies ?? [], body: JSON.parse(r.body!) }
}

test('문의게시판: 공개글은 누구나 보고 비밀글은 작성자·운영자만 본다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s1', 'student'), other = await joinAs('s2', 'student'), a = await joinAs('a1', 'alumni')
  const pub = await s('POST /api/inquiries', { title: '질문 있어요', body: '첫 줄\n둘째 줄', secret: false })
  const sec = await a('POST /api/inquiries', { title: '계좌 문의', body: '비밀 내용입니다', secret: true })

  // 비로그인 조회: 공개글 노출, 비밀글은 제목·본문·답변 가림
  const guestList = await as(null)('GET /api/inquiries')
  const gPub = guestList.find((x: any) => x.id === pub.id)
  const gSec = guestList.find((x: any) => x.id === sec.id)
  assert.equal(gPub.title, '질문 있어요')
  assert.equal(gPub.body, '첫 줄\n둘째 줄')
  assert.equal(gPub.authorLabel, '재학생')
  assert.equal(gSec.secret, true)
  assert.equal(gSec.title, '비밀글이에요')
  assert.equal(gSec.body, undefined)
  assert.equal(gSec.answer, undefined)
  assert.equal(gSec.authorLabel, '18학번 선배')

  // 다른 이용자도 비밀글 내용을 볼 수 없다
  const oSec = (await other('GET /api/inquiries')).find((x: any) => x.id === sec.id)
  assert.equal(oSec.title, '비밀글이에요')
  assert.equal(oSec.body, undefined)

  // 작성자와 운영자는 비밀글 원문 확인 가능
  const aSec = (await a('GET /api/inquiries')).find((x: any) => x.id === sec.id)
  assert.equal(aSec.title, '계좌 문의')
  assert.equal(aSec.body, '비밀 내용입니다')
  assert.equal(aSec.mine, true)
  assert.equal(aSec.canDelete, true)
  assert.equal((await op('GET /api/admin')).inquiriesWaiting, 2)

  // 운영자 답변
  assert.equal(await s(`POST /api/admin/inquiries/${sec.id}`, { answer: '몰래 답변' }), 'NOT_FOUND')
  assert.equal(await op(`POST /api/admin/inquiries/${sec.id}`, { answer: 123 }), 'BAD_INPUT')
  await op(`POST /api/admin/inquiries/${sec.id}`, { answer: '확인했어요\n안내드려요' })
  assert.equal((await op('GET /api/admin')).inquiriesWaiting, 1)

  // 답변 뒤에도 남에게는 answered=true만 보이고 본문은 안 보인다
  const gSec2 = (await as(null)('GET /api/inquiries')).find((x: any) => x.id === sec.id)
  assert.equal(gSec2.answered, true)
  assert.equal(gSec2.answer, undefined)
  const aSec2 = (await a('GET /api/inquiries')).find((x: any) => x.id === sec.id)
  assert.equal(aSec2.answer, '확인했어요\n안내드려요')

  // 타인은 삭제 불가, 작성자는 삭제 가능, 운영자는 모든 글 삭제 가능(중복 삭제 안전)
  assert.equal(await other(`POST /api/inquiries/${sec.id}/delete`), 'NOT_FOUND')
  await a(`POST /api/inquiries/${sec.id}/delete`)
  assert.equal((await as(null)('GET /api/inquiries')).length, 1)
  await op(`POST /api/inquiries/${pub.id}/delete`)
  await op(`POST /api/inquiries/${pub.id}/delete`)
  assert.equal((await as(null)('GET /api/inquiries')).length, 0)
})

test('문의게시판: 운영자 Bearer 토큰으로 문의 REST API만 접근 가능하고 감사 로그가 남는다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s-tok', 'student')
  const pub = await s('POST /api/inquiries', { title: '공개 질문', body: '본문1', secret: false })
  const sec = await s('POST /api/inquiries', { title: '비밀 질문', body: '본문2', secret: true })

  // 토큰 없음·오답 토큰은 모두 404
  assert.equal((await withToken(null, 'GET /api/admin/inquiries')).status, 404)
  assert.equal((await withToken('wrong-token-0123456789abcdef0123456', 'GET /api/admin/inquiries')).status, 404)

  // 토큰은 문의 REST API 외 다른 운영자/사용자 경로에는 쓸 수 없다
  assert.equal((await withToken(ADMIN_TOKEN, 'GET /api/admin')).status, 404)
  assert.equal((await withToken(ADMIN_TOKEN, 'PUT /api/admin/settings', { paused: true })).status, 404)
  assert.equal((await withToken(ADMIN_TOKEN, 'GET /api/me')).body, null)

  // 목록 조회(status 필터 포함) — 비밀글 원문 노출, 개인 식별자 미포함, 쿠키 미발급
  const listRes = await withToken(ADMIN_TOKEN, 'GET /api/admin/inquiries')
  assert.equal(listRes.status, 200)
  assert.deepEqual(listRes.cookies, [])
  assert.equal(listRes.body.total, 2)
  assert.equal(listRes.body.waiting, 2)
  const foundSec = listRes.body.inquiries.find((x: any) => x.id === sec.id)
  assert.equal(foundSec.title, '비밀 질문')
  assert.equal(foundSec.body, '본문2')
  assert.equal(foundSec.authorId, undefined)
  assert.equal(foundSec.authorRole, 'student')
  assert.equal((await withToken(ADMIN_TOKEN, 'GET /api/admin/inquiries', undefined, { status: 'bad' })).status, 400)

  // 단건 조회 및 PUT 답변
  const one = await withToken(ADMIN_TOKEN, `GET /api/admin/inquiries/${sec.id}`)
  assert.equal(one.status, 200)
  assert.equal(one.body.body, '본문2')
  const ans = await withToken(ADMIN_TOKEN, `PUT /api/admin/inquiries/${sec.id}`, { answer: '답변입니다' })
  assert.equal(ans.status, 200)
  assert.equal(ans.body.answered, true)

  const waitingOnly = await withToken(ADMIN_TOKEN, 'GET /api/admin/inquiries', undefined, { status: 'waiting' })
  assert.equal(waitingOnly.body.waiting, 1)
  assert.equal(waitingOnly.body.inquiries.length, 1)
  assert.equal(waitingOnly.body.inquiries[0].id, pub.id)

  // DELETE(본문·Content-Type 없이 호출 가능)
  const del = await withToken(ADMIN_TOKEN, `DELETE /api/admin/inquiries/${pub.id}`)
  assert.equal(del.status, 200)
  assert.equal((await withToken(ADMIN_TOKEN, 'GET /api/admin/inquiries')).body.total, 1)

  // 감사 로그에 who='api-token'과 해시된 about이 남고 원본 식별자는 남지 않는다
  const logs = await Promise.all((await list<any>('LOG')).map((l) => get<any>(l.pk)))
  const tokenLogs = logs.filter((x) => x.who === 'api-token')
  assert.deepEqual([...new Set(tokenLogs.map((x) => x.detail))].sort(), ['answer', 'delete', 'get', 'list'])
  assert.ok(tokenLogs.every((x) => x.about.includes(goneId('s-tok'))))
  assert.ok(!JSON.stringify(tokenLogs).includes('s-tok'))
})

test('문의게시판: 탈퇴 시 비밀글은 지워지고 공개글의 작성자 식별값은 가려진다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s-leave', 'student')
  const pub = await s('POST /api/inquiries', { title: '공개 질문', body: '남겨둘 질문', secret: false })
  const sec = await s('POST /api/inquiries', { title: '비밀 질문', body: '지워질 질문', secret: true })
  assert.equal(await s('POST /api/leave'), null)
  assert.equal(await get(`INQ#${sec.id}`), undefined)
  const leftPub = await get<any>(`INQ#${pub.id}`)
  assert.equal(leftPub.authorId, goneId('s-leave'))
  const scan = JSON.stringify((await db.send(new ScanCommand({ TableName }))).Items, (_, v) => (v instanceof Set ? [...v] : v))
  assert.equal(scan.includes('s-leave'), false)
})

test('문의게시판: 한 사람당 최대 10건까지 작성 가능하고 목록 색인에는 민감 값이 복사되지 않는다', async () => {
  await resetTable(); await op('PUT /api/admin/settings', window)
  const s = await joinAs('s-cap', 'student')
  for (let i = 0; i < 10; i++) await s('POST /api/inquiries', { title: `문의 ${i}`, body: '비밀 본문입니다', secret: true })
  assert.equal(await s('POST /api/inquiries', { title: '초과', body: '본문', secret: false }), 'TOO_MANY')
  const [idx] = await list<any>('INQUIRY')
  assert.equal(idx.title, undefined)
  assert.equal(idx.body, undefined)
  assert.equal(idx.authorId, undefined)
})

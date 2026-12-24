import assert from 'node:assert/strict'
import test from 'node:test'
import { as, joinAs, op, resetTable, window } from './setup.ts'

test('막힌 요청은 경로와 코드만 남고, 적은 내용과 식별값은 남지 않는다', async (t) => {
  await resetTable(); await op('PUT /api/admin/settings', window); const s = await joinAs('s1', 'student'), lines: string[] = []
  t.mock.method(console, 'warn', (l: string) => { lines.push(l) })
  const id = '00000000-0000-4000-8000-000000000000', form = { role: 'student', name: '김비밀', studentNo: '2171234', dept: '컴퓨터공학부', consent: 'v1' }
  assert.equal(await as('s2')('POST /api/profile', form), 'CONSENT_REQUIRED')
  assert.equal(await s(`POST /api/requests/${id}/cancel`), 'NOT_FOUND')
  assert.equal(await s('GET /api/secret@example.com'), 'NOT_FOUND')
  assert.equal(await as(null)('GET /api/rides'), 'LOGIN_REQUIRED') // 로그인 전 401은 많이 쌓여 뺀다
  await s('GET /api/me')
  assert.deepEqual(lines.map((l) => JSON.parse(l)), [
    { route: 'POST /api/profile', status: 400, code: 'CONSENT_REQUIRED' },
    { route: 'POST /api/requests/:id/cancel', status: 404, code: 'NOT_FOUND' },
    { route: 'GET ?', status: 404, code: 'NOT_FOUND' },
  ])
})

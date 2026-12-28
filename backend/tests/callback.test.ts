import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { SignJWT, exportJWK, generateKeyPair } from 'jose'
import { resetTable } from './setup.ts'
const { respond } = await import('../src/handler.ts')

const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true })
const jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }
const real = globalThis.fetch
mock.method(globalThis, 'fetch', (async (u: any, o: any) => String(u?.url ?? u).includes('googleapis.com/oauth2/v3/certs') ? Response.json({ keys: [jwk] }) : real(u, o)) as typeof fetch)
const credential = await new SignJWT({ email: 'x@hansung.ac.kr', email_verified: true, hd: 'hansung.ac.kr' }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setSubject('77').setIssuer('https://accounts.google.com').setAudience('test-client').setIssuedAt().setExpirationTime('1h').sign(privateKey)
const post = (form: Record<string, string>, cookies = ['g_csrf_token=abc'], type = 'application/x-www-form-urlencoded', rawPath = '/api/auth/google/callback', b64 = false) => {
  const body = new URLSearchParams(form).toString()
  return respond({ rawPath, cookies, headers: { 'content-type': type }, isBase64Encoded: b64, body: b64 ? Buffer.from(body).toString('base64') : body, requestContext: { http: { method: 'POST' } } } as any, {} as any)
}
const good = { credential, g_csrf_token: 'abc', state: '/help' }

test('구글이 폼으로 돌려보내면 로그인하고 보던 화면으로 간다', async () => {
  await resetTable()
  for (const b64 of [false, true]) {
    const r = await post(good, undefined, undefined, undefined, b64)
    assert.equal(r.statusCode, 303); assert.equal(r.headers!.location, '/#/help'); assert.match(r.cookies![0]!, /^__Host-session=ey/)
    const me = await respond({ rawPath: '/api/me', cookies: [r.cookies![0]!.split(';')[0]!], headers: {}, requestContext: { http: { method: 'GET' } } } as any, {} as any)
    assert.equal(JSON.parse(me.body!).school, true)
  }
})
test('신고 확인 링크에서 로그인하면 그 신고로 돌아가고, 비슷하게 꾸민 주소는 막는다', async () => {
  const link = `/review/${'0123abcd-'.padEnd(36, 'a')}/${'0123456789abcdef'.repeat(3).slice(0, 40)}`
  assert.equal((await post({ ...good, state: link })).headers!.location, `/#${link}`)
  for (const state of [link + '0', link.slice(0, -1), link + '\r\nx: y', link + '\n', '/' + link, `https://evil.com${link}`, link + '/../admin', link.replace('review', 'admin'), link.toUpperCase()]) assert.equal((await post({ ...good, state })).headers!.location, '/#/login', JSON.stringify(state))
})
test('정해 둔 화면이 아니면 로그인 화면으로 간다', async () => {
  for (const state of ['', '/admin', '//evil.com', 'https://evil.com', '/help\r\nx: y']) assert.equal((await post({ ...good, state })).headers!.location, '/#/login')
})
test('확인 값이 없거나 다르거나 신분증이 가짜면 로그인시키지 않는다', async () => {
  const { g_csrf_token: _, ...none } = good
  for (const r of [await post(good, []), await post(good, ['g_csrf_token=']), await post({ ...good, g_csrf_token: '' }, ['g_csrf_token=']), await post(none), await post({ ...good, g_csrf_token: 'abd' }), await post({ ...good, credential: 'x' }), await post(good, undefined, 'application/json')]) {
    assert.equal(r.statusCode, 303); assert.equal(r.headers!.location, '/?login=fail#/login'); assert.equal(r.cookies, undefined)
  }
})
test('다른 주소는 여전히 폼을 받지 않는다', async () => { assert.equal((await post(good, undefined, undefined, '/api/auth/google')).statusCode, 400) })

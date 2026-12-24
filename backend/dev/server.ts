/** 내 컴퓨터에서만 쓰는 서버. 구글 로그인 없이 가상 인물로 들어갈 수 있으며, 배포 묶음에는 들어가지 않는다. */
import { createServer } from 'node:http'

process.env.DYNAMODB_ENDPOINT ??= 'http://127.0.0.1:8123'
process.env.SESSION_SECRET ??= 'local-only-secret-local-only-secret'
process.env.PAY_ENC_KEY ??= 'local-only-pay-key-local-only-pay-key'
process.env.ADMIN_EMAILS ??= 'admin@example.com'
const { respond, cookie } = await import('../src/handler.ts')
const { issue } = await import('../src/auth.ts')
const { resetTable } = await import('./table.ts')
const { people, seed } = await import('./seed.ts')
const PORT = Number(process.env.PORT ?? 8787)

const photos = new Map<string, Buffer>()
const storage = {
  ticket: async (key: string) => ({ url: `/api/dev/photo/${key}`, fields: {} }),
  read: async (key: string) => photos.get(key) ?? null,
  write: async (key: string, body: Buffer) => photos.set(key, body),
  view: async (key: string) => `/api/dev/photo/${key}`,
  remove: async (key: string) => photos.delete(key),
}
await resetTable(); await seed(storage, photos)

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x'), chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const body = Buffer.concat(chunks), key = url.pathname.replace('/api/dev/photo/', '')
  if (url.pathname.startsWith('/api/dev/photo/')) {
    if (req.method === 'POST') {
      const at = body.indexOf(Buffer.from([0xff, 0xd8])), end = body.lastIndexOf(Buffer.from([0xff, 0xd9]))
      photos.set(key, body.subarray(at, end + 2)); res.writeHead(204).end(); return
    }
    const p = photos.get(key); res.writeHead(p ? 200 : 404, { 'content-type': 'image/jpeg' }).end(p); return
  }
  const who = people[url.pathname.replace('/api/dev/login/', '')]
  if (who) { res.writeHead(200, { 'set-cookie': cookie(await issue(who)), 'content-type': 'application/json' }).end('null'); return }
  const r = await respond({
    rawPath: url.pathname, body: body.toString(), isBase64Encoded: false, headers: req.headers as Record<string, string>,
    cookies: req.headers.cookie?.split('; '), requestContext: { http: { method: req.method } },
  } as any, storage)
  res.writeHead(r.statusCode!, { ...(r.headers as Record<string, string>), ...(r.cookies?.length ? { 'set-cookie': r.cookies } : {}) }).end(r.body)
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`))

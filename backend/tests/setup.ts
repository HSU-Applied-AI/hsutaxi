process.env.DYNAMODB_ENDPOINT ??= 'http://127.0.0.1:8123'
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret'
process.env.PAY_ENC_KEY = 'test-pay-key-test-pay-key-test-pay-key'
process.env.GOOGLE_CLIENT_ID = 'test-client'
process.env.ADMIN_EMAILS = 'op@example.com'
process.env.ADMIN_API_TOKEN = 'test-admin-token-0123456789abcdef'
process.env.TABLE_NAME = `t${process.pid}`
const { SAMPLE } = await import('../dev/photo.ts')
const { respond, cookie } = await import('../src/handler.ts')
const { issue } = await import('../src/auth.ts')
const { db, TableName } = await import('../src/db.ts')
const { UpdateCommand } = await import('@aws-sdk/lib-dynamodb')
export const { resetTable } = await import('../dev/table.ts') // 위 환경변수를 정한 뒤에 불러야 한다
export const ADMIN_TOKEN = process.env.ADMIN_API_TOKEN

export const photos = new Map<string, Buffer>()
const storage = { ticket: async (k: string) => { photos.set(k, SAMPLE); return { url: 'u', fields: {} } }, read: async (k: string) => photos.get(k) ?? null, write: async (k: string, b: Buffer) => photos.set(k, b), view: async (k: string) => `signed:${k}`, remove: async (k: string) => photos.delete(k) }
const hours = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()
export const window = { openAt: hours(-1), closeAt: hours(10), proofCloseAt: hours(40), paused: false, perPerson: 30000, totalCap: 5000000 }

/** 실제 요청 처리기를 그대로 부른다. 실패하면 오류 코드를 돌려준다. */
export function as(id: string | null, o: { school?: boolean; email?: string } = {}) {
  const school = o.school ?? true, email = o.email ?? `${id}@${school ? 'hansung.ac.kr' : 'example.com'}`
  return async (route: string, body: unknown = {}, type = 'application/json') => {
    const [method, rawPath] = route.split(' ')
    const cookies = id ? [cookie(await issue({ id, email, school })).split(';')[0]!] : []
    const r = await respond({ rawPath, cookies, headers: { 'content-type': type }, body: JSON.stringify(body), requestContext: { http: { method } } } as any, storage)
    const out = JSON.parse(r.body!)
    return r.statusCode === 200 ? out : (out.error as string)
  }
}
export const op = as('op', { school: false, email: 'op@example.com' })
export const agreed = ['terms', 'privacy', 'attend', 'share', 'age']
export const joinAs = async (id: string, role: 'student' | 'alumni', school = true) => {
  const me = as(id, { school }); const r = await me('POST /api/profile', { role, name: '홍길동', studentNo: role === 'alumni' ? '18' : '2171234', dept: role === 'alumni' ? undefined : '컴퓨터공학부', consent: 'v1', agreed })
  if (r !== null) throw new Error(r)
  return me
}
/** 영수증과 참석 사진을 올린다. */
export const upload = async (me: ReturnType<typeof as>, id: string) => { for (const what of ['photo', 'attend']) await me(`POST /api/requests/${id}/upload`, { what }) }
export const poke = (pk: string, field: string, value: unknown) =>
  db.send(new UpdateCommand({ TableName, Key: { pk }, UpdateExpression: 'SET #f = :v', ExpressionAttributeNames: { '#f': field }, ExpressionAttributeValues: { ':v': value } }))

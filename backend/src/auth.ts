import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { SignJWT, createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { ADMIN_IDLE_MINUTES, config } from './config.ts'
import { check } from './errors.ts'

/** at: 이 쿠키를 만든 때(운영자는 마지막으로 버튼을 누른 때), until: 로그인이 끝나는 때. 초 단위 */
export type Session = { id: string; email: string; school: boolean; at?: number; until?: number; apiToken?: boolean }

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const secret = () => { check(config.sessionSecret.length >= 32, 'NOT_CONFIGURED'); return new TextEncoder().encode(config.sessionSecret) }
const sha256 = (s: string) => createHash('sha256').update(s).digest()

/**
 * 구글이 서명한 신분증을 확인한다. 학교 계정인지는 메일 주소 글자가 아니라 hd(학교 Workspace 소속) 값으로 본다.
 * 개인 구글 계정도 학교 메일을 연락처로 등록할 수 있기 때문이다.
 */
export async function verifyGoogle(credential: unknown, keys: JWTVerifyGetKey = googleKeys): Promise<Session> {
  check(typeof credential === 'string' && credential.length < 5000, 'BAD_INPUT'); check(config.googleClientId, 'NOT_CONFIGURED')
  const { payload: p } = await jwtVerify(credential, keys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.googleClientId })
    .catch(() => ({ payload: null }))
  check(p?.sub && typeof p.email === 'string' && p.email_verified === true, 'LOGIN_REQUIRED')
  const email = p.email.toLowerCase()
  return { id: p.sub, email, school: p.hd === config.schoolDomain && email.endsWith('@' + config.schoolDomain) }
}

export const issue = (s: Session) =>
  new SignJWT({ email: s.email, school: s.school }).setProtectedHeader({ alg: 'HS256' }).setSubject(s.id).setIssuedAt(s.at).setExpirationTime(s.until ?? '4d').sign(secret())

export async function readSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null
  const r = await jwtVerify(token, secret(), { algorithms: ['HS256'] }).catch(() => null)
  if (!r?.payload.sub) return null
  const s: Session = { id: r.payload.sub, email: String(r.payload.email), school: r.payload.school === true, at: r.payload.iat, until: r.payload.exp }
  return isAdmin(s) && Date.now() / 1000 - (s.at ?? 0) > ADMIN_IDLE_MINUTES * 60 ? null : s
}
export const isAdmin = (s: Session | null) => !!s && !s.apiToken && config.admins.includes(s.email)

/** 문의·긴급 멈춤 전용 Bearer 토큰 확인. 32자 이상 설정됐을 때만 동작하며 고정 시간 비교로 검증한다. */
export function readAdminToken(authorization: string | undefined): Session | null {
  if (config.adminApiToken.length < 32 || !authorization) return null
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim())
  if (!m) return null
  return timingSafeEqual(sha256(m[1]!), sha256(config.adminApiToken))
    ? { id: 'api-token', email: 'api-token', school: false, apiToken: true }
    : null
}

/** 신고 확인 링크의 열쇠. 단톡방에 올린 링크로만 열리고, 신고 번호를 알아도 맞힐 수 없다. */
export const reviewKey = (id: string) => createHmac('sha256', secret()).update(`review:${id}`).digest('hex').slice(0, 40)
export const isReviewKey = (id: string, key: unknown) => typeof key === 'string' && key.length < 100 && timingSafeEqual(sha256(key), sha256(reviewKey(id)))

/** 탈퇴한 사람을 가리키는 표시. 비밀 값 없이는 구글 식별값으로 되돌리거나 맞혀 볼 수 없다. */
export const goneId = (id: string) => (id.startsWith('GONE#') ? id : `GONE#${createHmac('sha256', secret()).update(`gone:${id}`).digest('hex')}`)

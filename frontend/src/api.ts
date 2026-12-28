import { DEMO } from './config'
import { canvasSizes } from './fit'
import type { Way } from './way'

export type Role = 'student' | 'alumni'
export type Status = 'open' | 'claimed' | 'receipt' | 'sent' | 'done'
export type State = {
  now: string; openAt: string; closeAt: string; proofCloseAt: string; paused: boolean; perPerson: number; totalCap: number
  waiting: number; linked: number; done: number; doneSum: number
  /** 매칭된 총 누적 금액(분쟁 유보액 제외), 선배가 송금 완료를 누른 누적 건수·금액(입금 확인 건 포함) */
  matchedSum?: number; sentCount?: number; sentSum?: number
  /** 가입자 현황 (전체 · 학교 인증 재학생 · 선배). 초기값 보정 전에는 undefined */
  members?: number; students?: number; alumni?: number
  /** 미리 돕겠다고 올려 둔 선배 수와 남은 약속 최대 금액 합계 (실제 입금 완료와 분리) */
  offers?: number; offerMaxSum?: number
  /** 입금이 확인된 선배가 남긴 한마디. 최근 것부터 */
  cheers?: Cheer[]
}
export type Cheer = { text: string; /** 학번. 없으면 ‘익명의 선배님’ */ year?: string }
export type Kind = 'app' | 'other'
export type Req = {
  id: string; way: Way; /** 학교 쪽에서 타거나 내리는 곳 */ place: string; area: string; estimate: number; amount?: number; status: Status; sponsorSchool?: boolean; sponsorYear?: string; sponsorUniv?: string; sponsorAway?: boolean; hasPhoto: boolean; thanks?: string; thanksAt?: string
  /** app: 타고 내린 곳이 보이는 택시 앱 기록, other: 장소가 없는 종이 영수증이나 이체 내역 */
  kind?: Kind; hasAttend?: boolean
  createdAt: string; claimedAt?: string; receiptAt?: string; sentAt?: string; doneAt?: string; autoDone?: boolean; canRematch: boolean; bank?: string; account?: string; holder?: string
  /** 선배가 영수증을 돌려보낸 이유와 시각, 연결이 풀려 다시 찾기 시작한 시각 */
  returned?: string; returnedAt?: string; reopenedAt?: string
  /** 학생이 안 들어왔다고 한 시각, 선배가 다시 확인한 시각, 이 일로 이미 한 번 선배를 바꿨는지 */
  missingAt?: string; resentAt?: string; missedBefore?: boolean
  /** 내가 선배로서 남긴 한마디, 운영자가 내렸는지 */
  cheer?: string; cheerOff?: boolean
}
export type Me = {
  email: string; school: boolean; admin: boolean
  profile: { role: Role; name: string; dept?: string; year?: string; univ?: string; banned: boolean; mail?: boolean; away?: boolean } | null
  requests: Req[]; offer?: { max: number; left: number } | null
  answeredInquiries?: { id: string; title: string; answeredAt: string }[]
  reportReplies?: { id: string; reply: string; repliedAt: string }[]
} | null
export type OpenReq = { id: string; way: Way; place: string; area: string; amount: number; arrived: boolean; createdAt: string }
export type Ride = { id: string; way: Way; area: string; meet: string; departAt: string; who: 'any' | 'women' | 'men'; people: number; host: boolean; joined: boolean; chat?: string; /** 내가 들어간 방에 쌓인 대화 수 */ talks?: number; fare?: number }
/** 방 안 대화 한 줄. who는 ‘방장’이나 ‘참여자 1’ */
export type Line = { who: string; mine: boolean; at: string; text: string }
export type Talks = { people: number; lines: Line[] }
export type Report = { id: string; target: 'request' | 'ride'; targetId: string; reason: string; createdAt: string; area?: string; hasPhoto: boolean; hasAttend?: boolean; against: 'student' | 'sponsor' | 'host' | 'guest'; /** 방 신고면 그 방에서 부르는 이름(방장, 참여자 2) */ whom?: string; /** 답장을 받을 신고자를 아는지. 모르면 답장 칸을 닫는다 */ canReply?: boolean
  /** 입금 다툼이 있던 요청만. switched: 안 들어왔다고 해서 선배를 바꾼 적이 있다 */
  progress?: { amount: number; status: Req['status']; switched: boolean; sentAt?: string; missingAt?: string; resentAt?: string } }
/** 신고 확인 링크로 보는 신고 하나 */
export type Review = Omit<Report, 'targetId'> & { way?: Way; place?: string; estimate?: number; amount?: number; kind?: Kind; status?: Status; receiptAt?: string; returned?: string; /** 방 신고면 그 방의 최근 대화 */ talk?: Omit<Line, 'mine'>[] }
export type Inquiry = {
  id: string; secret: boolean; title: string; body?: string; authorLabel: string; createdAt: string
  answered: boolean; answer?: string; answeredAt?: string; mine: boolean; canDelete: boolean
}
export type StageKey = Status | 'cancelled'
export type StageStat = { count: number; sum: number }
export type Admin = Omit<State, 'cheers'> & { used: number; held?: number; rev: number; reports: Report[]; cheers: (Cheer & { id: string })[]; inquiriesWaiting?: number; stages?: Record<StageKey, StageStat> }

const MESSAGES: Record<string, string> = {
  LOGIN_REQUIRED: '로그인이 풀렸어요. 다시 로그인해 주세요.', PROFILE_REQUIRED: '먼저 가입해 주세요', BANNED: '이용이 제한된 계정이에요. 운영자에게 문의해 주세요.',
  WRONG_ROLE: '이 계정으로는 할 수 없어요', SCHOOL_ACCOUNT_REQUIRED: '학교 구글 계정으로 로그인해 주세요', ALREADY_JOINED: '이미 가입한 계정이에요',
  BAD_INPUT: '빠졌거나 잘못 적은 칸이 있어요', BAD_CHAT: '카카오톡 오픈채팅 주소(https://open.kakao.com/…)를 넣어 주세요.', BAD_TIME: '시간을 다시 확인해 주세요', NO_CONTACT: '한마디에는 연락처나 주소를 적을 수 없어요', CHEER_OFF: '운영자가 내린 한마디라 다시 쓸 수 없어요',
  OVER_LIMIT: '1인 한도 안에서 적어 주세요', ALREADY_REQUESTED: '이미 올린 요청이 있어요', ALREADY_TAKEN: '방금 다른 선배가 맡았어요',
  TOO_MANY_QUITS: '영수증을 본 뒤 연결을 여러 번 끊어서 더 맡을 수 없어요. 운영자에게 문의해 주세요.',
  TOTAL_FULL: '전체 후원 한도가 찼어요', CHANGED: '그사이 상태가 바뀌었어요. 다시 확인해 주세요.',
  NO_PHOTO: '사진을 올리지 못했어요. 다시 올려 주세요.', NO_ATTEND: '참석 사진도 올려 주세요', CONSENT_REQUIRED: '필수 동의를 확인해 주세요', PAUSED: '서비스를 잠시 멈췄어요', NOT_YET: '아직 열리지 않았어요', CLOSED: '마감됐어요',
  RIDE_FULL: '4명이 다 찼어요', RIDE_GONE: '출발했거나 없어진 방이에요', TALK_FULL: '대화가 가득 차서 더 쓸 수 없어요', ALREADY_RIDING: '이미 들어간 방이 있어요. 먼저 나와 주세요.', TOO_MANY: '신고나 문의를 너무 많이 보냈어요', STILL_LINKED: '진행 중인 요청이 끝나면 탈퇴할 수 있어요',
  NOT_FOUND: '찾을 수 없어요', BUSY: '이용자가 많아요. 잠시 뒤 다시 해 주세요.', NETWORK: '인터넷 연결을 확인해 주세요',
}
export class ApiError extends Error {
  code: string
  constructor(code: string) { super(MESSAGES[code] ?? '문제가 생겼어요. 잠시 뒤 다시 해 주세요.'); this.code = code }
}

const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
let busy = false
const busyListeners = new Set<() => void>()
/** 접속 폭주(429·503) 대기 화면 상태. 대기 중에는 자동 폴링과 긴 재시도 루프를 멈춘다. */
export const isBusy = () => busy
export const onBusy = (fn: () => void) => { busyListeners.add(fn); return () => { busyListeners.delete(fn) } }
export const setBusy = (next: boolean) => {
  if (busy === next) return
  busy = next
  busyListeners.forEach((fn) => fn())
}

/** 한꺼번에 몰려 서버 앞에서 튕긴 응답(429·503)이면 아무것도 저장되지 않았으므로, 점점 길게, 사람마다 어긋나게 쉬었다가 다시 보낸다. 서버가 이유(error)를 적어 준 응답은 다시 보내지 않는다. again은 다시 보낼 횟수 */
export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, again = 4): Promise<T> {
  if (DEMO) return (await import('./demo')).demoApi(method, path, body) as Promise<T>
  const send = () => fetch('/api' + path, method === 'GET' || method === 'DELETE' ? { method } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }).catch(() => { throw new ApiError('NETWORK') })
  const read = (x: Response) => x.json().catch(() => ({ error: x.status === 429 || x.status === 503 ? undefined : 'SERVER' }))
  const bounced = (x: Response, data: { error?: string } | null) => (x.status === 429 || x.status === 503) && !data?.error
  let r = await send(), out = await read(r)
  // 대기 화면이 이미 떠 있으면 한 번만 확인하고 끝내 서버 부담을 줄인다.
  const tries = busy ? 0 : again
  for (let i = 0; i < tries && bounced(r, out); i++) {
    // 연속 두 번 이상 튕길 때만 대기 화면을 띄워 일시적 한 번 튕김은 조용히 넘긴다.
    if (i >= 1) setBusy(true)
    await pause(200 + Math.random() * 600 * 2 ** i)
    r = await send(); out = await read(r)
  }
  if (!r.ok) {
    if (tries > 0 && bounced(r, out)) setBusy(true)
    throw new ApiError(out?.error ?? (bounced(r, out) ? 'BUSY' : 'SERVER'))
  }
  // /state는 CloudFront 10초 캐시라 서버 회복 근거가 아니다. /me는 reload()가 둘 다 성공했을 때 해제한다.
  if (busy && path !== '/state' && path !== '/me') setBusy(false)
  return out
}

/** 사진을 JPEG로 다시 그려 크기를 줄이고, 사진 속 위치 정보를 없앤다. */
export async function toJpeg(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new Error('열 수 없는 사진이에요. 캡처한 사진으로 올려 주세요.') })
  try {
    for (const { width, height } of canvasSizes(img.width, img.height)) {
      const c = document.createElement('canvas')
      try {
        c.width = width; c.height = height
        const g = c.getContext('2d')
        if (!g) continue
        g.fillStyle = '#fff'; g.fillRect(0, 0, width, height); g.drawImage(img, 0, 0, width, height)
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.85))
        if (blob?.size && blob.size <= 5 * 1024 * 1024) return blob
      } catch {
        // 일부 브라우저는 캔버스 한도를 넘으면 null 대신 예외를 던진다.
      } finally { c.width = c.height = 0 }
    }
    throw new Error('사진을 불러오지 못했어요. 더 작은 사진으로 올려 주세요.')
  } finally { img.close?.() }
}
export async function uploadPhoto(id: string, what: 'photo' | 'attend', photo: Blob) {
  const t = await api<{ url: string; fields: Record<string, string> }>('POST', `/requests/${id}/upload`, { what })
  if (DEMO) return (await import('./demo')).keepPhoto(id, what, photo)
  const f = new FormData()
  for (const [k, v] of Object.entries(t.fields)) f.append(k, v)
  f.append('file', photo)
  const r = await fetch(t.url, { method: 'POST', body: f }).catch(() => { throw new ApiError('NETWORK') })
  if (!r.ok) throw new ApiError('NO_PHOTO')
}

/** 같이 탈 때 한 사람 몫. 100원 단위로 올린다. */
export const share = (fare: number, people: number) => Math.ceil(fare / people / 100) * 100
export const won = (n: number) => n.toLocaleString('ko-KR') + '원'
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
/** 방금, 12분 전, 3시간 전. 하루가 넘으면 날짜로 적는다. */
export const ago = (iso: string, now: string) => {
  const m = Math.floor((Date.parse(now) - Date.parse(iso)) / 60e3)
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : day(iso)
}
export const day = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })

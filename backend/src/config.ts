/** 학교·행사마다 달라지는 값은 이 파일과 환경변수에만 둔다. */
const env = (k: string, fallback = '') => process.env[k] ?? fallback

export const config = {
  schoolDomain: env('SCHOOL_DOMAIN', 'hansung.ac.kr'),
  /** 후원자가 학교 이름에 이렇게 적으면 우리 학교로 본다. */
  schoolNames: env('SCHOOL_NAMES', '한성대,한성대학교').split(','),
  table: env('TABLE_NAME', 'motsun'),
  bucket: env('RECEIPT_BUCKET'),
  googleClientId: env('GOOGLE_CLIENT_ID'),
  sessionSecret: env('SESSION_SECRET'),
  /** 받을 계좌 암호화 전용 키. SESSION_SECRET과 분리해 관리한다. */
  payEncKey: env('PAY_ENC_KEY'),
  admins: env('ADMIN_EMAILS').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean),
  /** 에이전트·자동화용 운영자 토큰. 32자 이상일 때만 켜지며 문의(/api/admin/inquiries*)와 긴급 멈춤(/api/admin/pause)만 허용한다. */
  adminApiToken: env('ADMIN_API_TOKEN'),
  serviceName: env('SERVICE_NAME', '이어부기'),
  /** 알림 메일. 둘 다 있어야 보낸다. */
  mailFrom: env('MAIL_FROM'),
  siteUrl: env('SITE_URL'),
  /** 이 시각이 지나면 DynamoDB가 사람·요청·합승·신고 기록을 스스로 지운다. */
  purgeAt: Math.floor(Date.parse(env('PURGE_AT', '2027-01-08T00:00:00+09:00')) / 1000),
}

/** 운영자도 넘길 수 없는 한도. 전체 한도는 기부금품 등록 기준(1천만 원)보다 낮게 둔다. */
export const HARD = { perPerson: 50_000, totalCap: 9_900_000 }
export const RIDE_SEATS = 4
/** 방 하나에 남길 수 있는 대화 수와 한 번에 쓸 수 있는 글자 수. 방 기록 한 줄에 함께 저장하므로 DynamoDB 한도(400KB)를 넘지 않게 둔다. */
export const TALK = { lines: 300, letters: 200 }
/** 방 대화가 이만큼 끊겼다가 다시 시작될 때만, 누가 들어왔다는 소식도 이만큼에 한 번만 알림 메일을 보낸다. */
export const TALK_MAIL_MINUTES = 10
/** home: 학교에서 집으로 가는 길, come: 학교로 오는 길 */
export const WAYS = ['home', 'come'] as const
/** 학교 쪽에서 타거나 내리는 곳. 이 목록 밖이면 돕지 않는다. 화면(frontend/src/config.ts)과 똑같아야 한다. */
export const PLACES = ['한성대 정문', '한성대 후문', '한성대입구역', '창신역', '학교와 두 역 사이 길'] as const
/** 선배 한 명이 아직 안 보낸 채 동시에 맡을 수 있는 후배 수. 화면(frontend/src/config.ts)과 똑같아야 한다. */
export const MAX_UNSENT_CLAIMS = 5
/** 영수증과 계좌를 본 뒤 보내지 않고 연결을 끊을 수 있는 횟수. 넘으면 새로 맡지 못한다. 계좌만 차례로 열어 보는 일을 막는다. */
export const MAX_QUITS = 3
/** 영수증을 올린 뒤 이 시간이 지나도 선배가 안 보내면 다른 선배를 찾을 수 있다. */
export const REMATCH_HOURS = 3
/** ‘안 들어왔어요’를 누른 뒤 이 시간이 지나도 해결되지 않으면 다른 선배를 찾을 수 있다. */
export const MISSING_MINUTES = 30
/** 선배와 연결되고 이 시간이 지나도 영수증이 없으면 학생에게 알림 메일을 한 번 보내고 화면에 창을 띄운다. 화면(frontend/src/config.ts)과 똑같아야 한다. */
export const NUDGE_HOURS = 1
/** 선배가 보냈다고 표시한 뒤 이 시간이 지나도 ‘안 들어왔어요’나 신고가 없으면 자동으로 입금 확인 처리한다. 화면 문구(Student·Faq·Legal)와 같아야 한다. */
export const AUTO_CONFIRM_HOURS = 1

/** 선배가 보냈다고 한 뒤 학생이 확인하지 않아도 이 날수가 지나면 계좌를 지운다. */
export const ACCOUNT_DAYS = 3

/** 운영자는 마지막으로 버튼을 누른 뒤 이 시간이 지나면 로그아웃된다. */
export const ADMIN_IDLE_MINUTES = 30
/** 운영자가 누구 정보를 봤는지 남긴 기록을 두는 햇수. PURGE_AT과 상관없이 남는다. */
export const LOG_YEARS = 2

/** 처음 켤 때 한 번 저장되는 값. 뒤에는 운영자 화면에서 바꾼다. */
export const defaultSettings = {
  openAt: '2026-12-28T03:00:00.000Z', // 12-28 12:00 KST
  closeAt: '2026-12-28T21:00:00.000Z', // 12-29 06:00 KST
  proofCloseAt: '2026-12-30T14:59:00.000Z', // 12-30 23:59 KST
  paused: false,
  perPerson: 30_000,
  totalCap: HARD.totalCap, // 1천만 원 아래에서 가장 많이
}

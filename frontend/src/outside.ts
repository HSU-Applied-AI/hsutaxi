/** 카카오톡·인스타그램·에브리타임 같은 앱 안에서 열렸는지. 그 안에서는 구글이 로그인을 막는다. */
export function inApp(): 'kakao' | 'other' | null {
  const ua = navigator.userAgent
  if (/KAKAOTALK/i.test(ua)) return 'kakao'
  if (/Instagram|FBAN|FBAV|Line\/|NAVER\(|everytime|Threads|Barcelona|Snapchat|DaumApps/i.test(ua)) return 'other'
  const home = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  if (home) return null // 홈 화면에 추가해 연 것은 앱 속 화면이 아니다
  if (/Android/.test(ua) && /; wv\)/.test(ua)) return 'other'
  return /iPhone|iPad/.test(ua) && !/Safari\//.test(ua) ? 'other' : null
}
/** 아이폰과 아이패드. 사파리는 팝업이 막히는 경우가 많아 리다이렉트 우선, 아이폰 크롬(CriOS)은 팝업을 먼저 시도하고 막히면 리다이렉트로 전환한다. */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const isIosChrome = () => isIos() && /CriOS\//i.test(navigator.userAgent)

/** 로그인 뒤 안전하게 돌아갈 수 있는 내부 화면 목록. 외부 주소·허용되지 않은 경로는 차단한다. */
export const BACK_TO = ['/request', '/rides', '/help', '/login', '/alerts', '/me', '/inquiries'] as const
/** 신고 확인 링크: /review/<신고 번호>/<열쇠> */
export const REVIEW = /^\/review\/([0-9a-f-]{36})\/([0-9a-f]{40})$/
const RETURN_KEY = 'motsun.login.returnTo'

export function safeReturnHash(raw?: string | null): string {
  const clean = (raw ?? '').replace(/^#/, '')
  return (BACK_TO as readonly string[]).includes(clean) || REVIEW.test(clean) ? clean : ''
}
export function saveReturnHash(raw?: string | null) {
  const target = safeReturnHash(raw)
  try {
    if (target && target !== '/login') sessionStorage.setItem(RETURN_KEY, target)
    else sessionStorage.removeItem(RETURN_KEY)
  } catch { /* sessionStorage 차단 환경 무시 */ }
}
export function takeReturnHash(): string {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY)
    sessionStorage.removeItem(RETURN_KEY)
    return safeReturnHash(raw)
  } catch { return '' }
}
export function clearReturnHash() {
  try { sessionStorage.removeItem(RETURN_KEY) } catch { /* ignore */ }
}
/** 텔레그램 안에서 열렸는지. 사파리나 크롬인 척해서 userAgent로는 모르고, 텔레그램이 심는 값으로 안다. 구글 로그인이 되는지 확인하지 못해 단추는 그대로 두고 안내만 더한다. */
export const inTelegram = () => 'TelegramWebviewProxy' in window
export const openOutside = () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) }
/** 카카오 T를 연다. 카카오 공식 실행 쪽(t.kakao.com/launch)이 쓰는 주소와 똑같이 둔다. 안드로이드는 앱이 없으면 설치 화면이 열린다. */
export const openKakaoT = () => { location.href = /Android/.test(navigator.userAgent) ? 'intent:kakaot://launch#Intent;package=com.kakao.taxi;end;' : 'kakaot://launch' }

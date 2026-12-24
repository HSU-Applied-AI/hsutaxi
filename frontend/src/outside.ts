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
export const openOutside = () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) }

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
/** 아이폰과 아이패드. 구글 로그인 팝업이 안 돼서 화면째 옮겨 가야 한다. 아이패드는 맥인 척한다. */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
/** 텔레그램 안에서 열렸는지. 사파리나 크롬인 척해서 userAgent로는 모르고, 텔레그램이 심는 값으로 안다. 구글 로그인이 되는지 확인하지 못해 단추는 그대로 두고 안내만 더한다. */
export const inTelegram = () => 'TelegramWebviewProxy' in window
export const openOutside = () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) }
/** 카카오 T를 연다. 카카오 공식 실행 쪽(t.kakao.com/launch)이 쓰는 주소와 똑같이 둔다. 안드로이드는 앱이 없으면 설치 화면이 열린다. */
export const openKakaoT = () => { location.href = /Android/.test(navigator.userAgent) ? 'intent:kakaot://launch#Intent;package=com.kakao.taxi;end;' : 'kakaot://launch' }

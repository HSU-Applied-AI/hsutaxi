// 앱 구분 방식과 여는 주소는 openmotsun(MIT)의 login-button.tsx를 고쳐 썼다. frontend/THIRD_PARTY_NOTICES.md 참고.
import { Notice, useApp } from './ui'

const ua = navigator.userAgent, kakao = /KAKAOTALK/i.test(ua)
/** 구글은 앱 안에서 열린 브라우저의 로그인을 막는다. */
export const inApp = /KAKAOTALK|Instagram|Barcelona|FBAN|FBAV|Line\/|NAVER\(inapp|everytime|; wv\)/i.test(ua)

export function InApp() {
  const { say } = useApp(), url = location.origin + '/', android = /Android/i.test(ua)
  const open = kakao ? `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}` : android ? `intent://${location.host}/#Intent;scheme=https;end` : ''
  const copy = () => navigator.clipboard.writeText(url).then(() => say('주소를 복사했어요.'), () => say('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.', true))
  return (
    <>
      <Notice title="사파리나 크롬에서 열어 주세요">지금은 앱 안에서 열린 화면이라 구글 로그인이 막혀요. {open ? '아래 버튼이 안 되면 주소를 복사해 붙여 넣어 주세요.' : '메뉴에서 ‘브라우저로 열기’를 누르거나 주소를 복사해 붙여 넣어 주세요.'}</Notice>
      {open && <a className="button main wide" href={open}>기본 브라우저로 열기</a>}
      <p className="url">{url}</p>
      <button type="button" className="ghost" onClick={() => void copy()}>주소 복사</button>
    </>
  )
}

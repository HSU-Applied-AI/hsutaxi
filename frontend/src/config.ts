/** 이름·행사·학교가 바뀌면 여기만 고친다(브라우저 탭 이름은 index.html). */
export const NAME = '이어부기'
export const EVENT = { title: '한성대 학생총회', when: '12월 28일(월) 오후 5시', where: '낙산관 체육관' } // 총학생회 공지 원문으로 확인할 것
export const SCHOOL_DOMAIN = 'hansung.ac.kr'
export const CONSENT_VERSION = '2026-12-26 개정'
/** 학교 쪽에서 택시를 타거나 내릴 수 있는 곳. 한성대에서 한성대입구역(직선 약 800m)과 창신역(약 500m)까지다. 휴대폰 위치는 쓰지 않는다. 바꾸면 서버 목록도 함께 고친다. */
export const PLACES = ['한성대 정문', '한성대 후문', '한성대입구역', '창신역', '학교와 두 역 사이 길']
/** 선배 한 명이 아직 안 보낸 채 동시에 맡을 수 있는 후배 수. 바꾸면 서버(backend/src/config.ts)도 같이 바꾼다. */
export const MAX_UNSENT_CLAIMS = 5
/** 선배와 연결되고 이 시간이 지나도 영수증을 안 올렸으면 알림 창을 띄운다. 바꾸면 서버(backend/src/config.ts)도 같이 바꾼다. */
export const NUDGE_HOURS = 1
/** 영수증에 적힌 주소를 견줘 볼 동네 이름 */
export const PLACE_DONGS = '성북구 삼선동·동소문동, 종로구 창신동·숭인동'
/** 계좌를 적을 때 고르는 은행. 많이 쓰는 순서로 둔다. */
export const BANKS = ['카카오뱅크', '토스뱅크', '국민은행', '신한은행', '우리은행', '하나은행', '농협은행', '기업은행', '케이뱅크', '새마을금고', '우체국', '신협', 'SC제일은행', 'iM뱅크', '부산은행', '경남은행', '광주은행', '전북은행', '제주은행', '수협은행', '산업은행', '한국씨티은행', '지역농축협', '증권사']
const purgeAt = import.meta.env.VITE_PURGE_AT || '2027-01-08T00:00:00+09:00'
export const PURGE_DATE = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' }).format(new Date(purgeAt))
const awsRegion = import.meta.env.VITE_AWS_REGION || 'ap-northeast-2'
export const AWS_STORAGE_REGION = awsRegion === 'ap-northeast-2' ? '대한민국 서울' : `아마존웹서비스 ${awsRegion} 지역`
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
export const INSTAGRAM = { handle: '@hsutaxi', url: 'https://www.instagram.com/hsutaxi/' }
/** contact가 비었거나 배포 기본값 '추후 공지'이면 인스타그램 DM 안내를 기본값으로 쓴다. */
export const OPERATOR = {
  name: import.meta.env.VITE_OPERATOR_NAME || '(운영자 이름 미정)',
  contact: (import.meta.env.VITE_OPERATOR_CONTACT || '').replace(/^추후 공지$/, '') || `인스타그램 DM ${INSTAGRAM.handle}`,
}
/** 구글 로그인 값이 없으면 서버 없이 가상 데이터로 연다. */
export const DEMO = !GOOGLE_CLIENT_ID

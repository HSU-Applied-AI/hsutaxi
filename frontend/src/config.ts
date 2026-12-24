/** 이름·행사·학교가 바뀌면 여기만 고친다(브라우저 탭 이름은 index.html). */
export const NAME = '부기택시'
export const EVENT = { title: '한성대 학생총회', when: '12월 28일(월) 오후 5시', where: '낙산관 체육관' } // 총학생회 공지 원문으로 확인할 것
export const SCHOOL_DOMAIN = 'hansung.ac.kr'
export const CONSENT_VERSION = '2026-12-24'
export const PURGE_DATE = '2027년 1월 8일'
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
export const OPERATOR = { name: import.meta.env.VITE_OPERATOR_NAME || '(운영자 이름 미정)', contact: import.meta.env.VITE_OPERATOR_CONTACT || '(문의처 미정)' }
/** 구글 로그인 값이 없으면 서버 없이 가상 데이터로 연다. */
export const DEMO = !GOOGLE_CLIENT_ID

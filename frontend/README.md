# 한성멋선(가칭) 프론트

총회 날 밤 택시비가 필요한 재학생과 도와줄 선배를 잇는 휴대폰 전용 화면(넓은 화면에서는 가운데에 휴대폰 폭으로 보인다). React 19 · TypeScript · Vite. **아직 배포하지 않았다.**

## 실행

Node 24가 필요하다.

```sh
npm ci
npm run dev      # http://localhost:5173
npm run build    # 형 검사 후 dist/에 빌드
```

`VITE_GOOGLE_CLIENT_ID`가 없으면 **시연 화면**으로 열린다. 서버 없이 가상 데이터로 돌고, 맨 위 막대에서 로그인 전·재학생·선배·가입 전·운영자를 바꿔 볼 수 있다. 새로고침하면 데이터가 처음으로 돌아간다.

진짜 API에 붙이려면 `.env.example`을 `.env`로 복사해 값을 채우고 `backend`의 로컬 서버(8787번)를 켠다. `/api` 요청은 그쪽으로 넘어간다. 구글 로그인 대신 브라우저에서 `/api/dev/login/student`(`alumni`·`admin`·`new`)를 열면 가상 인물로 들어간다.

## 구성

| 파일 | 내용 |
|---|---|
| `src/main.tsx` | 화면 이동, 머리말·메뉴, 로그인과 역할 확인 |
| `src/pages/` | 첫 화면, 학생 요청, 같이 타기, 선배, 운영자, 가입, 약관·개인정보 |
| `src/ui.tsx` | 여러 화면이 함께 쓰는 입력 칸, 확인 창, 신고, 영수증 보기 |
| `src/api.ts` | 서버 요청과 오류 문구, 사진 줄이기 |
| `src/demo.ts` · `src/DemoBar.tsx` | 시연용 가상 데이터와 역할 바꾸기 |
| `src/config.ts` | 이름, 행사 정보, 개인정보 삭제일, 운영자 정보 |
| `src/Scene.tsx` | 첫 화면 그림(낙산 성곽, 거북이 탄 택시). 학교 로고와 상상부기는 쓰지 않는다 |
| `src/styles.css` | 색과 배치. 색은 한성대 공식 색만 쓰고 맨 위 변수에서 바꾼다 |

## 공개하기 전에 채울 것

- 운영자 이름과 문의처 (`VITE_OPERATOR_NAME`, `VITE_OPERATOR_CONTACT`)
- 구글 로그인 클라이언트 ID와 실제 로그인 확인
- 약관·개인정보처리방침 법률 검토. 검토가 끝나면 `src/pages/Legal.tsx`의 초안 표시를 지운다
- 총회 날짜와 장소를 총학생회 공지와 대조 (`src/config.ts`)

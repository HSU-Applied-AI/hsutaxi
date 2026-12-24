# 이어부기 프론트

총회에 오가는 택시비가 필요한 재학생과 도와줄 선배를 잇는 휴대폰 전용 화면입니다. 넓은 화면에서는 가운데에 휴대폰 폭으로 보입니다. React 19, TypeScript, Vite로 만들었습니다. 실제 주소는 https://hsutaxi.site 이고, `hansung-motsun` 저장소의 main에 올리면 자동 검사를 거쳐 배포됩니다.

## 화면

캡처 속 사람·금액·계좌는 모두 가상입니다.

![누구나 보는 화면](docs/1-common.png)
![재학생 화면](docs/2-student.png)
![선배 화면](docs/3-alumni.png)
![같이 타기와 운영자 화면](docs/4-rides-admin.png)

## 실행

Node 24가 필요합니다.

```sh
npm ci
npm run dev      # http://localhost:5173
npm run build    # 형 검사 후 dist/에 빌드
```

`VITE_GOOGLE_CLIENT_ID`가 없으면 **시연 화면**으로 열립니다. 서버 없이 가상 데이터로 돌고, 맨 위 막대에서 로그인 전·재학생·선배·가입 전·운영자를 바꿔 볼 수 있습니다. 새로고침하면 데이터가 처음으로 돌아갑니다.

### 진짜 API에 붙이기

`.env.example`을 `.env`로 복사해 값을 채우고 `backend`의 로컬 서버(8787번)를 켭니다. `/api` 요청은 그쪽으로 넘어갑니다. 구글 로그인 대신 브라우저에서 `/api/dev/login/student`(`alumni`·`admin`·`new`)를 열면 가상 인물로 들어갑니다.

## 구성

| 파일 | 내용 |
|---|---|
| `src/main.tsx` | 화면 이동, 머리말·메뉴, 로그인과 역할 확인 |
| `src/pages/` | 첫 화면, 학생 요청, 같이 타기, 선배, 운영자, 가입, 약관·개인정보 |
| `src/ui.tsx` | 여러 화면이 함께 쓰는 입력 칸, 확인 창, 신고, 영수증 보기 |
| `src/api.ts` | 서버 요청과 오류 문구, 사진 줄이기 |
| `src/notices.ts` | 알림 목록과 '지금 할 일'. 요청이 바뀐 시각에서 만듭니다 |
| `src/outside.ts` | 카카오톡·인스타그램 같은 앱 안에서 열렸는지 확인 |
| `src/demo.ts` · `src/DemoBar.tsx` | 시연용 가상 데이터와 역할 바꾸기 |
| `src/config.ts` | 이름, 행사 정보, 타고 내리는 곳, 은행 목록, 개인정보 삭제일, 운영자 정보 |
| `src/way.ts` | 오는 길과 가는 길에 따라 달라지는 말 |
| `src/Scene.tsx` | 첫 화면 그림(낙산 성곽과 택시)과 진행 표시 택시 |
| `public/hero-scene.jpg` | 첫 화면 그림 |
| `public/hansung-logo.png` · `hsu-*.png` · `favicon-hsu.png` | 한성대 로고와 앱 아이콘 |
| `src/styles.css` | 아이폰 앱 모양의 색과 배치. 색은 한성대 공식 색을 바탕으로 하고, 주요 색은 맨 위 변수에서 바꿉니다 |

## 공개하면서 확인할 것

- 운영자 이름과 문의처(`VITE_OPERATOR_NAME`, `VITE_OPERATOR_CONTACT`). 비어 있거나 기본값이면 약관과 개인정보처리방침 맨 위에 '초안입니다'가 뜹니다.
- 약관·개인정보처리방침 법률 검토
- 총회 날짜와 장소를 총학생회 공지와 대조 (`src/config.ts`)
- 한성대 로고를 비공식 서비스에 써도 되는지 학교(글로컬상생홍보팀)에 확인
- 진짜 아이폰에서 로그인, 사진 올리기, 카카오 T 열기
- 선배 화면에 "영수증이 올라오면 3시간 안에 보내 주세요" 안내 넣기. 지금은 학생 화면과 자주 묻는 질문에만 있습니다.

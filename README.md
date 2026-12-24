# 이어부기

[![CI](https://github.com/HSU-Applied-AI/hansung-motsun/actions/workflows/ci.yml/badge.svg)](https://github.com/HSU-Applied-AI/hansung-motsun/actions/workflows/ci.yml)
[![Deploy](https://github.com/HSU-Applied-AI/hansung-motsun/actions/workflows/deploy.yml/badge.svg)](https://github.com/HSU-Applied-AI/hansung-motsun/actions/workflows/deploy.yml)

한성대 학생총회에 오가는 택시비가 필요한 재학생과, 도와줄 선배를 잇는 휴대폰 웹 서비스입니다.

**바로 가기: https://hsutaxi.site**

![첫 화면부터 요청, 맡기, 송금, 입금 확인까지](docs/images/screens.png)

*캡처 속 사람·금액·계좌는 모두 가상입니다. 화면 전체는 [frontend/README.md](frontend/README.md)에 있습니다.*

## 왜 만들었나요?

총회가 늦게 끝나면 막차가 끊길 수 있고, 총회에 오가는 택시비는 학생에게 부담이 됩니다. 그래서 돕고 싶은 선배와 도움이 필요한 후배를 바로 이어 줍니다. '이어부기'는 선후배를 **잇는다**는 말과 한성대 상징 **부기**를 합친 이름입니다.

- 서비스는 **돈을 받거나 맡지 않습니다.** 선배가 학생 계좌로 직접 보냅니다.
- 학교나 총학생회가 운영하는 것이 아닙니다.
- 안건 찬반이나 투표 여부와 상관없고, 묻지도 않습니다.

## 어떻게 쓰나요?

```mermaid
sequenceDiagram
    actor S as 재학생
    participant A as 이어부기
    actor B as 선배
    S->>A: 택시비 요청 (길, 장소, 동네, 예상 금액)
    B->>A: 직접 맡기 또는 미리 돕기 켜기
    A-->>S: 선배와 연결됐다고 알림
    Note over S: 택시를 탑니다
    S->>A: 영수증, 계좌 올리기 (필요하면 참석 사진)
    A-->>B: 영수증과 계좌를 보여 줌
    B->>S: 은행 앱으로 직접 송금
    B->>A: 송금 완료 누르기
    S->>A: 입금 확인 누르기
    Note over A: 계좌와 참석 사진을 바로 지웁니다
```

| 누구 | 로그인 | 할 수 있는 일 |
|---|---|---|
| 재학생 | 학교 구글 계정(`@hansung.ac.kr`) | 택시비 요청, 영수증 올리기, 입금 확인, 같이 타기 |
| 선배 | 아무 구글 계정 | 후배 맡기, 미리 돕기, 영수증 돌려보내기, 송금 알리기 |
| 운영자 | 정해 둔 계정 | 모두 멈추기, 시간·한도 바꾸기, 신고 처리 |

- **미리 돕기**: 선배가 한 명당 금액과 인원(1~3명)을 정해 두면 맞는 후배와 바로 이어집니다.
- **같이 타기**: 같은 방향 재학생끼리 최대 4명이 한 택시를 탑니다. 예상 요금을 적으면 한 사람 몫을 계산해 줍니다.

## 정해진 규칙

| 규칙 | 지금 값 |
|---|---|
| 받을 수 있는 금액 | 한 번에 최대 30,000원, 서비스 전체 500만 원 |
| 횟수 | 오는 길 한 번, 가는 길 한 번 |
| 장소 | 한성대 정문·후문, 한성대입구역, 창신역, 그 사이 길에서 타거나 내린 택시 |
| 총회 참석 사진 | 집에 가는 길은 늘, 학교 오는 길은 종이 영수증이나 이체 내역일 때만 |
| 선배 표시 | '18학번 선배 부기'. 한성대를 다니지 않았으면 '익명의 선배님' |
| 한 선배가 동시에 맡는 수 | 아직 안 보낸 요청 3건까지. 도운 총액에는 제한이 없습니다 |
| 선배가 돈을 안 보낼 때 | 영수증을 올리고 3시간 뒤 다른 선배를 찾을 수 있습니다(영수증 마감 전까지) |
| 보냈다는데 안 들어왔을 때 | 30분 뒤 다른 선배를 한 번 찾을 수 있고(영수증 마감 전까지), 운영자에게도 알립니다 |
| 계좌만 보고 끊는 선배 | 세 번 끊으면 더 맡을 수 없습니다 |

금액은 운영자 화면에서 바꿀 수 있습니다. 전체 한도는 기부금품 모집 등록 기준(1천만 원)보다 낮은 990만 원을 넘기지 못하게 막아 두었습니다.

### 일정 (한국 시각)

| 때 | 무엇 |
|---|---|
| 12월 24일 00:00 | 요청 받기 시작 |
| 12월 28일 17:00 | 한성대 학생총회 (낙산관 체육관) |
| 12월 29일 06:00 | 새 요청 마감 |
| 12월 30일 23:59 | 영수증 마감 |
| 2027년 1월 8일 00:00 | 남은 개인정보 자동 삭제 |

## 개인정보와 안전

- 계좌번호와 예금주는 따로 보관하고 한 번 더 암호화합니다. 맡은 선배에게만, 영수증이 올라온 뒤부터 입금 확인 전까지 보입니다.
- 입금을 확인하면 계좌와 참석 사진을 바로 지웁니다. 확인이 없으면 계좌는 송금 표시 3일 뒤부터 아무에게도 보이지 않고 며칠 안에 지워집니다. 안 들어왔다고 알린 건은 해결될 때까지 두되 2027년 1월 8일을 넘기지 않습니다.
- 영수증은 입금 확인 뒤 선배에게 닫힙니다. 사진에 든 촬영 위치 정보는 올릴 때 뺍니다.
- 휴대폰 위치, 주민등록번호, 신분증, 투표 내용은 받지 않습니다.
- 운영자가 누구 정보를 봤는지 남기고 2년 보관합니다.

법에서 챙길 것은 [docs/개인정보-법률-점검.md](docs/개인정보-법률-점검.md)에 있습니다.

## 기술 구성

| 부분 | 쓰는 것 |
|---|---|
| 화면 | React 19, TypeScript, Vite |
| 서버 | AWS Lambda(Node.js 24), API Gateway, DynamoDB |
| 사진 | 비공개 S3, 짧게 열리는 주소 |
| 로그인 | Google 로그인 |
| 알림 메일 | AWS SES |
| 배포 | GitHub Actions, Terraform, Ansible |

켜 두는 서버가 없어 쓰지 않을 때는 서버 비용이 거의 들지 않습니다.

![이어부기 전체 인프라 구조](docs/images/infra-architecture.png)

자세한 설명은 [docs/인프라-아키텍처.md](docs/인프라-아키텍처.md)에 있습니다.

## 저장소 구조

| 폴더 | 내용 | 설명서 |
|---|---|---|
| `frontend/` | 화면 | [frontend/README.md](frontend/README.md) |
| `backend/` | API 서버와 시험 | [backend/README.md](backend/README.md) · [남은 일](backend/TODO.md) |
| `infra/` | AWS 구성과 배포 자동화 | [infra/README.md](infra/README.md) |
| `docs/` | 인프라 구조, 개인정보·법률 점검, 그림 | |
| `.github/workflows/` | 자동 검사(`ci.yml`)와 배포(`deploy.yml`) | |

## 내 컴퓨터에서 켜기

Node 24 이상이 필요합니다. 화면만 볼 때는 서버가 없어도 됩니다.

```sh
cd frontend
npm ci
npm run dev      # http://localhost:5173, 가상 데이터로 도는 시연 화면
```

서버까지 붙여 보려면 Docker를 켜고 다른 터미널에서 아래를 실행한 뒤, [frontend/README.md](frontend/README.md)의 '진짜 API에 붙이기'를 따릅니다.

```sh
cd backend
npm ci
npm run db       # 시험용 DB
npm test
npm run dev      # http://127.0.0.1:8787
```

## 고치고 올리기

1. `main`에 올리면 자동 검사가 돕니다. 화면 빌드, 서버 시험, 인프라 문법을 봅니다.
2. 검사를 모두 통과하면 **바로 실제 사이트에 반영됩니다.** 하나라도 실패하면 반영되지 않습니다.
3. 여러 명이 함께 고치니 올리기 전에 최신 `main`을 받아 합칩니다.

배포에 쓰는 값은 GitHub Actions 설정에 있습니다. 로그인 서명 키와 계좌 암호화 키는 Terraform이 만들어 원격 상태 파일과 Lambda에 둡니다. 금액과 시간은 운영자 화면에서 바꿉니다. 비밀 값은 저장소에 두지 않습니다.

## 만든 사람

| GitHub | 맡은 일 |
|---|---|
| [YONGJI04](https://github.com/YONGJI04) | 서비스 규칙, 화면 |
| [yeounhyeok](https://github.com/yeounhyeok) | AWS 인프라, 도메인, 자동 배포, 구글 로그인 설정 |
| [donghee-ai](https://github.com/donghee-ai) | API 서버, 시험, 보안 점검 |
| [Se0taeh0](https://github.com/Se0taeh0) | 계좌 암호화, 개인정보 안내 |
| [rkdworn](https://github.com/rkdworn) | 화면 디자인 개편 |

건국대 [openmotsun](https://github.com/Marathoner-dev/openmotsun)의 공개 코드와 설명서를 참고했습니다.

## 이름에 대해

한성멋선(처음 가칭) → 부기택시 → **이어부기**로 바뀌었습니다. 저장소와 AWS 자원 이름에는 처음 이름 `hansung-motsun`이 남아 있습니다. AWS 배포 권한이 저장소 이름을 확인하기 때문에, 저장소 이름만 먼저 바꾸면 배포가 멈춥니다. 바꾸는 순서는 [infra/README.md](infra/README.md#저장소-이름을-바꿀-때)에 있습니다.

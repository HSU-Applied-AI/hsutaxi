# 백엔드에 남은 일

화면(`../frontend`)은 아래 기능까지 만들어져 있고, 지금은 시연용 가상 데이터로만 돈다. 백엔드에는 아직 없다. 요청·응답 모양은 `frontend/src/api.ts`의 타입이, 동작은 `frontend/src/demo.ts`가 기준이다.

총회가 12월 28일(월)이라 위에 있는 것부터 한다.

## 1. 새 주소

| 주소 | 받는 값 | 하는 일 |
|---|---|---|
| `POST /api/requests/:id/return` | `reason` (1~100자) | 선배가 영수증을 돌려보낸다. `receipt` → `claimed`. `returned`에 이유, `returnedAt`에 시각을 적고 `receiptAt`은 지운다. 은행·계좌·예금주·금액은 남겨 학생이 고쳐 올리게 한다 |
| `POST /api/offer` | `max`(원), `count`(1~3) | 선배가 미리 도움을 올려 둔다. 한 선배에 하나, 다시 올리면 덮어쓴다. 올리는 순간 기다리는 요청 중 금액이 맞는 것부터 잇는다 |
| `POST /api/offer/cancel` | 없음 | 미리 돕기를 끈다. 이미 이어진 요청은 그대로 둔다 |
| `POST /api/notify` | `mail`(참/거짓) | 메일 알림을 켜고 끈다. 처음 값은 켜짐 |
| `POST /api/leave` | 없음 | 탈퇴. 아래 5번 |
| `POST /api/rides/:id/close` | 없음 | 방장만 방을 닫는다 |

경로가 `/api/offer`, `/api/notify`, `/api/leave`처럼 id가 없으므로 `handler.ts`의 `routes`에 그대로 더하면 된다.

## 2. 바뀌는 주소

- `POST /api/requests`: 올릴 때 금액이 맞는 도움(`max >= estimate`)이 있으면 가장 먼저 올린 선배와 바로 잇는다. 전체 한도, 선배당 안 보낸 요청 세 건, 일시정지 조건은 `claim`과 똑같이 지킨다. 둘이 동시에 올려도 남은 사람 수(`left`)를 넘지 않게 한 트랜잭션으로 묶는다.
- `POST /api/requests/:id/receipt`: 다시 올리면 `returned`, `returnedAt`을 지우고, 금액 합계(`used`)는 처음 예상이 아니라 직전 `amount`와의 차이만큼 고친다.
- `POST /api/requests/:id/cancel`: 돌려보낸 뒤에는 취소할 수 없다(지금 조건 그대로).
- `POST /api/profile`: `agreed`(문자 목록)를 받는다. 모두 있어야 가입된다. 무엇에 언제 동의했는지 `consent` 버전과 함께 저장한다.
  - 재학생: `terms`, `privacy`, `attend`, `share`, `age`
  - 선배: `terms`, `privacy`, `share`, `age`
- `POST /api/rides`: `fare`(1,000~1,000,000원)를 받는다.
- `POST /api/rides/:id/leave`: 방장이 나가면 방을 닫지 말고 남은 사람 중 하나를 `hostId`로 바꾼다. 혼자였으면 닫는다.

## 3. 응답에 더할 값

| 주소 | 더할 값 |
|---|---|
| `GET /api/state` | `offers`: 미리 도움을 올려 둔 선배 수 |
| `GET /api/me` | `profile.mail`, `offer`(`{ max, left }` 또는 `null`), 요청마다 `claimedAt`, `receiptAt`, `sentAt`, `doneAt`, `returned`, `returnedAt`, `reopenedAt` |
| `GET /api/rides` | `fare` |

`reopenedAt`은 선배가 그만 맡거나, 다른 선배를 찾거나, 운영자가 연결을 끊어 다시 `open`이 된 시각이다. 새로 이어지면 지운다. 화면의 알림 목록은 이 시각들로 만들기 때문에 알림을 따로 저장하지 않아도 된다.

## 4. 메일 알림과 자동 해제

- 보낼 때: 이어짐(학생, 미리 돕기로 이어진 선배), 영수증 올라옴(선배), 돌려보냄(학생), 보냄(학생), 입금 확인(선배), 연결이 풀림(학생)
- 메일에는 상대, 금액, 계좌, 동네를 적지 않는다. "부기택시에서 확인해 주세요"와 주소만 넣는다. 화면에도 그렇게 안내했다.
- 메일이 실패해도 원래 일(맡기, 송금 표시)은 성공해야 한다.
- AWS SES를 쓴다면 새 계정은 미리 등록한 주소로만 보낼 수 있다. 바깥으로 보내려면 승인을 신청해야 하고 시간이 걸리니 **가장 먼저 신청한다.** 다른 회사를 쓰면 `frontend/src/pages/Legal.tsx`의 "정보를 맡기는 곳"을 고친다.
- 영수증 마감(`proofCloseAt`)이 지나도 `claimed`면 연결을 풀고 `used`, `linked`, 선배의 `unsent`를 되돌린다. 하루 한 번 도는 예약 실행이나 조회할 때 처리하면 된다.

## 5. 탈퇴

- 막는 경우(`STILL_LINKED`, 409): 학생은 요청이 `claimed`·`receipt`·`sent`일 때, 선배는 맡은 요청이 `claimed`·`receipt`일 때.
- 이름, 학번, 트랙, 메일, 기다리던 요청, 미리 올린 도움, 들어간 방을 지우고 로그아웃시킨다.
- 이미 받은 학생이 탈퇴 뒤 다시 가입해 또 받지 못하게, 구글 식별값을 되돌릴 수 없게 바꾼 표시만 `PURGE_AT`까지 남긴다. 이용이 막힌 계정도 같은 방법으로 다시 가입하지 못하게 한다.

## 시험에 넣을 것

- 도움 하나(남은 1명)에 학생 여럿이 동시에 요청해도 한 명만 이어진다.
- 미리 돕기로 이어질 때도 전체 한도와 선배당 세 건을 넘지 않는다.
- 돌려보내고 다시 올린 뒤에도 `used`가 실제 금액 합과 같다.
- 다른 선배는 남의 영수증을 돌려보낼 수 없다.
- 받은 학생이 탈퇴하고 다시 가입해도 요청할 수 없다.

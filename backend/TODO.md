# 다른 담당에게 부탁할 일

아래가 되어야 실제로 쓸 수 있다.

## 백엔드

- **구글 로그인 돌아오는 길(급함)**: 구글 문서가 [아이폰에서는 redirect 방식이어야 한다](https://developers.google.com/identity/gsi/web/guides/supported-browsers)고 적어 두었는데, 지금 화면은 팝업 방식이다. `POST /api/auth/google/callback`을 만들어 주면 화면을 redirect로 바꾼다.
  - 본문은 JSON이 아니라 `application/x-www-form-urlencoded`이고 `credential`, `g_csrf_token`, `state`가 온다. JSON만 받는 검사에서 이 경로만 뺀다.
  - 쿠키 `g_csrf_token`과 본문 `g_csrf_token`이 둘 다 있고 같은지 먼저 본다. 그다음은 `POST /api/auth/google`과 같이 `verifyGoogle`로 확인하고 로그인 쿠키를 준다.
  - 되면 303으로 `/#` + `state`로 보낸다. `state`는 `/request`, `/rides`, `/help`, `/login`, `/alerts` 중 하나만 받고, 아니면 `/login`으로 본다. 안 되면 303으로 `/?login=fail#/login`으로 보낸다.
  - 구글 콘솔의 승인된 리디렉션 URI에 `https://(실제 주소)/api/auth/google/callback`을 넣어야 한다.
- **입금 확인 뒤 영수증 닫기**: `photo()`가 `done`이 된 뒤에도 맡은 선배에게 영수증을 보여 준다. 가입 동의에는 "입금을 확인할 때까지"라고 적어 두었으니, `done`이면 선배에게 `NOT_FOUND`를 준다. 학생 본인과 신고를 보는 운영자는 그대로 둔다.
- **막힌 요청 기록 남기기**: `handler.ts`가 `Fail`(4xx)을 기록하지 않아서, 가입이 안 된다는 말이 들어와도 `BAD_INPUT`인지 `CONSENT_REQUIRED`인지 `NOT_YET`인지 알 수 없다. `console.warn`으로 `{ route, status, code }`만 남긴다. 500 때처럼 경로의 번호는 `:id`로 바꾸고, 메일·이름·계좌·입력값은 남기지 않는다. 로그인하지 않은 사람의 401은 많이 쌓이니 빼도 된다.

## 화면

- **안 들어왔어요**: 상태가 `sent`인 학생에게 `POST /api/requests/:id/missing` 버튼을 보여 준다. 누르면 `missingAt`이 생긴다.
  - 선배에게는 `missingAt`이 있으면 "계좌와 이체 내역을 다시 확인해 주세요"와 `POST /api/requests/:id/resent`(다시 확인했어요) 버튼을 보여 준다. 누르면 `resentAt`이 생기고 30분을 한 번 더 기다린다.
  - 30분이 지나면 `canRematch`가 참이 된다. 다른 선배 찾기 버튼은 `sent`에서도 이 값으로 보인다. 두 번째부터는 참이 되지 않으니 "운영자가 확인하고 있어요"라고 안내한다.
- **다른 학교 후원자**: 선배 가입 때 학교 이름 칸을 두고 `univ`(2~20자, 한글·영문·띄어쓰기)로 보낸다. 우리 학교면 비운다. 학생에게는 `sponsorUniv`, 본인에게는 `profile.univ`로 온다. 본인이 적은 내용이라고 표시하고, 개인정보 안내의 수집·제공 항목에도 학교 이름을 더한다.
- 새 실패 코드: `CONSENT_REQUIRED`(필수 동의가 빠짐)
- `NO_PHOTO`는 사진이 없을 때뿐 아니라 JPEG가 아니거나 깨졌을 때도 온다.
- 보냈다고 한 지 3일이 지나면 `sent`인데 `bank`, `account`, `holder`가 없을 수 있다. 그때는 "보관 기간이 지나 계좌를 지웠어요"라고 보여 준다.
- 운영자는 30분 동안 버튼을 누르지 않으면 로그아웃된다. `GET /api/me`가 `null`로 온다.
- 개인정보 안내에 계좌 보관 기간(보낸 뒤 3일, 문제가 있으면 해결될 때까지)과 운영자 기록 2년 보관을 적는다.
- 영수증 마감이 지나면 선배는 돌려보낼 수 없다(`CLOSED`). 학생이 다시 올릴 수 없기 때문이다.

## 배포

- **접수를 열기 전에** `data.tf`의 `list` 색인을 `projection_type = "INCLUDE"`로 바꾸고 `non_key_attributes`에 `src/db.ts`의 `LISTED`를 그대로 넣는다. `ALL`이어도 돌아가지만 학생 식별값과 오픈채팅 주소가 색인에 한 벌 더 생긴다. 이미 `ALL`로 배포돼 있어 바꾸면 색인을 다시 만든다. 만드는 동안 목록이 안 열릴 수 있다.
- 운영자 기록(`LOG#`)은 2년 남아야 한다. 행사가 끝나도 DynamoDB 표를 지우지 않는다. 지워야 하면 먼저 이 기록을 다른 곳에 옮긴다. 정리 Lambda는 `ttl`이 지난 것만 지우므로 그대로 두면 된다.
- 운영자를 더하거나 뺀 날짜와 이유를 3년 보관한다. `ADMIN_EMAILS`는 GitHub 시크릿이라 바뀐 내용이 남지 않는다.
- 메일을 쓰려면 SES에서 보내는 주소를 확인받고, 외부 발송 승인을 신청하고, `ses:SendEmail` 권한과 환경변수 `MAIL_FROM`, `SITE_URL`(https 주소)을 넣는다. 둘 중 하나라도 없으면 메일만 보내지 않는다.
- `SESSION_SECRET`을 바꾸면 탈퇴한 사람을 알아보는 표시도 달라진다. 행사 중에는 바꾸지 않는다.
- 배포 전에 시험을 돌리려면 `npm run db`로 시험용 DB를 먼저 켜야 한다.

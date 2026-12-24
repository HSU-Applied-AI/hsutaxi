# 이어부기 인프라 (Terraform + Ansible)

AWS 네이티브 서버리스 구성입니다(서울 리전 `ap-northeast-2`, CloudFront ACM만 `us-east-1`). 2026-12-24부터 **https://hsutaxi.site 로 운영 중**이고, `main`에 올리면 CI를 거쳐 자동으로 배포됩니다.

## 확정 인프라 구성

| 계층 | AWS 서비스 | 비고 |
| --- | --- | --- |
| Auth | Google OAuth (`hd` 검증) | `@hansung.ac.kr` Workspace, 인증 메일 없음 |
| Mail | SES (서울) | `noreply@hsutaxi.site` 진행 알림 메일 |
| Web | S3 (Private + OAC) + CloudFront | `PriceClass_200`, HTTP/2+3, CSP·HSTS 헤더 |
| API | API Gateway HTTP API + Lambda (`arm64`) | `ANY /api/{proxy+}`, 쓰로틀링(100 req/s, burst 200) |
| DB | DynamoDB On-Demand (`PAY_PER_REQUEST`) | GSI `listed`, TTL, SSE, 삭제 보호 기본 활성화 |
| Proof | S3 (Private + HTTPS 강제 + CORS) | Presigned POST/GET, 수명주기 자동 만료 |
| Cron | EventBridge Rule → Purge Lambda | 매일 00:05 KST, `PURGE_AT` 도래 후 영수증·만료 데이터 확정 파기 |
| TLS / Domain | ACM (`us-east-1`) + 선택형 커스텀 도메인 | 미설정 시 기본 `*.cloudfront.net`으로 즉시 HTTPS |
| Alerts | AWS Budgets ($5/$20/$50 알림 기준) + SNS + CloudWatch | 강제 차단 아님(크레딧 차감분 포함), API 5xx·API/Purge Lambda 오류·쓰로틀 알림 |

## 역할 분리 (Terraform vs Ansible)

- **Terraform (`infra/*.tf`)**: 선언적 AWS 리소스 프로비저닝(`versions.tf`, `data.tf`, `api.tf`, `web.tf`, `acm.tf`, `cron.tf`, `alerts.tf`, `outputs.tf`).
- **Ansible (`infra/ansible/`)**: 반복 가능한 배포 전 점검(`preflight.yml`), 빌드·Terraform·프론트 동기화·검증 오케스트레이션(`deploy.yml`), 배포 후 스모크 테스트(`verify.yml`), 행사 종료 후 정리(`destroy.yml`).

## 빠른 시작 (Ansible 권장)

필수 도구: Terraform(`>= 1.6`), Ansible, AWS CLI, Node.js(`>= 24`), Python 3 (`zip` 바이너리 없이도 `python3 -m zipfile`로 패키징됨), Docker(배포 전에 `backend`에서 `npm run db`를 켜 두거나 `-e skip_backend_tests=true`를 붙임).

```sh
cd infra
cp example.tfvars prod.tfvars
cp ansible/group_vars/prod.yml.example ansible/group_vars/prod.yml
cp backend.hcl.example backend.hcl   # 필수. 원격 상태 버킷과 잠금 표 이름을 넣습니다
# 두 파일에 개인 AWS 프로필(default 금지)·계정 번호·Google Client ID·운영자 표기를 입력
```

### 1) 배포 전 사전 점검 (AWS 읽기 전용)
```sh
cd infra/ansible
ansible-playbook playbooks/preflight.yml
```
- `default` 프로필 오배포 차단, `aws sts get-caller-identity` 계정 ID 교차 검증, Lambda 동시 실행 한도 확인, `terraform fmt` 검증을 수행합니다.

### 2) Plan 확인 후 실제 배포
```sh
cd infra/ansible
# 기본은 plan-only (AWS 변경 없음)
ansible-playbook playbooks/deploy.yml

# plan 확인 후 실제 반영 + 프론트 S3 동기화 + HTTPS/API 스모크 검증
ansible-playbook playbooks/deploy.yml -e tf_apply=true
```
- 시스템 기본 `node`가 24 미만이면 `-e node_bin_dir=/path/to/node24/bin` 또는 `group_vars/prod.yml`의 `node_bin_dir`을 지정합니다.
- 나온 `google_oauth_authorized_origins` 주소를 Google Cloud OAuth **승인된 자바스크립트 원본**에 등록해야 로그인이 동작합니다. 아이폰 로그인은 `https://<도메인>/api/auth/google/callback`을 **승인된 리디렉션 URI**에도 등록해야 합니다.

### 3) 커스텀 도메인 연결 (선택)
지금은 `hsutaxi.site`(가비아 등록, Cloudflare DNS)를 쓰고 있습니다. 새 도메인으로 바꿀 때 따릅니다.

- **초기 개발·QA**: `custom_domain`을 비워 두면 기본 `https://*.cloudfront.net`으로 바로 테스트할 수 있습니다.
- **외부 DNS(Cloudflare·가비아 100원 도메인 등)**:
  1. `prod.tfvars`에 `custom_domain = "motsun.example.kr"`만 넣고 `deploy.yml -e tf_apply=true` 1차 실행.
  2. 출력된 `acm_validation_records` CNAME을 DNS에 등록하고 ACM(`us-east-1`)이 `Issued` 상태가 될 때까지 대기.
  3. `custom_domain_acm_validated = true`로 바꾸고 `deploy.yml -e tf_apply=true` 2차 실행 + DNS에 도메인 → CloudFront 도메인 CNAME(또는 ALIAS) 연결.
  4. 저가 도메인은 1년차 이후 갱신가가 크게 오를 수 있으므로 구매 직후 자동 갱신 해제를 권장합니다.
- **Route 53 사용 시**: `custom_domain`과 `route53_zone_id`를 함께 지정하면 1회 `apply`로 ACM 검증과 A/AAAA Alias까지 자동 연결됩니다.

### 4) 배포 후 검증 / 행사 종료 후 전체 파기
```sh
cd infra/ansible
# 배포 후 HTTPS·CSP 헤더·/api/state 스모크 재검증
ansible-playbook playbooks/verify.yml

# 행사 종료 후 영수증·웹 S3 비우기 + DynamoDB 삭제보호 해제 + 전체 삭제
# 주의: 2년 보관해야 하는 운영자 기록(LOG#)도 함께 지워집니다. 먼저 다른 곳에 옮깁니다.
ansible-playbook playbooks/destroy.yml -e confirm_destroy=YES
```

## GitHub Actions CI/CD (AWS OIDC STS + CI 통과 후 자동 배포)

정적 AWS 키를 저장소에 두지 않고 **GitHub OIDC → AWS STS(`AssumeRoleWithWebIdentity`)** 임시 자격증명과 원격 S3 상태 파일(`infra/bootstrap/`)을 사용합니다.

- **`.github/workflows/ci.yml`**: PR·`main` 푸시마다 프론트 빌드, 백엔드 타입체크·DynamoDB Local 테스트·빌드, Terraform 포맷/검증, Ansible 문법 검증을 자동 실행합니다(AWS 변경 없음).
- **`.github/workflows/deploy.yml`**:
  - `main` 푸시의 CI가 **성공했을 때만** 자동으로 실제 AWS에 배포하고 스모크 검증까지 합니다. 별도 승인 단계는 없습니다(한시적 행사라 2026-12-24에 바꿈).
  - 수동 실행은 **Actions → Deploy (AWS OIDC STS) → Run workflow**에서 합니다. `mode=plan`은 읽기 전용 확인, `mode=apply`는 즉시 배포입니다.
  - 역할은 둘로 나눕니다. **Plan Role**(`hansung-motsun-github-plan`)은 학생 DB와 영수증을 읽지 못하고, **Deploy Role**(`hansung-motsun-github-deploy`)은 `*-github-*` 역할을 고치지 못합니다.

### 저장소 이름을 바꿀 때

배포 역할의 신뢰 정책은 저장소 이름이 들어간 OIDC `sub` 값만 받습니다. **이름을 먼저 바꾸면 배포가 멈춥니다.** 관리자가 아래 순서로 합니다.

1. `infra/bootstrap/main.tf`의 `github_repo`와 `github_oidc_sub_prefix`에 새 이름을 넣고, 이름을 바꾼 직후 `infra/bootstrap`을 apply할 수 있게 준비합니다(관리자 로컬).
2. GitHub에서 저장소 이름을 바꿉니다. `gh api repos/<owner>/<새 이름>/actions/oidc/customization/sub`로 실제 값을 확인합니다.
3. `infra/bootstrap`을 apply하고, Deploy를 `mode=plan`으로 돌려 권한을 확인합니다.

`infra/variables.tf`의 `name`(DynamoDB 표·S3 버킷 이름)과 `infra/bootstrap`의 `project_name`(상태 버킷·배포 역할 이름과 권한)은 둘 다 `hansung-motsun`이고 서로 같아야 합니다. 바꾸면 새 자원이 만들어지므로 행사 중에는 바꾸지 않습니다.

### 첫 배포 전 GitHub Variables에 채울 값 (`Settings > Secrets and variables > Actions > Variables`)

- `GOOGLE_CLIENT_ID`: Google Cloud OAuth 웹 클라이언트 ID
- `TF_STATE_BUCKET`, `TF_STATE_LOCK_TABLE`: `infra/bootstrap`이 만든 원격 상태 버킷과 잠금 표 이름
- `ADMIN_EMAILS`: 운영자 이메일 목록 (쉼표 구분). Secrets에 두는 것을 권장
- `ALERT_EMAIL`: 비용·오류 알림 수신 메일. Secrets에 두는 것을 권장
- Secrets에 꼭: `AWS_ACCOUNT_ID`, `AWS_OIDC_DEPLOY_ROLE_ARN`, `AWS_OIDC_PLAN_ROLE_ARN`
- (선택) `OPERATOR_NAME`, `OPERATOR_CONTACT`, `CUSTOM_DOMAIN`, `ROUTE53_ZONE_ID`, `CUSTOM_DOMAIN_ACM_VALIDATED`

### 알림 메일 켜기

1. `infra/bootstrap`을 다시 apply해 배포 역할에 SES 권한을 줍니다(관리자 로컬에서 한 번).
2. Actions Variables에 `MAIL_FROM`(예: `noreply@hsutaxi.site`)을 넣고 배포합니다. 비우면 메일은 꺼진 채입니다.
3. `terraform output mail_dkim_records`에 나온 CNAME 3개를 DNS에 넣습니다.
4. SES 콘솔(서울)에서 프로덕션 액세스를 신청합니다. 승인 전에는 확인된 주소로만 보낼 수 있습니다.

## 행사 전 체크리스트

- 새 AWS 계정은 Lambda 동시 실행 한도가 10일 수 있습니다(`preflight.yml`이 자동 조회). 낮으면 Service Quotas에서 증설을 신청하세요.
- 비용 알림(5·20·50달러) 및 SNS 오류 알림 메일의 구독 확인을 눌러 주세요.
- Google Cloud OAuth 동의 화면이 **테스트 모드(100명 제한)**가 아닌 **프로덕션 게시** 상태인지 확인하세요.
- 원격 상태 파일(`terraform.tfstate`)은 `infra/bootstrap/`이 생성한 비공개 암호화 S3 버킷과 DynamoDB 락 테이블에 저장됩니다. 로컬에서 함께 쓰려면 `backend.hcl.example`을 복사해 `backend.hcl`을 만들어 사용하세요(gitignore 대상).

# 한성멋선(가칭) 인프라 (Terraform + Ansible)

AWS 네이티브 서버리스 구성(서울 리전 `ap-northeast-2`, CloudFront ACM만 `us-east-1`). **문법·로컬 검증만 수행했고 실제 AWS 배포(`apply`)는 아직 하지 않았습니다.**

## 확정 인프라 구성

| 계층 | AWS 서비스 | 비고 |
| --- | --- | --- |
| Auth | Google OAuth (`hd` 검증) | `@hansung.ac.kr` Workspace, 별도 메일 발송 서버 없음 |
| Web | S3 (Private + OAC) + CloudFront | `PriceClass_200`, HTTP/2+3, CSP·HSTS 헤더 |
| API | API Gateway HTTP API + Lambda (`arm64`) | `ANY /api/{proxy+}`, 쓰로틀링(100 req/s, burst 200) |
| DB | DynamoDB On-Demand (`PAY_PER_REQUEST`) | GSI `list`, TTL, SSE, 삭제 보호 기본 활성화 |
| Proof | S3 (Private + HTTPS 강제 + CORS) | Presigned POST/GET, 수명주기 자동 만료 |
| Cron | EventBridge Rule → Purge Lambda | 매일 00:05 KST, `PURGE_AT` 도래 후 영수증·만료 데이터 확정 파기 |
| TLS / Domain | ACM (`us-east-1`) + 선택형 커스텀 도메인 | 미설정 시 기본 `*.cloudfront.net`으로 즉시 HTTPS |
| Alerts | AWS Budgets ($5/$20/$50) + SNS + CloudWatch | 크레딧 차감분 포함 추적, API 5xx·Lambda 오류/쓰로틀 알림 |

## 역할 분리 (Terraform vs Ansible)

- **Terraform (`infra/*.tf`)**: 선언적 AWS 리소스 프로비저닝(`versions.tf`, `data.tf`, `api.tf`, `web.tf`, `acm.tf`, `cron.tf`, `alerts.tf`, `outputs.tf`).
- **Ansible (`infra/ansible/`)**: 반복 가능한 배포 전 점검(`preflight.yml`), 빌드·Terraform·프론트 동기화·검증 오케스트레이션(`deploy.yml`), 배포 후 스모크 테스트(`verify.yml`), 행사 종료 후 정리(`destroy.yml`).

## 빠른 시작 (Ansible 권장)

필수 도구: Terraform(`>= 1.6`), Ansible, AWS CLI, Node.js(`>= 24`), Python 3 (`zip` 바이너리 없이도 `python3 -m zipfile`로 패키징됨).

```sh
cd infra
cp example.tfvars prod.tfvars
cp ansible/group_vars/prod.yml.example ansible/group_vars/prod.yml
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
- 나온 `google_oauth_authorized_origins` 주소를 Google Cloud OAuth **승인된 자바스크립트 원본**에 등록해야 로그인이 동작합니다.

### 3) 커스텀 도메인 연결 (선택)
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
ansible-playbook playbooks/destroy.yml -e confirm_destroy=YES
```

## 행사 전 체크리스트

- 새 AWS 계정은 Lambda 동시 실행 한도가 10일 수 있습니다(`preflight.yml`이 자동 조회). 낮으면 Service Quotas에서 증설을 신청하세요.
- 비용 알림(5·20·50달러) 및 SNS 오류 알림 메일의 구독 확인을 눌러 주세요.
- Google Cloud OAuth 동의 화면이 **테스트 모드(100명 제한)**가 아닌 **프로덕션 게시** 상태인지 확인하세요.
- 상태 파일(`terraform.tfstate`)에는 세션 비밀 값이 들어 있으므로 저장소에 올리지 말고, 공동 배포 시 비공개 S3 backend로 이전하세요.

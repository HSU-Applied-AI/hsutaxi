# 복사해서 prod.tfvars로 쓴다. prod.tfvars는 저장소에 올라가지 않는다.
aws_profile      = "개인-프로필-이름"
aws_account_id   = "000000000000"
region           = "ap-northeast-2"
name             = "hansung-motsun"
school_domain    = "hansung.ac.kr"
google_client_id = "xxxx.apps.googleusercontent.com"
admin_emails     = ["operator@example.com"]
alert_email      = "operator@example.com"

# ── 커스텀 도메인(선택) ──
# 1) 초기 개발·QA: 비워 두면 기본 *.cloudfront.net(HTTPS)로 바로 배포된다.
# 2) 외부 DNS(Cloudflare·가비아 100원 도메인 등):
#    custom_domain = "motsun.example.kr" 만 넣고 1차 apply -> output의 acm_validation_records를 DNS에 등록
#    -> 인증서 Issued 확인 후 custom_domain_acm_validated = true 로 2차 apply
# 3) Route 53 사용 시: custom_domain 과 route53_zone_id 를 함께 넣으면 1회 apply로 끝난다.
# custom_domain               = ""
# route53_zone_id             = ""
# custom_domain_acm_validated = false

# ── 파기·예산 기본값(필요 시 수정) ──
# purge_at          = "2027-01-08T00:00:00+09:00"
# receipt_days      = 11
# enable_purge_cron = true
# budget_limit_usd  = 50

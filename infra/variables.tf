variable "aws_profile" {
  type        = string
  default     = ""
  description = "로컬 배포용 AWS 프로필 이름. GitHub Actions OIDC STS 등 임시 자격증명 환경에서는 비워 둔다."
}

variable "aws_account_id" {
  type        = string
  description = "배포할 계정 번호. 프로필이 다른 계정이면 배포가 멈춘다."
  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "숫자 12자리여야 합니다."
  }
}

variable "region" {
  type    = string
  default = "ap-northeast-2"
}

variable "name" {
  type    = string
  default = "hansung-motsun"
}

variable "school_domain" {
  type        = string
  default     = "hansung.ac.kr"
  description = "재학생 Google Workspace 도메인(hd 클레임 검증 대상)"
}

variable "google_client_id" {
  type        = string
  description = "구글 로그인 웹 클라이언트 ID(공개되는 값)"
}

variable "admin_emails" {
  type        = list(string)
  description = "운영자 화면을 열 수 있는 구글 계정"
}

variable "alert_email" {
  type        = string
  description = "비용 알림과 오류 알림을 받을 메일"
}

variable "custom_domain" {
  type        = string
  default     = ""
  description = "연결할 커스텀 도메인(예: motsun.example.kr). 비우면 기본 *.cloudfront.net 주소만 사용한다."
}

variable "route53_zone_id" {
  type        = string
  default     = ""
  description = "Route 53 호스팅 영역 ID. 비우면 외부 DNS(Cloudflare·가비아 등)용 ACM 검증 CNAME을 output으로 출력한다."
}

variable "custom_domain_acm_validated" {
  type        = bool
  default     = false
  description = "외부 DNS 사용 시 ACM DNS 검증 완료 후 true로 바꿔 CloudFront에 커스텀 도메인을 연결한다."
}

variable "purge_at" {
  type        = string
  default     = "2027-01-08T00:00:00+09:00"
  description = "이 시각이 지나면 개인정보가 든 기록과 영수증 사진이 자동으로 지워진다."
}

variable "receipt_days" {
  type        = number
  default     = 11
  description = "영수증 사진을 올린 뒤 며칠 만에 S3 수명주기로 지울지"
}

variable "enable_purge_cron" {
  type        = bool
  default     = true
  description = "EventBridge -> Purge Lambda 자동 정리 크론 활성화 여부"
}

variable "purge_cron_expression" {
  type        = string
  default     = "cron(5 15 * * ? *)"
  description = "EventBridge 실행 주기(UTC). 기본값은 매일 00:05 KST."
}

variable "deletion_protection" {
  type        = bool
  default     = true
  description = "DynamoDB 삭제 보호. 행사 종료 후 완전히 삭제할 때만 false로 내린다."
}

variable "budget_limit_usd" {
  type        = number
  default     = 50
  description = "월 비용 예산 상한(USD). 크레딧 차감분도 포함해 집계한다."
}

variable "budget_thresholds_usd" {
  type        = list(number)
  default     = [5, 20, 50]
  description = "비용 경고 메일을 보낼 누적 금액 단계(USD)"
}

variable "lambda_runtime" {
  type        = string
  default     = "nodejs24.x"
  description = "Lambda Node.js 런타임"
}

variable "lambda_zip" {
  type    = string
  default = "build/api.zip"
}

variable "mail_from" {
  type        = string
  default     = ""
  description = "알림 메일을 보내는 주소(예: noreply@hsutaxi.site). 비우면 메일을 보내지 않는다."
  validation {
    condition     = var.mail_from == "" || can(regex("^[^@ ]+@[^@ ]+$", var.mail_from))
    error_message = "메일 주소여야 합니다."
  }
}

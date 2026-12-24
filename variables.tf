variable "aws_profile" {
  type        = string
  description = "배포에 쓸 AWS 프로필 이름. 기본값을 두지 않아 매번 직접 정하게 한다."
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
variable "purge_at" {
  type        = string
  default     = "2027-01-08T00:00:00+09:00"
  description = "이 시각이 지나면 개인정보가 든 기록이 자동으로 지워진다"
}
variable "receipt_days" {
  type        = number
  default     = 11
  description = "영수증 사진을 올린 뒤 며칠 만에 지울지"
}
variable "lambda_zip" {
  type    = string
  default = "build/api.zip"
}

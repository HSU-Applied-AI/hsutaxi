output "url" {
  description = "최종 서비스 접속 주소(커스텀 도메인 연결 시 커스텀 주소, 아니면 CloudFront 기본 주소)"
  value       = local.attach_custom_cert ? "https://${var.custom_domain}" : "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "cloudfront_url" {
  description = "기본 CloudFront 배포 주소"
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "web_bucket" {
  description = "정적 프론트엔드 S3 버킷 이름"
  value       = aws_s3_bucket.web.id
}

output "receipts_bucket" {
  description = "비공개 영수증 S3 버킷 이름"
  value       = aws_s3_bucket.receipts.id
}

output "table_name" {
  description = "DynamoDB 테이블 이름"
  value       = aws_dynamodb_table.main.name
}

output "distribution_id" {
  description = "CloudFront 배포 ID"
  value       = aws_cloudfront_distribution.web.id
}

output "api_endpoint" {
  description = "API Gateway HTTP API 기본 엔드포인트"
  value       = aws_apigatewayv2_api.api.api_endpoint
}

output "api_function_name" {
  description = "API Lambda 함수 이름"
  value       = aws_lambda_function.api.function_name
}

output "admin_api_token" {
  description = "문의 REST API 전용 운영자 Bearer 토큰(/api/admin/inquiries* 전용)"
  value       = random_password.admin_api_token.result
  sensitive   = true
}

output "purge_function_name" {
  description = "EventBridge 개인정보 정리 Lambda 함수 이름"
  value       = var.enable_purge_cron ? aws_lambda_function.purge[0].function_name : ""
}

output "google_oauth_authorized_origins" {
  description = "Google Cloud OAuth '승인된 자바스크립트 원본'에 등록할 주소 목록"
  value = compact([
    "https://${aws_cloudfront_distribution.web.domain_name}",
    var.custom_domain != "" ? "https://${var.custom_domain}" : "",
  ])
}

output "acm_validation_records" {
  description = "외부 DNS(Cloudflare·가비아 등) 사용 시 ACM(us-east-1) 검증을 위해 등록할 CNAME 목록"
  value = local.has_custom_domain ? [
    for dvo in aws_acm_certificate.web[0].domain_validation_options : {
      domain = dvo.domain_name
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      value  = dvo.resource_record_value
    }
  ] : []
}

locals {
  has_custom_domain  = var.custom_domain != ""
  has_route53        = local.has_custom_domain && var.route53_zone_id != ""
  attach_custom_cert = local.has_custom_domain && (local.has_route53 || var.custom_domain_acm_validated)
  active_acm_arn     = local.has_route53 ? aws_acm_certificate_validation.web[0].certificate_arn : (local.attach_custom_cert ? aws_acm_certificate.web[0].arn : null)
}

# CloudFront용 TLS 인증서(ACM, us-east-1 필수)
resource "aws_acm_certificate" "web" {
  count             = local.has_custom_domain ? 1 : 0
  provider          = aws.us_east_1
  domain_name       = var.custom_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# Route 53을 함께 쓰는 경우 DNS 검증 레코드와 Alias 레코드까지 자동 관리한다.
resource "aws_route53_record" "acm_validation" {
  for_each = local.has_route53 ? {
    for dvo in aws_acm_certificate.web[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
    }
  } : {}

  allow_overwrite = true
  name            = each.value.name
  records         = [each.value.record]
  ttl             = 60
  type            = each.value.type
  zone_id         = var.route53_zone_id
}

resource "aws_acm_certificate_validation" "web" {
  count                   = local.has_route53 ? 1 : 0
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.web[0].arn
  validation_record_fqdns = [for r in aws_route53_record.acm_validation : r.fqdn]
}

resource "aws_route53_record" "web_a" {
  count   = local.has_route53 ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.custom_domain
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.web.domain_name
    zone_id                = aws_cloudfront_distribution.web.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "web_aaaa" {
  count   = local.has_route53 ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.custom_domain
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.web.domain_name
    zone_id                = aws_cloudfront_distribution.web.hosted_zone_id
    evaluate_target_health = false
  }
}

# 알림 메일. mail_from을 비워 두면 아무것도 만들지 않고 메일도 보내지 않는다.
# 켜는 순서는 infra/README.md의 "알림 메일 켜기"에 있다.
resource "aws_sesv2_email_identity" "mail" {
  count          = var.mail_from != "" ? 1 : 0
  email_identity = split("@", var.mail_from)[1]
}

output "mail_dkim_records" {
  description = "DNS에 넣을 DKIM CNAME(이름 = 값)"
  value = length(aws_sesv2_email_identity.mail) == 0 ? {} : {
    for t in aws_sesv2_email_identity.mail[0].dkim_signing_attributes[0].tokens :
    "${t}._domainkey.${aws_sesv2_email_identity.mail[0].email_identity}" => "${t}.dkim.amazonses.com"
  }
}

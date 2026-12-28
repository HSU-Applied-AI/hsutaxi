resource "random_password" "session" {
  length  = 48
  special = false
}

# 받을 계좌 암호화 키. 바꾸면 이미 저장된 계좌를 읽을 수 없으므로 행사 중에는 바꾸지 않는다.
resource "random_password" "pay_enc" {
  length  = 48
  special = false
}

# 문의 REST API 전용 운영자 토큰(에이전트·자동화용). /api/admin/inquiries* 경로만 허용한다.
resource "random_password" "admin_api_token" {
  length  = 48
  special = false
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# 이 서비스의 표, 영수증 폴더, 자기 로그에만 손댈 수 있다.
data "aws_iam_policy_document" "api" {
  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:ConditionCheckItem", "dynamodb:Query"]
    resources = [aws_dynamodb_table.main.arn, "${aws_dynamodb_table.main.arn}/index/listed"]
  }
  # 운영 화면 단계별 비개인정보 건수·금액 집계(status·estimate·amount만 투영)와 목록에 없는 송금 표시 건·영수증이 늦은 건 찾기(pk와 연결 시각만 투영), 방을 나간 뒤 신고된 회원 찾기(pk만 투영)에만 쓴다.
  statement {
    actions   = ["dynamodb:Scan"]
    resources = [aws_dynamodb_table.main.arn]
  }
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.receipts.arn}/receipts/*"]
  }
  # 이 권한이 없으면 S3가 "없는 사진"을 404가 아니라 403으로 알려 준다.
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.receipts.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }
  dynamic "statement" {
    for_each = aws_sesv2_email_identity.mail
    content {
      actions   = ["ses:SendEmail"]
      resources = [statement.value.arn]
      condition {
        test     = "StringEquals"
        variable = "ses:FromAddress"
        values   = [var.mail_from]
      }
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${var.name}-api"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "api" {
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${var.name}-api"
  retention_in_days = 14
}

resource "aws_lambda_function" "api" {
  function_name    = "${var.name}-api"
  role             = aws_iam_role.api.arn
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = var.lambda_zip
  source_code_hash = filebase64sha256(var.lambda_zip)
  memory_size      = 512
  timeout          = 10
  environment {
    variables = {
      SCHOOL_DOMAIN    = var.school_domain
      TABLE_NAME       = aws_dynamodb_table.main.name
      RECEIPT_BUCKET   = aws_s3_bucket.receipts.id
      GOOGLE_CLIENT_ID = var.google_client_id
      ADMIN_EMAILS     = join(",", var.admin_emails)
      ADMIN_API_TOKEN  = random_password.admin_api_token.result
      SESSION_SECRET   = random_password.session.result
      PAY_ENC_KEY      = random_password.pay_enc.result
      MAIL_FROM        = var.mail_from
      SITE_URL         = var.mail_from != "" ? "https://${var.custom_domain}" : ""
      PURGE_AT         = var.purge_at
    }
  }
  depends_on = [aws_cloudwatch_log_group.api, aws_iam_role_policy.api]
}

resource "aws_apigatewayv2_api" "api" {
  name          = var.name
  protocol_type = "HTTP"
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "api" {
  api_id    = aws_apigatewayv2_api.api.id
  route_key = "ANY /api/{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.api.id}"
}

resource "aws_cloudwatch_log_group" "apigw" {
  name              = "/aws/apigateway/${var.name}"
  retention_in_days = 7
}

resource "aws_apigatewayv2_stage" "live" {
  api_id      = aws_apigatewayv2_api.api.id
  name        = "$default"
  auto_deploy = true
  # 개인정보(IP·헤더·쿼리·본문) 없이 경로·상태코드·지연만 남겨 4xx/5xx 원인을 추적한다.
  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.apigw.arn
    format = jsonencode({
      requestId         = "$context.requestId"
      time              = "$context.requestTime"
      method            = "$context.httpMethod"
      path              = "$context.path"
      status            = "$context.status"
      integrationStatus = "$context.integrationStatus"
      latencyMs         = "$context.responseLatency"
      error             = "$context.error.message"
    })
  }
  # 누가 마구 불러도 비용이 끝없이 늘지 않게 한다.
  default_route_settings {
    throttling_rate_limit  = 100
    throttling_burst_limit = 200
  }
}

resource "aws_lambda_permission" "api" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api.execution_arn}/*"
}

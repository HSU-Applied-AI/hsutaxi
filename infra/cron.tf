# EventBridge -> Purge Lambda (개인정보·영수증 기한 만료 확정 파기)
data "archive_file" "purge" {
  count       = var.enable_purge_cron ? 1 : 0
  type        = "zip"
  source_file = "${path.module}/lambda/purge/index.mjs"
  output_path = "${path.module}/build/purge.zip"
}

data "aws_iam_policy_document" "purge" {
  count = var.enable_purge_cron ? 1 : 0
  statement {
    actions   = ["dynamodb:Scan", "dynamodb:DeleteItem", "dynamodb:UpdateItem"]
    resources = [aws_dynamodb_table.main.arn]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.receipts.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["receipts/*"]
    }
  }
  statement {
    actions   = ["s3:DeleteObject"]
    resources = ["${aws_s3_bucket.receipts.arn}/receipts/*"]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.purge[0].arn}:*"]
  }
}

resource "aws_cloudwatch_log_group" "purge" {
  count             = var.enable_purge_cron ? 1 : 0
  name              = "/aws/lambda/${var.name}-purge"
  retention_in_days = 14
}

resource "aws_iam_role" "purge" {
  count              = var.enable_purge_cron ? 1 : 0
  name               = "${var.name}-purge"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "purge" {
  count  = var.enable_purge_cron ? 1 : 0
  role   = aws_iam_role.purge[0].id
  policy = data.aws_iam_policy_document.purge[0].json
}

resource "aws_lambda_function" "purge" {
  count            = var.enable_purge_cron ? 1 : 0
  function_name    = "${var.name}-purge"
  role             = aws_iam_role.purge[0].arn
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.purge[0].output_path
  source_code_hash = data.archive_file.purge[0].output_base64sha256
  memory_size      = 256
  timeout          = 60
  environment {
    variables = {
      TABLE_NAME     = aws_dynamodb_table.main.name
      RECEIPT_BUCKET = aws_s3_bucket.receipts.id
      PURGE_AT       = var.purge_at
    }
  }
  depends_on = [aws_cloudwatch_log_group.purge, aws_iam_role_policy.purge]
}

resource "aws_cloudwatch_event_rule" "purge" {
  count               = var.enable_purge_cron ? 1 : 0
  name                = "${var.name}-purge-daily"
  description         = "사진 삭제 재시도 및 PURGE_AT 이후 만료 개인정보 정리"
  schedule_expression = var.purge_cron_expression
}

resource "aws_cloudwatch_event_target" "purge" {
  count     = var.enable_purge_cron ? 1 : 0
  rule      = aws_cloudwatch_event_rule.purge[0].name
  target_id = "purge-lambda"
  arn       = aws_lambda_function.purge[0].arn
}

resource "aws_lambda_permission" "purge" {
  count         = var.enable_purge_cron ? 1 : 0
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.purge[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.purge[0].arn
}

# 송금 표시 후 12시간 알림 메일·24시간 무응답 자동 입금 확인(listed 색인 SENT만 조회)
resource "aws_cloudwatch_event_rule" "sweep_sent" {
  name                = "${var.name}-sweep-sent"
  description         = "송금 표시 12시간 알림 메일 및 24시간 무응답 자동 입금 확인"
  schedule_expression = "rate(15 minutes)"
}

resource "aws_cloudwatch_event_target" "sweep_sent" {
  rule      = aws_cloudwatch_event_rule.sweep_sent.name
  target_id = "api-lambda-sweep-sent"
  arn       = aws_lambda_function.api.arn
}

resource "aws_lambda_permission" "sweep_sent" {
  statement_id  = "AllowSweepSentFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.sweep_sent.arn
}

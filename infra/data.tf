data "aws_caller_identity" "me" {}

# ── 기록 ── backend 저장소의 dev/table.ts와 같은 모양이어야 한다.
resource "aws_dynamodb_table" "main" {
  name         = var.name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "listKey"
    type = "S"
  }
  attribute {
    name = "listAt"
    type = "S"
  }
  global_secondary_index {
    name            = "list"
    hash_key        = "listKey"
    range_key       = "listAt"
    projection_type = "ALL"
  }
  # list를 대신할 색인. 화면 목록에 필요한 칸만 복사한다. 칸은 backend/src/db.ts의 LISTED와 같아야 한다.
  global_secondary_index {
    name            = "listed"
    hash_key        = "listKey"
    range_key       = "listAt"
    projection_type = "INCLUDE"
    non_key_attributes = [
      "id", "way", "place", "area", "estimate", "amount", "photo",
      "refused", "max", "target", "targetId", "reason", "against", "againstId",
      "meet", "who", "hostId", "members", "people", "fare",
    ]
  }
  ttl {
    attribute_name = "ttl"
    enabled        = true
  }
  # 되돌리기 백업은 일부러 끈다. 지운 계좌·이름이 백업에 남지 않게 하기 위해서다.
  point_in_time_recovery { enabled = false }
  server_side_encryption { enabled = true }
  deletion_protection_enabled = var.deletion_protection
}

# ── 영수증 사진 (비공개) ──
resource "aws_s3_bucket" "receipts" {
  bucket = "${var.name}-receipts-${data.aws_caller_identity.me.account_id}"
}

resource "aws_s3_bucket_public_access_block" "receipts" {
  bucket                  = aws_s3_bucket.receipts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  rule {
    id     = "purge"
    status = "Enabled"
    filter {}
    expiration { days = var.receipt_days }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

resource "aws_s3_bucket_cors_configuration" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = compact([
      "https://${aws_cloudfront_distribution.web.domain_name}",
      var.custom_domain != "" ? "https://${var.custom_domain}" : "",
    ])
    allowed_headers = ["*"]
    max_age_seconds = 3000
  }
}

data "aws_iam_policy_document" "receipts_https" {
  statement {
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.receipts.arn, "${aws_s3_bucket.receipts.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "receipts" {
  bucket = aws_s3_bucket.receipts.id
  policy = data.aws_iam_policy_document.receipts_https.json
}

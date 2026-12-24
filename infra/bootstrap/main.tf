terraform {
  required_version = ">= 1.6"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "aws" {
  region              = var.region
  profile             = var.aws_profile != "" ? var.aws_profile : null
  allowed_account_ids = [var.aws_account_id]
  default_tags {
    tags = {
      project    = var.project_name
      component  = "cicd-bootstrap"
      managed_by = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}

variable "aws_profile" {
  type        = string
  default     = ""
  description = "로컬 부트스트랩용 AWS CLI 프로필. 비워 두면 기본 자격증명 체인(STS 등)을 사용한다."
}

variable "aws_account_id" {
  type        = string
  description = "배포 대상 AWS 계정 12자리 번호."
}

variable "region" {
  type    = string
  default = "ap-northeast-2"
}

variable "project_name" {
  type    = string
  default = "hansung-motsun"
}

variable "github_repo" {
  type        = string
  default     = "HSU-Applied-AI/hansung-motsun"
  description = "OIDC 대상 GitHub 저장소 (owner/repo)."
}

variable "github_oidc_sub_prefix" {
  type        = string
  default     = "repo:HSU-Applied-AI@298684780/hansung-motsun@1509553373"
  description = "GitHub API actions/oidc/customization/sub 의 sub_claim_prefix (immutable subject 포함)."
}

variable "plan_environment" {
  type    = string
  default = "production-plan"
}

variable "deploy_environment" {
  type    = string
  default = "production"
}

variable "create_oidc_provider" {
  type        = bool
  default     = true
  description = "계정에 GitHub OIDC Provider가 이미 있으면 false로 두고 기존 ARN을 조회한다."
}

resource "random_id" "state_suffix" {
  byte_length = 4
}

# 1) GitHub Actions OIDC Identity Provider (비용 $0)
resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]
}

data "aws_iam_openid_connect_provider" "existing" {
  count = var.create_oidc_provider ? 0 : 1
  url   = "https://token.actions.githubusercontent.com"
}

locals {
  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.existing[0].arn
  account_id        = data.aws_caller_identity.current.account_id
}

# 2) Terraform 원격 상태 S3 버킷 + DynamoDB 락 테이블
resource "aws_s3_bucket" "tfstate" {
  bucket = "${var.project_name}-tfstate-${random_id.state_suffix.hex}"
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_policy" "tfstate_tls" {
  bucket = aws_s3_bucket.tfstate.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource = [
        aws_s3_bucket.tfstate.arn,
        "${aws_s3_bucket.tfstate.arn}/*",
      ]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

resource "aws_dynamodb_table" "tflock" {
  name         = "${var.project_name}-tfstate-lock"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "LockID"

  attribute {
    name = "LockID"
    type = "S"
  }

  server_side_encryption { enabled = true }
}

# 3) 읽기 전용 Plan Role (main 푸시 및 production-plan 환경에서만 STS 수임 허용)
resource "aws_iam_role" "github_plan" {
  name                 = "${var.project_name}-github-plan"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "GitHubActionsPlanOIDC"
      Effect    = "Allow"
      Principal = { Federated = local.oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        }
        StringLike = {
          "token.actions.githubusercontent.com:sub" = [
            "${var.github_oidc_sub_prefix}:ref:refs/heads/main",
            "${var.github_oidc_sub_prefix}:environment:${var.plan_environment}",
          ]
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "github_plan_readonly" {
  name = "${var.project_name}-plan-readonly"
  role = aws_iam_role.github_plan.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ProjectS3PlanRead"
        Effect = "Allow"
        Action = [
          "s3:ListBucket",
          "s3:GetBucket*",
          "s3:GetAccelerateConfiguration",
          "s3:GetEncryptionConfiguration",
          "s3:GetLifecycleConfiguration",
          "s3:GetReplicationConfiguration",
          "s3:GetIntelligentTieringConfiguration",
        ]
        Resource = [
          "arn:aws:s3:::${var.project_name}-*",
        ]
      },
      {
        Sid    = "ProjectDynamoDBPlanRead"
        Effect = "Allow"
        Action = [
          "dynamodb:DescribeTable",
          "dynamodb:DescribeTimeToLive",
          "dynamodb:DescribeContinuousBackups",
          "dynamodb:ListTagsOfResource",
        ]
        Resource = [
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}",
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}/*",
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}-*",
        ]
      },
      {
        # Terraform aws_lambda_function refresh requires GetFunction/GetFunctionConfiguration.
        # Move runtime secrets out of Lambda env vars in a coordinated backend+infra change
        # to eliminate secret exposure to this role.
        Sid    = "ProjectLambdaPlanRead"
        Effect = "Allow"
        Action = [
          "lambda:GetFunction",
          "lambda:GetFunctionConfiguration",
          "lambda:GetFunctionCodeSigningConfig",
          "lambda:GetPolicy",
          "lambda:ListVersionsByFunction",
          "lambda:ListTags",
        ]
        Resource = [
          "arn:aws:lambda:${var.region}:${local.account_id}:function:${var.project_name}-*",
        ]
      },
      {
        Sid    = "ProjectIAMPlanRead"
        Effect = "Allow"
        Action = [
          "iam:GetRole",
          "iam:GetRolePolicy",
          "iam:ListRolePolicies",
          "iam:ListAttachedRolePolicies",
          "iam:ListInstanceProfilesForRole",
          "iam:ListRoleTags",
        ]
        Resource = [
          "arn:aws:iam::${local.account_id}:role/${var.project_name}-*",
        ]
      },
      {
        Sid    = "ServerlessPlanRead"
        Effect = "Allow"
        Action = [
          "apigateway:GET",
          "cloudfront:Get*",
          "cloudfront:List*",
          "events:Describe*",
          "events:List*",
          "logs:Describe*",
          "logs:ListTagsForResource",
          "logs:ListTagsLogGroup",
          "sns:Get*",
          "sns:List*",
          "cloudwatch:Describe*",
          "cloudwatch:ListTagsForResource",
          "budgets:ViewBudget",
          "budgets:Describe*",
          "budgets:ListTagsForResource",
          "acm:DescribeCertificate",
          "acm:ListTagsForCertificate",
          "route53:Get*",
          "route53:List*",
          "ses:Get*",
          "ses:List*",
          "servicequotas:GetServiceQuota",
          "lambda:GetAccountSettings",
          "sts:GetCallerIdentity",
        ]
        Resource = "*"
      },
      {
        Sid    = "DenyAppDataReads"
        Effect = "Deny"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:BatchGetItem",
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:PartiQLSelect",
        ]
        Resource = [
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}",
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}/*",
        ]
      },
      {
        Sid    = "DenyReceiptAndWebObjectReads"
        Effect = "Deny"
        Action = [
          "s3:GetObject",
          "s3:GetObjectVersion",
          "s3:GetObjectAttributes",
          "s3:GetObjectTagging",
        ]
        Resource = [
          "arn:aws:s3:::${var.project_name}-receipts-*/*",
          "arn:aws:s3:::${var.project_name}-web-*/*",
        ]
      },
    ]
  })
}

resource "aws_iam_role_policy" "github_plan_tfstate_lock" {
  name = "tfstate-read-and-lock"
  role = aws_iam_role.github_plan.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "StateBucketRead"
        Effect   = "Allow"
        Action   = ["s3:ListBucket", "s3:GetObject"]
        Resource = [aws_s3_bucket.tfstate.arn, "${aws_s3_bucket.tfstate.arn}/*"]
      },
      {
        Sid      = "StateLockReadWrite"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem", "dynamodb:DescribeTable"]
        Resource = [aws_dynamodb_table.tflock.arn]
      },
    ]
  })
}

# 4) 프로덕션 배포 Role (오직 environment:production 에서만 STS 수임 허용)
resource "aws_iam_role" "github_deploy" {
  name                 = "${var.project_name}-github-deploy"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "GitHubActionsProductionDeployOIDC"
      Effect    = "Allow"
      Principal = { Federated = local.oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "${var.github_oidc_sub_prefix}:environment:${var.deploy_environment}"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "github_deploy_policy" {
  name = "${var.project_name}-deploy-least-privilege"
  role = aws_iam_role.github_deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "TfStateAccess"
        Effect   = "Allow"
        Action   = ["s3:ListBucket", "s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = [aws_s3_bucket.tfstate.arn, "${aws_s3_bucket.tfstate.arn}/*"]
      },
      {
        Sid      = "TfStateLockAccess"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem", "dynamodb:DescribeTable"]
        Resource = [aws_dynamodb_table.tflock.arn]
      },
      {
        Sid    = "ProjectS3Access"
        Effect = "Allow"
        Action = ["s3:*"]
        Resource = [
          "arn:aws:s3:::${var.project_name}-*",
          "arn:aws:s3:::${var.project_name}-*/*",
        ]
      },
      {
        Sid    = "ProjectDynamoDBAccess"
        Effect = "Allow"
        Action = ["dynamodb:*"]
        Resource = [
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}",
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}/*",
          "arn:aws:dynamodb:${var.region}:${local.account_id}:table/${var.project_name}-*",
        ]
      },
      {
        Sid    = "ProjectLambdaAccess"
        Effect = "Allow"
        Action = ["lambda:*"]
        Resource = [
          "arn:aws:lambda:${var.region}:${local.account_id}:function:${var.project_name}-*",
        ]
      },
      {
        Sid    = "ProjectIAMScoped"
        Effect = "Allow"
        Action = [
          "iam:CreateRole",
          "iam:DeleteRole",
          "iam:GetRole",
          "iam:ListRolePolicies",
          "iam:ListAttachedRolePolicies",
          "iam:ListInstanceProfilesForRole",
          "iam:UpdateRole",
          "iam:UpdateAssumeRolePolicy",
          "iam:TagRole",
          "iam:UntagRole",
          "iam:PutRolePolicy",
          "iam:GetRolePolicy",
          "iam:DeleteRolePolicy",
          "iam:PassRole",
        ]
        Resource = [
          "arn:aws:iam::${local.account_id}:role/${var.project_name}-*",
        ]
      },
      {
        Sid    = "DenyModifyCICDRoles"
        Effect = "Deny"
        Action = [
          "iam:CreateRole",
          "iam:DeleteRole",
          "iam:UpdateRole",
          "iam:UpdateRoleDescription",
          "iam:UpdateAssumeRolePolicy",
          "iam:TagRole",
          "iam:UntagRole",
          "iam:PutRolePolicy",
          "iam:DeleteRolePolicy",
          "iam:AttachRolePolicy",
          "iam:DetachRolePolicy",
          "iam:PutRolePermissionsBoundary",
          "iam:DeleteRolePermissionsBoundary",
          "iam:PassRole",
        ]
        Resource = [
          "arn:aws:iam::${local.account_id}:role/${var.project_name}-github-*",
        ]
      },
      {
        Sid    = "ServerlessStackServices"
        Effect = "Allow"
        Action = [
          "apigateway:*",
          "cloudfront:*",
          "events:*",
          "logs:*",
          "sns:*",
          "cloudwatch:*",
          "budgets:*",
          "acm:*",
          "route53:*",
          "ses:*",
          "servicequotas:GetServiceQuota",
          "lambda:GetAccountSettings",
          "sts:GetCallerIdentity",
          "s3:ListAllMyBuckets",
        ]
        Resource = "*"
      },
    ]
  })
}

output "oidc_provider_arn" {
  value = local.oidc_provider_arn
}

output "tfstate_bucket" {
  value = aws_s3_bucket.tfstate.bucket
}

output "tflock_table" {
  value = aws_dynamodb_table.tflock.name
}

output "plan_role_arn" {
  value = aws_iam_role.github_plan.arn
}

output "deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    archive = { source = "hashicorp/archive", version = "~> 2.5" }
  }
  # 원격 상태 파일은 S3 + DynamoDB 락을 사용한다. (CI는 -backend-config로 주입, 로컬은 backend.hcl 사용)
  backend "s3" {}
}

provider "aws" {
  region  = var.region
  profile = var.aws_profile != "" ? var.aws_profile : null
  # 다른 프로젝트 계정에 실수로 올리는 것을 막는다. 계정 번호가 다르면 여기서 멈춘다.
  allowed_account_ids = [var.aws_account_id]
  default_tags { tags = { project = var.name, managed_by = "terraform" } }
}

# CloudFront용 ACM 인증서는 반드시 us-east-1(버지니아 북부)에 있어야 한다.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  profile             = var.aws_profile != "" ? var.aws_profile : null
  allowed_account_ids = [var.aws_account_id]
  default_tags { tags = { project = var.name, managed_by = "terraform" } }
}

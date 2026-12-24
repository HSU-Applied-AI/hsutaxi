terraform {
  required_version = ">= 1.10"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # 여럿이 배포하면 상태 파일을 S3로 옮긴다. README의 "상태 파일" 참고.
}

provider "aws" {
  region  = var.region
  profile = var.aws_profile
  # 다른 프로젝트 계정에 실수로 올리는 것을 막는다. 계정 번호가 다르면 여기서 멈춘다.
  allowed_account_ids = [var.aws_account_id]
  default_tags { tags = { project = var.name } }
}

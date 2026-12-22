# Terraform 을 돌리는 GitHub Actions(.github/workflows/terraform.yml)의 승인 규칙과 신원(#300,
# 설계 docs/superpowers/specs/2026-12-22-terraform-actions-design.md §5.3).
# 운영자가 Cloud Shell 에서만 적용한다(../README.md 'Actions 로 적용하기'). Actions 가 자기 승인 규칙과 권한을 고치지 못하게 이 폴더는 맡기지 않는다.
terraform {
  required_version = ">= 1.11"

  required_providers {
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11"
    }
    vercel = {
      source  = "vercel/vercel"
      version = "~> 5.33"
    }
  }

  # 다른 루트와 같은 상태 버킷, prefix 만 다르다(backend.hcl, 커밋하지 않음).
  backend "gcs" {}
}

# 토큰은 GITHUB_TOKEN 환경 변수로만 준다: 이 저장소만, 1일 만료 fine-grained 토큰(Administration·Environments·Secrets 쓰기).
provider "github" {
  owner = "pdw96"
}

# 지도 프로젝트의 권한도 이 provider 로 준다(API 할당량은 DB 프로젝트 것을 쓴다).
provider "google" {
  project               = var.project_id
  user_project_override = true
  billing_project       = var.project_id
}

# 토큰은 1일짜리 VERCEL_API_TOKEN 환경 변수로만 준다. OIDC 정책은 사용자 토큰으로만 만들 수 있다.
provider "vercel" {
  team = var.vercel_team_id
}

# 시험 서버 자원(#292, 설계 docs/superpowers/specs/2026-12-18-staging-server-design.md §6.2).
# GCP(DB 프로젝트·지도 프로젝트)와 Vercel 시험 환경. 적용은 dev 머지 뒤 Actions 가 승인을 받고 한다(#300, ../README.md 'Actions 로 적용하기').
# DB 프로젝트 자원·시험 환경 자체·시험 주소는 운영자가 Cloud Shell 에서 한다.
# 프로덕션 자원(인스턴스·WIF 풀·Vercel 프로젝트)은 이름·id 로 가리키기만 하고 바꾸지 않는다.
terraform {
  # 쓰기 전용 인자(value_wo)는 1.11 부터, ephemeral 자원은 1.10 부터.
  required_version = ">= 1.11"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11"
    }
    vercel = {
      source  = "vercel/vercel"
      version = "~> 5.33"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }

  # 프로덕션 루트와 같은 상태 버킷, prefix 만 다르다(backend.hcl, 커밋하지 않음).
  backend "gcs" {}
}

# DB 프로젝트(프로덕션 Cloud SQL 이 있는 곳).
provider "google" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

# 지도 프로젝트(Google 지도 키가 있는 곳). 회원 DB 와 다른 프로젝트다(2026-12-03 분리).
provider "google" {
  alias                 = "maps"
  project               = var.maps_project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.maps_project_id
}

# 토큰은 환경 변수로만 준다(저장소·tfvars 에 적지 않는다). Actions 는 실행 때 받는 짧은 증명서 VERCEL_TERRAFORM_OIDC_TOKEN,
# 비상 때 Cloud Shell 은 1일짜리 VERCEL_API_TOKEN(있으면 이것이 먼저다).
provider "vercel" {
  team = var.vercel_team_id
}

# 프로덕션 Vercel 설정과 프로덕션 지도 브라우저 키(#299, 설계 docs/superpowers/specs/2026-12-22-production-terraform-import-design.md).
# 콘솔에서 만든 것을 가져와(import) 관리한다. 적용은 출시 뒤 Actions 가 승인을 받고 한다(#300, ../README.md 'Actions 로 적용하기').
# 오류 알림 모니터만 운영자가 Cloud Shell 에서 한다. 지우기·재생성이 있는 plan 은 적용하지 않는다. 비밀 값은 ../secrets.tf 의 보관함에서 읽는다(secrets.tf).
terraform {
  # 쓰기 전용 인자(value_wo)는 1.11 부터(secrets.tf). infra/staging 과 맞춘다.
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
  }

  # 다른 루트와 같은 상태 버킷, prefix 만 다르다(backend.hcl, 커밋하지 않음).
  backend "gcs" {}
}

# DB 프로젝트. 연결 정보 값을 읽기만 한다.
provider "google" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

# 지도 프로젝트(Google 지도 키가 있는 곳).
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

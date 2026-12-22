# GCP 자원(#146). 적용은 운영자가 Cloud Shell 에서 한다(README.md). 세션·PR 검사와 Terraform Actions(#300)는 이 폴더를 적용할 자격이 없다.
terraform {
  required_version = ">= 1.9"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11"
    }
  }

  # 상태 파일은 운영자 프로젝트의 GCS 버킷에 둔다. 버킷 이름은 저장소에 적지 않는다(backend.hcl, 커밋하지 않음).
  backend "gcs" {}
}

provider "google" {
  project = var.project_id
  region  = var.region
  # Cloud Shell 의 사용자 자격으로 Billing Budgets 등 할당량 프로젝트가 필요한 API 를 부를 때 이 프로젝트를 쓴다.
  user_project_override = true
  billing_project       = var.project_id
}

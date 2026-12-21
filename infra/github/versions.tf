# GitHub 저장소 설정·브랜치·규칙·라벨(#292, 설계 docs/superpowers/specs/2026-12-18-staging-server-design.md §6.3).
# 적용은 운영자가 Cloud Shell 에서 한다(../README.md '시험 서버·GitHub 흐름'). 세션·CI 는 fmt·validate 만.
terraform {
  required_version = ">= 1.11"

  required_providers {
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
  }

  # 프로덕션 루트와 같은 상태 버킷, prefix 만 다르다(backend.hcl, 커밋하지 않음).
  backend "gcs" {}
}

# 토큰은 GITHUB_TOKEN 환경 변수로만 준다: 이 저장소만, 짧은 만료 fine-grained 토큰(Administration·Contents·Issues 쓰기).
provider "github" {
  owner = "pdw96"
}

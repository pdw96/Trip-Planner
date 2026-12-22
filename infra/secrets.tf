# 프로덕션 비밀 11개와 시험 서버 비밀 2개의 보관함(#299 2단계, #300, 설계 docs/superpowers/specs/2026-12-22-production-terraform-import-design.md §4.2).
# 여기서는 빈 보관함만 만든다. 값(판)은 운영자가 gcloud 로 넣고(README.md '비밀 바꾸기'), vercel/secrets.tf·staging/secrets.tf 가 읽어 Vercel 로 보낸다.
# google_secret_manager_secret_version 을 쓰지 않는다: 값이 이 루트의 상태에 남는다.
# 여기서 IAM 을 주지 않는다: 읽을 수 있는 것은 프로젝트 소유자(운영자)와, 승인을 받고 도는 Actions 의 신원 넷(actions/, 비밀마다 따로)뿐이다.
# 앱·시험 서버·세션 신원에 읽기를 더하는 PR 은 리뷰에서 막는다.
locals {
  # vercel/secrets.tf 의 secret_versions 와 같은 이름이어야 한다.
  vercel_production_secrets = toset([
    "BETTER_AUTH_SECRET",
    "CRON_SECRET",
    "DATA_GO_KR_SERVICE_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_MAPS_SERVER_KEY",
    "KAKAO_REST_API_KEY",
    "NAVER_SEARCH_CLIENT_ID",
    "NAVER_SEARCH_CLIENT_SECRET",
    "OPERATOR_EMAIL",
    "STATS_API_KEY",
  ])

  # 시험 서버만의 값. staging/secrets.tf 의 staging_only_secrets 와 같은 이름이어야 한다.
  vercel_staging_secrets = toset([
    "GOOGLE_MAPS_SERVER_KEY",
    "STAGING_LOGIN_PASSWORD",
  ])
}

resource "google_secret_manager_secret" "vercel_production" {
  for_each  = local.vercel_production_secrets
  secret_id = "vercel-production-${each.key}"

  # 서울에만 둔다.
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  deletion_protection = true
  lifecycle {
    prevent_destroy = true
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret" "vercel_staging" {
  for_each  = local.vercel_staging_secrets
  secret_id = "vercel-staging-${each.key}"

  # 서울에만 둔다.
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  deletion_protection = true
  lifecycle {
    prevent_destroy = true
  }
  depends_on = [google_project_service.apis]
}

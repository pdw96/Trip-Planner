# 시험 서버의 GCP 자원(설계 §6.2). 프로덕션 인스턴스 안에 시험 DB 를 따로 두고, 시험 전용 서비스 계정만 그 DB 에 붙는다.
# DB 안 권한(소유자, trip_planner CONNECT 회수, 연결·시간 제한)은 Terraform 밖 SQL 로 준다(../README.md §7 SQL).

# 이미 있는 자원은 가리키기만 한다(infra/ 가 관리).
data "google_sql_database_instance" "main" {
  name = var.instance_name
}

data "google_iam_workload_identity_pool" "vercel" {
  workload_identity_pool_id = "vercel"
}

locals {
  wif_provider_id = "vercel-staging"
  # STS 와 Vercel 토큰 요청에 같은 audience 를 쓴다(src/lib/db-connect.ts 의 GCP_WIF_AUDIENCE, infra/iam.tf 와 같은 모양).
  # 풀의 name 은 projects/<번호>/locations/global/workloadIdentityPools/vercel 이다.
  wif_audience = "//iam.googleapis.com/${data.google_iam_workload_identity_pool.vercel.name}/providers/${local.wif_provider_id}"
  # 이 프로젝트의 사용자 지정 환경 staging 토큰만 받는다. 마지막 칸이 환경 이름인지 id 인지는 첫 배포에서 확인한다
  # (틀리면 시험 빌드가 migrate: 의 DB 연결에서 멈추고 프로덕션에는 영향이 없다).
  vercel_staging_sub = "owner:${var.vercel_team_slug}:project:${var.vercel_project_name}:environment:staging"
}

resource "google_sql_database" "staging" {
  name     = "trip_planner_staging"
  instance = data.google_sql_database_instance.main.name
}

# 키는 만들지 않고 Vercel OIDC 페더레이션으로만 빌린다(프로덕션 trip-planner-app 과 같은 방식).
# 이름을 바꾸면 infra/logging.tf 의 접속기록 필터(staging_sa_email·staging_db_user)도 함께 바꾼다.
resource "google_service_account" "staging" {
  account_id   = "trip-planner-staging"
  display_name = "Trip-Planner staging (Vercel OIDC)"
}

resource "google_project_iam_member" "staging" {
  for_each = toset(["roles/cloudsql.client", "roles/cloudsql.instanceUser"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.staging.email}"
}

# 서비스 계정 IAM DB 사용자. Postgres 는 이메일에서 .gserviceaccount.com 을 뺀 이름(infra/sql.tf 의 app 과 같은 모양).
resource "google_sql_user" "staging" {
  name     = trimsuffix(google_service_account.staging.email, ".gserviceaccount.com")
  instance = data.google_sql_database_instance.main.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
}

# 같은 풀 vercel 에 시험용 provider 를 하나 더한다. 프로덕션 provider(vercel)는 그대로다.
resource "google_iam_workload_identity_pool_provider" "vercel_staging" {
  workload_identity_pool_id          = data.google_iam_workload_identity_pool.vercel.workload_identity_pool_id
  workload_identity_pool_provider_id = local.wif_provider_id
  display_name                       = "Vercel staging"

  attribute_mapping = {
    "google.subject" = "assertion.sub"
  }
  attribute_condition = "assertion.sub == '${local.vercel_staging_sub}'"

  oidc {
    issuer_uri        = "https://oidc.vercel.com/${var.vercel_team_slug}"
    allowed_audiences = [local.wif_audience]
  }
}

# 시험 환경 토큰(그 subject)만 시험 서비스 계정을 빌린다. 프로덕션 토큰은 이 계정을, 시험 토큰은 앱 계정을 빌리지 못한다.
resource "google_service_account_iam_member" "staging_wif" {
  service_account_id = google_service_account.staging.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/${data.google_iam_workload_identity_pool.vercel.name}/subject/${local.vercel_staging_sub}"
}

# 시험 브라우저 키(지도 프로젝트). 허용 주소는 시험 주소 하나. 브라우저로 나가는 공개 값이라 상태에 있어도 된다(설계 §6.2).
# 시험 서버 키(Routes·Places (New)·Geocoding)는 키 값이 상태에 남지 않게 콘솔에서 만든다(../README.md 의 §6.4 표).
resource "google_apikeys_key" "staging_browser" {
  provider     = google.maps
  name         = "trip-planner-staging-browser"
  display_name = "Trip-Planner staging browser (#292)"

  restrictions {
    browser_key_restrictions {
      allowed_referrers = ["https://${var.staging_domain}/*"]
    }
    # Maps JavaScript API, Places API (New)
    api_targets {
      service = "maps-backend.googleapis.com"
    }
    api_targets {
      service = "places.googleapis.com"
    }
  }
}

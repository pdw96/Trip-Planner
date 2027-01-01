# Vercel 시험 환경(설계 §6.2)과 비밀이 아닌 환경 변수. 비밀은 secrets.tf. 이미 있는 프로젝트는 id 로 가리키기만 한다(프로젝트 설정·프로덕션 환경 변수는 ../vercel/).

# dev 브랜치에 머지될 때마다 이 환경으로 배포된다. 앱은 VERCEL_ENV=preview·VERCEL_TARGET_ENV=staging 으로 시험 서버를 안다(src/lib/staging.ts).
resource "vercel_custom_environment" "staging" {
  project_id  = var.vercel_project_id
  name        = "staging"
  description = "시험 서버: dev 를 따라감, 시험 DB·시험 계정(#292)"

  branch_tracking = {
    type    = "equals"
    pattern = "dev"
  }
}

# 고정 주소(var.staging_domain)는 여기서 관리하지 않는다(#300, 2026-12-22): Actions 의 Vercel 신원으로 주소의 DNS 설정을
# 읽지 못해 이 루트의 plan 이 모두 멈췄다. Vercel 에서 손으로 이 환경에 붙인다(../README.md '시험 주소').
# 지도 키 허용 주소·카카오 JS 도메인·BETTER_AUTH_URL 이 모두 이 주소 하나다.

locals {
  # 비밀 아님(sensitive = false). 브라우저로 나가는 공개 값과 연결 대상 이름뿐이다.
  # 주지 않는 것: GOOGLE_CLIENT_ID·SECRET(Google 로그인 없음), OPERATOR_EMAIL(운영자 화면 404), STATS_API_KEY, CRON_SECRET, MEMBER_ACCESS_BUCKET.
  # 꺼 둔 기능을 시험 서버에서 켜는 <이름>_DEV=1 도 여기에 더한다(.claude/rules/privacy-policy.md).
  existing_env = {
    DB_CONNECTION                       = "cloudsql"
    CLOUD_SQL_INSTANCE                  = data.google_sql_database_instance.main.connection_name
    CLOUD_SQL_DATABASE                  = google_sql_database.staging.name
    CLOUD_SQL_IAM_USER                  = google_sql_user.staging.name
    GCP_WIF_AUDIENCE                    = local.wif_audience
    GCP_SERVICE_ACCOUNT_EMAIL           = google_service_account.staging.email
    KAKAO_MAPS_DEV                      = "1"
    BETTER_AUTH_URL                     = "https://${var.staging_domain}"
    NEXT_PUBLIC_KAKAO_MAP_JS_KEY        = var.kakao_js_key
    NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY = google_apikeys_key.staging_browser.key_string
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID      = var.google_maps_map_id
  }
  # 공유 DB와 기존 사용자의 Terraform 주소는 그대로 둔다. 새 프로젝트의 신원만 사용한다.
  isolated = var.isolated_staging
  public_env = local.isolated == null ? tomap(local.existing_env) : tomap(merge(local.existing_env, {
    STAGING_DB_TARGET         = "${local.isolated.project_id}:${local.isolated.project_number}"
    CLOUD_SQL_INSTANCE        = "${local.isolated.project_id}:asia-northeast3:trip-planner-staging"
    CLOUD_SQL_DATABASE        = "trip_planner_staging"
    CLOUD_SQL_IAM_USER        = "trip-isolated-staging@${local.isolated.project_id}.iam"
    GCP_SERVICE_ACCOUNT_EMAIL = "trip-isolated-staging@${local.isolated.project_id}.iam.gserviceaccount.com"
    GCP_WIF_AUDIENCE          = "//iam.googleapis.com/projects/${local.isolated.project_number}/locations/global/workloadIdentityPools/trip-staging/providers/vercel-staging"
  }))
}

# key_string 이 sensitive 라 맵 통째로는 for_each 에 못 쓴다. 이름 목록으로 돈다.
resource "vercel_project_environment_variable" "public" {
  for_each               = toset(keys(local.public_env))
  project_id             = var.vercel_project_id
  key                    = each.key
  value                  = local.public_env[each.key]
  sensitive              = false
  custom_environment_ids = [vercel_custom_environment.staging.id]
  comment                = "시험 서버(#292). 여기서 고치지 말고 infra/staging/vercel.tf 를 고친다"
}

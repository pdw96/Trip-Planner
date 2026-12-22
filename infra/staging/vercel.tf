# Vercel 시험 환경(설계 §6.2). 이미 있는 프로젝트는 id 로 가리키기만 한다(프로젝트 설정·프로덕션 환경 변수는 ../vercel/).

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

# 고정 주소. 지도 키 허용 주소·카카오 JS 도메인·BETTER_AUTH_URL 이 모두 이 주소 하나다.
resource "vercel_project_domain" "staging" {
  project_id            = var.vercel_project_id
  domain                = var.staging_domain
  custom_environment_id = vercel_custom_environment.staging.id
}

# 시험 전용 BETTER_AUTH_SECRET. ephemeral 이라 상태·plan 에 남지 않는다.
# 실행마다 새 값이 나오지만 Vercel 로는 secrets_version 이 바뀔 때만 보낸다(value_wo_version).
ephemeral "random_password" "better_auth_secret" {
  length  = 48
  special = false
}

locals {
  # 비밀 아님(sensitive = false). 브라우저로 나가는 공개 값과 연결 대상 이름뿐이다.
  # 주지 않는 것: GOOGLE_CLIENT_ID·SECRET(Google 로그인 없음), OPERATOR_EMAIL(운영자 화면 404), STATS_API_KEY, CRON_SECRET, MEMBER_ACCESS_BUCKET.
  # 꺼 둔 기능을 시험 서버에서 켜는 <이름>_DEV=1 도 여기에 더한다(.claude/rules/privacy-policy.md).
  public_env = {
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

  # 비밀(sensitive = true, value_wo). ephemeral 값이라 for_each 에는 이름 목록(secret_env_keys)만 쓴다.
  secret_env_keys = [
    "BETTER_AUTH_SECRET",
    "STAGING_LOGIN_PASSWORD",
    "GOOGLE_MAPS_SERVER_KEY",
    "KAKAO_REST_API_KEY",
    "NAVER_SEARCH_CLIENT_ID",
    "NAVER_SEARCH_CLIENT_SECRET",
    "DATA_GO_KR_SERVICE_KEY",
  ]
  secret_env = {
    BETTER_AUTH_SECRET         = ephemeral.random_password.better_auth_secret.result
    STAGING_LOGIN_PASSWORD     = var.staging_login_password
    GOOGLE_MAPS_SERVER_KEY     = var.google_maps_server_key
    KAKAO_REST_API_KEY         = var.kakao_rest_api_key
    NAVER_SEARCH_CLIENT_ID     = var.naver_search_client_id
    NAVER_SEARCH_CLIENT_SECRET = var.naver_search_client_secret
    DATA_GO_KR_SERVICE_KEY     = var.data_go_kr_service_key
  }
}

# key_string 이 sensitive 라 맵 통째로는 for_each 에 못 쓴다. 이름 목록으로 돈다.
resource "vercel_project_environment_variable" "public" {
  for_each               = toset(keys(local.public_env))
  project_id             = var.vercel_project_id
  key                    = each.key
  value                  = local.public_env[each.key]
  sensitive              = false
  custom_environment_ids = [vercel_custom_environment.staging.id]
  comment                = "시험 서버(#292, infra/staging)"
}

resource "vercel_project_environment_variable" "secret" {
  for_each               = toset(local.secret_env_keys)
  project_id             = var.vercel_project_id
  key                    = each.key
  value_wo               = local.secret_env[each.key]
  value_wo_version       = var.secrets_version
  sensitive              = true
  custom_environment_ids = [vercel_custom_environment.staging.id]
  comment                = "시험 서버(#292, infra/staging). 값은 Terraform 상태에 없다"
}

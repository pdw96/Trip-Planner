# 프로덕션 환경 변수 가운데 비밀이 아닌 11개. 비밀 11개는 2단계에서 옮길 때까지 대시보드에 있다(../README.md).
# 바꾼 값은 다음 배포부터 들어간다.

data "google_sql_database_instance" "main" {
  name = var.instance_name
}

data "google_iam_workload_identity_pool" "vercel" {
  workload_identity_pool_id = "vercel"
}

data "google_service_account" "app" {
  account_id = "trip-planner-app"
}

locals {
  # 연결 정보: 비밀은 아니지만(이름·주소) 지금처럼 Sensitive 로 둔다. infra/ 가 만드는 이름과 같은 규칙이다
  # (iam.tf 의 wif_audience, sql.tf 의 app 사용자, member-access.tf 의 버킷). 그쪽 이름을 바꾸면 여기도 바꾼다.
  connection_env = {
    DB_CONNECTION             = "cloudsql"
    CLOUD_SQL_INSTANCE        = data.google_sql_database_instance.main.connection_name
    CLOUD_SQL_DATABASE        = var.database_name
    CLOUD_SQL_IAM_USER        = trimsuffix(data.google_service_account.app.email, ".gserviceaccount.com")
    GCP_WIF_AUDIENCE          = "//iam.googleapis.com/${data.google_iam_workload_identity_pool.vercel.name}/providers/vercel"
    GCP_SERVICE_ACCOUNT_EMAIL = data.google_service_account.app.email
    MEMBER_ACCESS_BUCKET      = "${var.project_id}-member-access"
    BETTER_AUTH_URL           = var.production_url
  }

  # 브라우저로 나가는 공개 값.
  public_env = {
    NEXT_PUBLIC_KAKAO_MAP_JS_KEY        = var.kakao_js_key
    NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY = google_apikeys_key.browser.key_string
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID      = var.google_maps_map_id
  }

  # 가져올 줄의 id(Production 대상 줄만). 같은 이름의 Preview·staging 줄과 헷갈리지 않는다.
  connection_env_ids = {
    DB_CONNECTION             = "ZjyRIKQuF0DhMaN1"
    CLOUD_SQL_INSTANCE        = "Rwgs5EMjNVops39p"
    CLOUD_SQL_DATABASE        = "CxHZU4lFAylEWFr2"
    CLOUD_SQL_IAM_USER        = "h1z2oZy1LnuFFIkt"
    GCP_WIF_AUDIENCE          = "d4o33FME8tExsyMz"
    GCP_SERVICE_ACCOUNT_EMAIL = "gtQGJx1kVItEahp8"
    MEMBER_ACCESS_BUCKET      = "8BpoEUR4V26eyqdA"
    BETTER_AUTH_URL           = "eccWssROEL4jT7C7"
  }
  public_env_ids = {
    NEXT_PUBLIC_KAKAO_MAP_JS_KEY        = "cAT1n91HXZxnWSSy"
    NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY = "FD2stCBVwZxN2Er3"
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID      = "Ml698F3Df8RfBkJ8"
  }
}

import {
  for_each = local.connection_env_ids
  to       = vercel_project_environment_variable.connection[each.key]
  id       = "${var.vercel_team_id}/${var.vercel_project_id}/${each.value}"
}

import {
  for_each = local.public_env_ids
  to       = vercel_project_environment_variable.public[each.key]
  id       = "${var.vercel_team_id}/${var.vercel_project_id}/${each.value}"
}

# Vercel 이 Sensitive 값을 돌려주지 않아 첫 적용 때 같은 줄에 값을 다시 보낸다(plan 의 update 8개). 그 뒤로는 바뀜이 없다.
resource "vercel_project_environment_variable" "connection" {
  for_each   = local.connection_env
  project_id = vercel_project.this.id
  key        = each.key
  value      = each.value
  sensitive  = true
  target     = ["production"]

  lifecycle {
    prevent_destroy = true
  }
}

# key_string 이 sensitive 라 맵 통째로는 for_each 에 못 쓴다. 이름 목록으로 돈다.
resource "vercel_project_environment_variable" "public" {
  for_each   = toset(keys(local.public_env))
  project_id = vercel_project.this.id
  key        = each.key
  value      = local.public_env[each.key]
  sensitive  = false
  target     = ["production"]

  lifecycle {
    prevent_destroy = true
  }
}

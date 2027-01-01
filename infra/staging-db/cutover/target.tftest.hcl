mock_provider "google" {
  mock_data "google_sql_database_instance" {
    defaults = { connection_name = "fixture-production:asia-northeast3:trip-planner" }
  }
}
mock_provider "google" { alias = "maps" }
mock_provider "vercel" {}
mock_provider "random" {}

variables {
  project_id          = "fixture-production"
  maps_project_id     = "fixture-maps"
  vercel_team_id      = "team_fixture"
  vercel_team_slug    = "pdw96s-projects"
  vercel_project_id   = "prj_fixture"
  vercel_project_name = "trip-planner"
  staging_domain      = "staging.example.invalid"
  kakao_js_key        = "fixture"
  google_maps_map_id  = "fixture"
}

run "no_cutover_by_default" {
  command = plan
  plan_options {
    target = [vercel_project_environment_variable.public]
  }
  assert {
    condition     = !contains(keys(local.public_env), "STAGING_DB_TARGET") && local.public_env.CLOUD_SQL_INSTANCE == "fixture-production:asia-northeast3:trip-planner"
    error_message = "명시적으로 전환하기 전에는 기존 대상을 유지해야 합니다."
  }
}

run "explicit_cutover" {
  command = plan
  plan_options {
    target = [vercel_project_environment_variable.public]
  }
  variables {
    isolated_staging = { project_id = "fixture-stage", project_number = "123456789" }
  }
  assert {
    condition = (
      local.public_env.STAGING_DB_TARGET == "fixture-stage:123456789" &&
      local.public_env.CLOUD_SQL_INSTANCE == "fixture-stage:asia-northeast3:trip-planner-staging" &&
      local.public_env.CLOUD_SQL_DATABASE == "trip_planner_staging" &&
      local.public_env.CLOUD_SQL_IAM_USER == "trip-isolated-staging@fixture-stage.iam" &&
      local.public_env.GCP_SERVICE_ACCOUNT_EMAIL == "trip-isolated-staging@fixture-stage.iam.gserviceaccount.com" &&
      local.public_env.GCP_WIF_AUDIENCE == "//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/trip-staging/providers/vercel-staging" &&
      google_sql_database.staging.instance == "trip-planner" &&
      google_sql_user.staging.instance == "trip-planner"
    )
    error_message = "신규 연결 정보 또는 기존 DB의 소유 관계가 바뀌었습니다."
  }
}

mock_provider "google" {
  mock_data "google_project" {
    defaults = { number = "123456789" }
  }
}

variables {
  project_id            = "fixture-stage"
  project_number        = "123456789"
  production_project_id = "fixture-production"
  maps_project_id       = "fixture-maps"
}

run "isolated_database" {
  command = plan
  assert {
    condition = (
      google_sql_database_instance.staging.project == var.project_id &&
      google_sql_database_instance.staging.settings[0].tier == "db-f1-micro" &&
      google_sql_database_instance.staging.settings[0].connector_enforcement == "REQUIRED" &&
      google_sql_database_instance.staging.settings[0].disk_autoresize == false &&
      google_sql_database_instance.staging.settings[0].deletion_protection_enabled &&
      google_sql_database.staging.instance == "trip-planner-staging" &&
      google_sql_user.staging.instance == google_sql_database.staging.instance &&
      google_sql_user.staging.type == "CLOUD_IAM_SERVICE_ACCOUNT" &&
      google_iam_workload_identity_pool_provider.staging.attribute_condition == "assertion.sub == 'owner:pdw96s-projects:project:trip-planner:environment:staging'" &&
      alltrue([for grant in google_project_iam_member.sql : grant.project == var.project_id])
    )
    error_message = "시험 DB 또는 인증 범위가 변경됐습니다."
  }
}
run "deny_production" {
  command = plan
  variables { project_id = "fixture-production" }
  expect_failures = [var.project_id]
}
run "deny_maps" {
  command = plan
  variables { project_id = "fixture-maps" }
  expect_failures = [var.project_id]
}
run "deny_wrong_number" {
  command = plan
  variables { project_number = "987654321" }
  expect_failures = [data.google_project.staging]
}

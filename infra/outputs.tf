# Vercel Production 환경 변수(모두 Sensitive)로 옮긴다. 출력은 운영자 화면에만 — 저장소·세션에 붙이지 않는다.
output "cloud_sql_instance_connection_name" {
  description = "CLOUD_SQL_INSTANCE"
  value       = google_sql_database_instance.main.connection_name
}

output "cloud_sql_database" {
  description = "CLOUD_SQL_DATABASE"
  value       = google_sql_database.main.name
}

output "cloud_sql_iam_user" {
  description = "CLOUD_SQL_IAM_USER"
  value       = google_sql_user.app.name
}

output "gcp_wif_audience" {
  description = "GCP_WIF_AUDIENCE"
  value       = local.wif_audience
}

output "gcp_service_account_email" {
  description = "GCP_SERVICE_ACCOUNT_EMAIL"
  value       = google_service_account.app.email
}

output "member_access_bucket" {
  description = "MEMBER_ACCESS_BUCKET"
  value       = google_storage_bucket.member_access.name
}

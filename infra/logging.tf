# 접속기록 전용 버킷: 400일, 확인 뒤 잠금(되돌릴 수 없음, 콘솔로는 못 잠금). 설계 §5.6.
resource "google_logging_project_bucket_config" "access_log" {
  project         = var.project_id
  location        = var.region
  bucket_id       = "access-log"
  retention_days  = 400
  locked          = var.log_bucket_locked
  description     = "운영자 DB 접속기록(pgAudit)·관리 기록·서비스 계정 가장. 안전성 확보조치 기준 제8조(#146)"
  deletion_policy = "PREVENT"
  depends_on      = [google_project_service.apis]
}

locals {
  # 앱(서비스 계정)의 로그인·토큰 교환은 사람 접속이 아니고 콜드 스타트마다 생겨 잠근 버킷을 채우므로 뺀다.
  app_sa_email   = google_service_account.app.email
  app_db_user    = google_sql_user.app.name
  wif_pool_match = "workloadIdentityPools/${google_iam_workload_identity_pool.vercel.workload_identity_pool_id}"

  access_log_filter = join(" OR ", [
    # pgAudit(운영자 사용자만 켬)·IAM DB 로그인과 Cloud SQL 관리 기록(내보내기·복제·복원·사용자·플래그 변경 등). 앱 서비스 계정 제외.
    "(resource.type=\"cloudsql_database\" AND (logName:\"cloudaudit.googleapis.com%2Fdata_access\" OR logName:\"cloudaudit.googleapis.com%2Factivity\") AND NOT protoPayload.authenticationInfo.principalEmail=\"${local.app_sa_email}\")",
    # 로그인·로그아웃(log_connections·log_disconnections). 값은 없고 사용자·주소만 남는다. 앱 DB 사용자 제외.
    # cloudsqladmin(cloudsqlagent)은 Google 의 상태 점검으로 30초마다 붙었다 끊는다(첫 적용에서 시간당 약 1,700줄). 사람이 쓸 수 없는 계정이라 뺀다.
    "(resource.type=\"cloudsql_database\" AND logName:\"cloudsql.googleapis.com%2Fpostgres.log\" AND (textPayload:\"connection authorized\" OR textPayload:\"disconnection\") AND NOT textPayload:\"${local.app_db_user}\" AND NOT textPayload:\"user=cloudsqladmin\")",
    # 서비스 계정 가장(GenerateAccessToken). Vercel OIDC(앱)의 교환은 제외, 사람이 가장한 것만.
    "(protoPayload.serviceName=\"iamcredentials.googleapis.com\" AND NOT protoPayload.authenticationInfo.principalSubject:\"${local.wif_pool_match}\")",
    # IAM·lien·프로젝트·로그 설정 변경
    "(logName:\"cloudaudit.googleapis.com%2Factivity\" AND protoPayload.serviceName=(\"iam.googleapis.com\" OR \"cloudresourcemanager.googleapis.com\" OR \"logging.googleapis.com\"))",
  ])
}

resource "google_logging_project_sink" "access_log" {
  name                   = "access-log"
  destination            = "logging.googleapis.com/projects/${var.project_id}/locations/${var.region}/buckets/${google_logging_project_bucket_config.access_log.bucket_id}"
  filter                 = local.access_log_filter
  unique_writer_identity = true
}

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
  # 시험 서버(infra/staging/, #292)의 서비스 계정·IAM DB 사용자도 같은 까닭으로 뺀다. 그 루트의 자원이라 이름 규칙대로 문자열로 적는다.
  # 이 필터를 시험 루트보다 먼저 적용한다(시험 계정이 먼저 생기면 콜드 스타트마다 붙는 기록이 잠근 버킷에 쌓인다).
  staging_sa_email = "trip-planner-staging@${var.project_id}.iam.gserviceaccount.com"
  staging_db_user  = "trip-planner-staging@${var.project_id}.iam"

  access_log_filter = join(" OR ", [
    # pgAudit(운영자 사용자만 켬)·IAM DB 로그인과 Cloud SQL 관리 기록(내보내기·복제·복원·사용자·플래그 변경 등). 앱·시험 서비스 계정 제외.
    "(resource.type=\"cloudsql_database\" AND (logName:\"cloudaudit.googleapis.com%2Fdata_access\" OR logName:\"cloudaudit.googleapis.com%2Factivity\") AND NOT protoPayload.authenticationInfo.principalEmail=\"${local.app_sa_email}\" AND NOT protoPayload.authenticationInfo.principalEmail=\"${local.staging_sa_email}\")",
    # 로그인·로그아웃(log_connections·log_disconnections). 값은 없고 사용자·주소만 남는다. 앱 DB 사용자 제외.
    # 시험 DB 사용자는 시험 DB 접속만 뺀다. 두 줄 모두 "user=<사용자> database=<DB>" 를 담는다
    # ("connection authorized: user=… database=…", "disconnection: session time: … user=… database=… host=…").
    # 시험 사용자가 trip_planner 에 붙으려 한 기록(CONNECT 가 없어 곧 끊기는 것 포함)은 잠근 버킷에 남는다.
    # cloudsqladmin(cloudsqlagent)은 Google 의 상태 점검으로 30초마다 붙었다 끊는다(첫 적용에서 시간당 약 1,700줄). 사람이 쓸 수 없는 계정이라 뺀다.
    "(resource.type=\"cloudsql_database\" AND logName:\"cloudsql.googleapis.com%2Fpostgres.log\" AND (textPayload:\"connection authorized\" OR textPayload:\"disconnection\") AND NOT textPayload:\"${local.app_db_user}\" AND NOT (textPayload:\"${local.staging_db_user}\" AND textPayload:\"database=trip_planner_staging\") AND NOT textPayload:\"user=cloudsqladmin\")",
    # 서비스 계정 가장(GenerateAccessToken). Vercel OIDC(앱)의 교환은 제외, 사람이 가장한 것만.
    "(protoPayload.serviceName=\"iamcredentials.googleapis.com\" AND NOT protoPayload.authenticationInfo.principalSubject:\"${local.wif_pool_match}\")",
    # 운영자의 회원 접속기록 읽기(#164). 앱은 읽기 권한이 없다. 앱 쓰기는 DATA_WRITE 를 켜지 않아 남지 않는다.
    # Cloud Storage Data Access 기록은 resource.type="gcs_bucket" 이고 버킷 이름이 resource.labels.bucket_name 에 있다.
    "(protoPayload.serviceName=\"storage.googleapis.com\" AND resource.labels.bucket_name=\"${google_storage_bucket.member_access.name}\" AND logName:\"cloudaudit.googleapis.com%2Fdata_access\")",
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

# 기본 로그 버킷을 서울로(#197). Google 이 만드는 _Default 버킷은 global(세계 어느 데이터센터에나 둘 수 있음)이고
# 위치를 바꿀 수 없다. 조직 없는 프로젝트라 기본 저장 위치 설정(조직·폴더용)도 쓸 수 없다.
# 그래서 서울에 같은 30일 버킷을 만들고 _Default 싱크의 목적지를 그리로 바꾼다(Cloud Logging 'Regionalize your logs' 안내 그대로).
# 이 버킷에 쌓이는 것: postgres.log(오류 줄에 회원 값이 섞일 수 있음), pgAudit 등 Data Access 사본, 그 밖의 서비스 로그.
# 읽기 전용 계정은 이 버킷을 읽지 못한다(iam.tf 의 viewAccessor 는 _Required 뷰만).
resource "google_logging_project_bucket_config" "default_seoul" {
  project         = var.project_id
  location        = var.region
  bucket_id       = "default-seoul"
  retention_days  = 30
  description     = "_Default 싱크가 보내는 로그(global _Default 버킷 대신, #197)"
  deletion_policy = "PREVENT"
  depends_on      = [google_project_service.apis]
}

# _Default 싱크는 지울 수 없고, 이 자원은 이미 있는 싱크를 넘겨받아 고친다(destroy 해도 싱크는 그대로 남는다).
# 필터는 Google 이 만든 원래 것 그대로 — _Required 가 받는 Admin Activity·System Event·Access Transparency 만 뺀다.
resource "google_logging_project_sink" "default" {
  name                   = "_Default"
  destination            = "logging.googleapis.com/projects/${var.project_id}/locations/${var.region}/buckets/${google_logging_project_bucket_config.default_seoul.bucket_id}"
  filter                 = join(" AND ", [for id in local.required_log_ids : "NOT LOG_ID(\"${id}\")"])
  description            = "global _Default 버킷 대신 서울 버킷으로(#197)"
  unique_writer_identity = true
}

locals {
  required_log_ids = [
    "cloudaudit.googleapis.com/activity",
    "externalaudit.googleapis.com/activity",
    "cloudaudit.googleapis.com/system_event",
    "externalaudit.googleapis.com/system_event",
    "cloudaudit.googleapis.com/access_transparency",
    "externalaudit.googleapis.com/access_transparency",
  ]
}

# 이미 global _Default 버킷에 쌓인 것(2026-12-03 첫 적용부터 이 적용까지)은 옮길 수 없다. 보관을 1일로 줄여 지운다.
# 보관을 줄이면 Google 이 7일 유예 뒤 지우므로 적용 뒤 약 8일 안에 사라진다(사용자 결정 2026-12-04, #197).
# 싱크를 먼저 돌린 뒤 줄인다 — 순서가 바뀌면 그사이 새 로그가 1일만 남는다. 앞으로 _Default 버킷에 무엇이 다시 들어와도 1일만 남는다.
resource "google_logging_project_bucket_config" "default_global" {
  project        = var.project_id
  location       = "global"
  bucket_id      = "_Default"
  retention_days = 1
  depends_on     = [google_logging_project_sink.default]
}

# 앱(Vercel 함수·프로덕션 빌드)이 쓰는 서비스 계정. 키는 만들지 않고 Vercel OIDC 페더레이션으로만 빌린다.
resource "google_service_account" "app" {
  account_id   = "trip-planner-app"
  display_name = "Trip-Planner app (Vercel OIDC)"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "app" {
  for_each = toset(["roles/cloudsql.client", "roles/cloudsql.instanceUser"])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.app.email}"
}

resource "google_iam_workload_identity_pool" "vercel" {
  workload_identity_pool_id = "vercel"
  display_name              = "Vercel"
  depends_on                = [google_project_service.apis]
}

locals {
  wif_provider_id = "vercel"
  # STS 와 Vercel 토큰 요청에 같은 audience 를 쓴다(src/lib/db-connect.ts 의 GCP_WIF_AUDIENCE).
  wif_audience = "//iam.googleapis.com/projects/${local.project_number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.vercel.workload_identity_pool_id}/providers/${local.wif_provider_id}"
  # 이 프로젝트의 Production 환경 토큰만 받는다(프리뷰·개발 토큰은 거부).
  vercel_production_sub = "owner:${var.vercel_team_slug}:project:${var.vercel_project_name}:environment:production"
}

resource "google_iam_workload_identity_pool_provider" "vercel" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.vercel.workload_identity_pool_id
  workload_identity_pool_provider_id = local.wif_provider_id
  display_name                       = "Vercel production"

  attribute_mapping = {
    "google.subject" = "assertion.sub"
  }
  attribute_condition = "assertion.sub == '${local.vercel_production_sub}'"

  oidc {
    issuer_uri        = "https://oidc.vercel.com/${var.vercel_team_slug}"
    allowed_audiences = [local.wif_audience]
  }
}

resource "google_service_account_iam_member" "app_wif" {
  service_account_id = google_service_account.app.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/projects/${local.project_number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.vercel.workload_identity_pool_id}/subject/${local.vercel_production_sub}"
}

# 세션용 읽기 전용 신원(설계 §5.11): 인스턴스 설정·로그 설정·관리 기록(Admin Activity)·비용만.
# roles/logging.viewer 는 default-seoul(#197 전에는 _Default)의 postgres.log(오류 줄에 회원 값이 섞일 수 있음)까지 읽어 쓰지 않는다.
# 로그 항목은 _Required 버킷(Admin Activity·System Event, 400일)의 뷰로만 읽고, Data Access(pgAudit)·접속기록 버킷·DB 로그인은 주지 않는다.
resource "google_project_iam_custom_role" "log_config_viewer" {
  count       = var.readonly_email == "" ? 0 : 1
  role_id     = "tripPlannerLogConfigViewer"
  title       = "Log config viewer (no log entries)"
  description = "로그 버킷·싱크·제외·뷰 설정만 본다. 로그 항목은 읽지 못한다(#146)."
  permissions = [
    "logging.buckets.get",
    "logging.buckets.list",
    "logging.sinks.get",
    "logging.sinks.list",
    "logging.exclusions.get",
    "logging.exclusions.list",
    "logging.views.get",
    "logging.views.list",
  ]
}

resource "google_project_iam_member" "readonly_cloudsql" {
  count   = var.readonly_email == "" ? 0 : 1
  project = var.project_id
  role    = "roles/cloudsql.viewer"
  member  = "user:${var.readonly_email}"
}

resource "google_project_iam_member" "readonly_log_config" {
  count   = var.readonly_email == "" ? 0 : 1
  project = var.project_id
  role    = google_project_iam_custom_role.log_config_viewer[0].id
  member  = "user:${var.readonly_email}"
}

resource "google_project_iam_member" "readonly_admin_activity" {
  count   = var.readonly_email == "" ? 0 : 1
  project = var.project_id
  role    = "roles/logging.viewAccessor"
  member  = "user:${var.readonly_email}"
  condition {
    title      = "Admin Activity only"
    expression = "resource.name == \"projects/${var.project_id}/locations/global/buckets/_Required/views/_AllLogs\""
  }
}

resource "google_billing_account_iam_member" "readonly" {
  count              = var.readonly_email == "" ? 0 : 1
  billing_account_id = var.billing_account
  role               = "roles/billing.viewer"
  member             = "user:${var.readonly_email}"
  # 결제 계정 IAM 도 이 프로젝트의 Cloud Billing API 로 부른다(user_project_override).
  depends_on = [google_project_service.apis]
}

# 읽기 전용 계정의 원격 MCP 도구 호출(계획 Task 7). mcp.tools.call 은 읽기 도구 이름 허용 목록 조건으로만 준다.
# 목록에 없는 도구(쓰기·SQL 실행, Google 이 나중에 더하는 도구)는 호출부터 거부된다. 도구가 쓰는 자원 권한은 위 보기 역할뿐이라
# 목록이 틀려도 쓰기는 자원 권한에서 한 번 더 막힌다.
# 처음 설계한 IAM 거부 정책(tool.isReadOnly)은 Deny Admin 역할을 조직에만 줄 수 있어(커스텀 역할 불가) 조직 없는 이 프로젝트에서 만들 수 없다.
# 조건식은 콘솔에서 보이지 않는다(문서: resource.service·tool.name 조건은 gcloud·API 로만 관리).
locals {
  readonly_mcp_tools = {
    "sqladmin.googleapis.com" = ["list_instances", "get_instance", "list_users", "get_operation"]
    "logging.googleapis.com"  = ["list_log_entries", "list_log_names", "get_bucket", "list_buckets", "get_view", "list_views"]
  }
  readonly_mcp_condition = join(" || ", [
    for service, tools in local.readonly_mcp_tools :
    "(resource.service == '${service}' && api.getAttribute('mcp.googleapis.com/tool.name', '') in [${join(", ", [for t in tools : "'${t}'"])}])"
  ])
}

resource "google_project_iam_member" "readonly_mcp" {
  count   = var.readonly_email == "" ? 0 : 1
  project = var.project_id
  role    = "roles/mcp.toolUser"
  member  = "user:${var.readonly_email}"
  condition {
    title       = "Read-only MCP tools only"
    description = "Cloud SQL and Cloud Logging read tools only (#146 Task 7)"
    expression  = local.readonly_mcp_condition
  }
}

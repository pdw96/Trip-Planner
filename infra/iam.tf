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
# roles/logging.viewer 는 _Default 의 postgres.log(오류 줄에 회원 값이 섞일 수 있음)까지 읽어 쓰지 않는다.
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

# 읽기 전용 계정의 '읽기 전용이 아닌 MCP 도구' 호출 거부(이중 장치). 속성 이름은 문서 판마다 달라 확인 뒤 켠다.
resource "google_iam_deny_policy" "readonly_mcp" {
  count        = var.readonly_email != "" && var.readonly_mcp_deny ? 1 : 0
  parent       = urlencode("cloudresourcemanager.googleapis.com/projects/${var.project_id}")
  name         = "readonly-mcp-write-deny"
  display_name = "Deny non-read-only MCP tools for the session read-only identity"
  rules {
    deny_rule {
      denied_principals  = ["principal://goog/subject/${var.readonly_email}"]
      denied_permissions = ["mcp.googleapis.com/tools.call"]
      denial_condition {
        title      = "not read-only"
        expression = "api.getAttribute('mcp.googleapis.com/tool.isReadOnly', false) == false"
      }
    }
  }
}

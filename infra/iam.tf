# 앱(Vercel 함수·프로덕션 빌드)이 쓰는 서비스 계정. 키는 만들지 않고 Vercel OIDC 페더레이션으로만 빌린다.
resource "google_service_account" "app" {
  account_id   = "trip-planner-app"
  display_name = "Trip-Planner app (Vercel OIDC)"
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

# 세션용 읽기 전용 신원(설계 §5.11): 설정·관리 기록·비용만. Data Access(pgAudit) 읽기(privateLogViewer)와 DB 로그인은 주지 않는다.
resource "google_project_iam_member" "readonly" {
  for_each = var.readonly_email == "" ? toset([]) : toset(["roles/cloudsql.viewer", "roles/logging.viewer"])
  project  = var.project_id
  role     = each.value
  member   = "user:${var.readonly_email}"
}

resource "google_billing_account_iam_member" "readonly" {
  count              = var.readonly_email == "" ? 0 : 1
  billing_account_id = var.billing_account
  role               = "roles/billing.viewer"
  member             = "user:${var.readonly_email}"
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

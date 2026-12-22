data "google_project" "this" {
  project_id = var.project_id
}

locals {
  project_number = data.google_project.this.number
}

resource "google_project_service" "apis" {
  for_each = toset([
    "sqladmin.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "logging.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "billingbudgets.googleapis.com",
    "cloudbilling.googleapis.com",
    "serviceusage.googleapis.com",
    "storage.googleapis.com",
    "secretmanager.googleapis.com",
  ])
  service            = each.value
  disable_on_destroy = false
}

# 프로젝트째 지우면 잠근 접속기록도 사라질 수 있어 lien 을 건다(설계 §5.6). 해제·삭제 요청은 점검 기준에 있다.
resource "google_resource_manager_lien" "access_log" {
  parent       = "projects/${local.project_number}"
  restrictions = ["resourcemanager.projects.delete"]
  origin       = "trip-planner-access-log"
  reason       = "접속기록 400일 보관(안전성 확보조치 기준 제8조, #146)"
  depends_on   = [google_project_service.apis]
}

# Data Access 감사 로그: pgAudit(cloudsql) 와 서비스 계정 가장(iamcredentials GenerateAccessToken).
# iamcredentials 는 서비스 단위로 따로 켤 수 없고 IAM API(iam.googleapis.com)로 켠다(Service Account Credentials audit logging).
# 기록 자체의 serviceName 은 iamcredentials.googleapis.com 이라 싱크(logging.tf)는 그 이름으로 거른다.
resource "google_project_iam_audit_config" "cloudsql" {
  project = var.project_id
  service = "cloudsql.googleapis.com"
  audit_log_config {
    log_type = "DATA_READ"
  }
  audit_log_config {
    log_type = "DATA_WRITE"
  }
  depends_on = [google_project_service.apis]
}

resource "google_project_iam_audit_config" "iam" {
  project = var.project_id
  service = "iam.googleapis.com"
  audit_log_config {
    log_type = "DATA_READ"
  }
  depends_on = [google_project_service.apis]
}

# 회원 접속기록 버킷(member-access.tf)의 운영자 읽기 감사(#164). DATA_READ 만 켠다.
# 앱의 쓰기(DATA_WRITE)는 켜지 않아 기록이 쌓이지 않는다. 읽기는 앱에 권한이 없어 운영자만 남는다.
# 이 설정은 프로젝트의 모든 버킷에 걸리지만, 싱크(logging.tf)는 이 버킷 것만 접속기록 버킷으로 보낸다.
# 다른 버킷(예: 이 프로젝트에 있으면 Terraform 상태) 읽기는 `_Default` → default-seoul(30일)에 남는다.
# 객체 이름에 회원 데이터가 없어 해롭지 않다.
resource "google_project_iam_audit_config" "storage" {
  project = var.project_id
  service = "storage.googleapis.com"
  audit_log_config {
    log_type = "DATA_READ"
  }
  depends_on = [google_project_service.apis]
}

# 보관함의 비밀을 누가 언제 읽었는지(#300). 값은 남지 않는다. 싱크(logging.tf)에 넣지 않아 default-seoul(30일)에 남는다.
resource "google_project_iam_audit_config" "secretmanager" {
  project = var.project_id
  service = "secretmanager.googleapis.com"
  audit_log_config {
    log_type = "DATA_READ"
  }
  depends_on = [google_project_service.apis]
}

resource "google_billing_budget" "monthly" {
  billing_account = var.billing_account
  display_name    = "trip-planner monthly"

  budget_filter {
    projects               = ["projects/${local.project_number}"]
    credit_types_treatment = "EXCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      # Budget API 는 결제 계정 통화와 다른 currency_code 를 거부한다(지금 결제 계정은 원화).
      currency_code = "KRW"
      units         = tostring(var.budget_amount_krw)
    }
  }

  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
  }

  depends_on = [google_project_service.apis]
}

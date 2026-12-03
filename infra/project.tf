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

resource "google_project_iam_audit_config" "iamcredentials" {
  project = var.project_id
  service = "iamcredentials.googleapis.com"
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
      currency_code = "USD"
      units         = tostring(var.budget_amount_usd)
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

# 별도 개발 프로젝트와 전용 상태 버킷에서만 실행한다.
terraform {
  required_version = ">= 1.11"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11"
    }
  }
  backend "gcs" {
    prefix = "trip-planner/isolated-staging"
  }
}

variable "production_project_id" {
  type     = string
  nullable = false
}
variable "maps_project_id" {
  type     = string
  nullable = false
}
variable "project_id" {
  type     = string
  nullable = false
  validation {
    condition     = alltrue([for id in [var.project_id, var.production_project_id, var.maps_project_id] : can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", id))]) && !contains([var.production_project_id, var.maps_project_id], var.project_id)
    error_message = "운영 및 지도 프로젝트와 다른 개발 전용 프로젝트를 지정하세요."
  }
}
variable "project_number" {
  type     = string
  nullable = false
  validation {
    condition     = can(regex("^[1-9][0-9]{5,19}$", var.project_number))
    error_message = "개발 프로젝트 번호가 필요합니다."
  }
}

locals {
  region   = "asia-northeast3"
  subject  = "owner:pdw96s-projects:project:trip-planner:environment:staging"
  audience = "//iam.googleapis.com/${google_iam_workload_identity_pool.staging.name}/providers/vercel-staging"
}

provider "google" {
  project = var.project_id
  region  = local.region
}

data "google_project" "staging" {
  project_id = var.project_id
  lifecycle {
    postcondition {
      condition     = tostring(self.number) == var.project_number
      error_message = "지정한 개발 프로젝트 ID와 번호가 다릅니다."
    }
  }
}

resource "google_sql_database_instance" "staging" {
  project             = data.google_project.staging.project_id
  name                = "trip-planner-staging"
  region              = local.region
  database_version    = "POSTGRES_18"
  deletion_protection = true
  lifecycle {
    prevent_destroy = true
  }
  settings {
    edition                     = "ENTERPRISE"
    tier                        = "db-f1-micro"
    availability_type           = "ZONAL"
    disk_type                   = "PD_SSD"
    disk_size                   = 10
    disk_autoresize             = false
    deletion_protection_enabled = true
    data_api_access             = "DISALLOW_DATA_API"
    connector_enforcement       = "REQUIRED"
    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
    backup_configuration {
      enabled                        = true
      location                       = local.region
      point_in_time_recovery_enabled = false
      backup_retention_settings {
        retained_backups = 2
      }
    }
  }
}

resource "google_sql_database" "staging" {
  instance = google_sql_database_instance.staging.name
  name     = "trip_planner_staging"
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "staging" {
  project      = data.google_project.staging.project_id
  account_id   = "trip-isolated-staging"
  display_name = "Trip Planner staging only"
}

resource "google_project_iam_member" "sql" {
  for_each = toset(["roles/cloudsql.client", "roles/cloudsql.instanceUser"])
  project  = data.google_project.staging.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.staging.email}"
}

resource "google_sql_user" "staging" {
  name       = trimsuffix(google_service_account.staging.email, ".gserviceaccount.com")
  instance   = google_sql_database_instance.staging.name
  type       = "CLOUD_IAM_SERVICE_ACCOUNT"
  depends_on = [google_project_iam_member.sql]
}

resource "google_iam_workload_identity_pool" "staging" {
  project                   = data.google_project.staging.project_id
  workload_identity_pool_id = "trip-staging"
}

resource "google_iam_workload_identity_pool_provider" "staging" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.staging.workload_identity_pool_id
  workload_identity_pool_provider_id = "vercel-staging"
  attribute_mapping                  = { "google.subject" = "assertion.sub" }
  attribute_condition                = "assertion.sub == '${local.subject}'"
  oidc {
    issuer_uri        = "https://oidc.vercel.com/pdw96s-projects"
    allowed_audiences = [local.audience]
  }
}

resource "google_service_account_iam_member" "staging" {
  service_account_id = google_service_account.staging.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/${google_iam_workload_identity_pool.staging.name}/subject/${local.subject}"
  depends_on         = [google_iam_workload_identity_pool_provider.staging]
}

output "isolated_staging" {
  value = {
    project_id     = data.google_project.staging.project_id
    project_number = tostring(data.google_project.staging.number)
  }
  depends_on = [google_sql_database.staging, google_sql_user.staging, google_service_account_iam_member.staging]
}

resource "google_sql_database_instance" "main" {
  name             = var.instance_name
  region           = var.region
  database_version = var.database_version

  # root_password 는 두지 않는다(상태 파일에 비밀이 남지 않게). 기본 사용자 postgres 비밀번호는 콘솔에서 무작위로.
  deletion_protection = true

  settings {
    # 공유 코어는 Enterprise 판에서만 된다(PostgreSQL 16+ 기본은 Enterprise Plus).
    edition                     = "ENTERPRISE"
    tier                        = var.tier
    availability_type           = "ZONAL"
    disk_type                   = "PD_SSD"
    disk_size                   = 10
    disk_autoresize             = true
    deletion_protection_enabled = true

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
      }
    }

    # 공개 IP 만 두고 승인된 네트워크는 없다. 앱은 Cloud SQL 커넥터(IAM 인증 mTLS)로만 붙는다.
    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
    database_flags {
      name  = "cloudsql.enable_pgaudit"
      value = "on"
    }
    # 전역은 기록하지 않고(앱 쿼리 제외), 운영자 사용자에게만 ALTER ROLE … SET pgaudit.log = 'all' (README.md).
    database_flags {
      name  = "pgaudit.log"
      value = "none"
    }
    database_flags {
      name  = "pgaudit.log_parameter"
      value = "off"
    }
    database_flags {
      name  = "log_connections"
      value = "on"
    }
    database_flags {
      name  = "log_disconnections"
      value = "on"
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_sql_database" "main" {
  name     = var.database_name
  instance = google_sql_database_instance.main.name
}

# 사람: 운영자 IAM DB 사용자(비밀번호 없음). DB 안 권한은 README.md 의 SQL 로 준다(cloudsqlsuperuser 에 넣지 않음).
resource "google_sql_user" "operator" {
  name     = var.operator_email
  instance = google_sql_database_instance.main.name
  type     = "CLOUD_IAM_USER"
}

# 앱: 서비스 계정 IAM DB 사용자. Postgres 는 이메일에서 .gserviceaccount.com 을 뺀 이름.
resource "google_sql_user" "app" {
  name     = trimsuffix(google_service_account.app.email, ".gserviceaccount.com")
  instance = google_sql_database_instance.main.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
}

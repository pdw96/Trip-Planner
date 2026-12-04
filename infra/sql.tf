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
      # 백업을 인스턴스와 같은 서울에 둔다. 비우면 가까운 멀티 리전(asia)에 저장돼 회원 데이터 사본이 한국 밖에 생긴다(#146).
      # 주문형 백업(gcloud sql backups create)도 --location 을 주지 않으면 멀티 리전이라 런북에서 지정한다.
      location = var.region
      enabled  = true
      # 자동 백업 기간 시작(UTC, 4시간 창). 16:00 UTC = 01:00–05:00 KST, 회원이 적은 새벽. 비우면 Google 이 고른다(낮 12시였다).
      # 런북의 전환·주문형 백업은 이 창이 끝난 05시 뒤에 한다(백업 작업이 겹치면 주문형 백업이 기다리거나 실패한다).
      start_time                     = "16:00"
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      # 공식 문서(Backup options)는 보관 백업 수를 로그 보관 일수보다 하나 많게 권한다. 같으면 로그가 6~7일치만 남는다.
      backup_retention_settings {
        retained_backups = 8
      }
    }

    # 유지보수(재시작이 있어 잠깐 끊긴다) 시간을 새벽으로. 요일·시는 UTC: 화 20시 = 수 05:00 KST, 백업 창 바로 뒤.
    # 비우면 Google 이 아무 때나 한다.
    maintenance_window {
      day  = 2
      hour = 20
    }

    # 공개 IP 만 두고 승인된 네트워크는 없다 — 인터넷에서 바로 붙을 길이 없고, 앱은 Cloud SQL 커넥터(IAM 인증 mTLS),
    # 운영자는 Cloud SQL Studio·Auth Proxy 로만 붙는다. 승인된 네트워크를 더하는 변경은 리뷰에서 막는다(README).
    # ExecuteSql API(원격 MCP 의 execute_sql·execute_sql_readonly, Studio 밖의 SQL 실행 길)를 막는다. 비워도 막히지만 리뷰에 보이게 적는다.
    data_api_access = "DISALLOW_DATA_API"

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
    # 오류 로그에 DETAIL·HINT(값이 든 Key (email)=(…) 등)와 실패한 문장을 남기지 않는다(#149 원칙).
    database_flags {
      name  = "log_error_verbosity"
      value = "terse"
    }
    database_flags {
      name  = "log_min_error_statement"
      value = "panic"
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

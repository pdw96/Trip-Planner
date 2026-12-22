# 배포 뒤 오류 알림 모니터(#263, 설계 docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md).
# 조건을 틀리게 바꾸면 오류가 나도 알림이 오지 않는다('알림 없음 = 0건' 이 거짓이 된다).
import {
  to = vercel_custom_monitor.server_error
  id = "${var.vercel_team_id}/ar_01a26624-e8eb-77ac-a6da-cf2301028374"
}

import {
  to = vercel_custom_monitor.app_error
  id = "${var.vercel_team_id}/ar_01a26628-3d61-755c-897e-eb505145a01e"
}

resource "vercel_custom_monitor" "server_error" {
  project_id = vercel_project.this.id
  name       = "서버 오류(5xx)"
  severity   = "medium"

  evaluation = {
    window = "5m"
    query = {
      filter = "httpStatus>=500 AND environment:production"
      metrics = {
        value = {
          metric      = "vercel.request.count"
          aggregation = "count"
        }
      }
      outputs = ["value"]
    }
  }
  trigger = {
    type      = "threshold"
    output    = "value"
    operator  = "gt"
    threshold = 0
  }
  notification_settings = {
    enable_team_owner_notifications = true
  }

  lifecycle {
    prevent_destroy = true
  }
}

# 앱이 남기는 지표(src/lib/server-error.ts).
resource "vercel_custom_monitor" "app_error" {
  project_id = vercel_project.this.id
  name       = "앱 오류"
  severity   = "medium"

  evaluation = {
    window = "5m"
    query = {
      metrics = {
        value = {
          metric      = "app.server_error"
          aggregation = "sum"
        }
      }
      outputs = ["value"]
    }
  }
  trigger = {
    type      = "threshold"
    output    = "value"
    operator  = "gt"
    threshold = 0
  }
  notification_settings = {
    enable_team_owner_notifications = true
  }

  lifecycle {
    prevent_destroy = true
  }
}

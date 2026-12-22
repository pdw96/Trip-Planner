# 프로덕션 비밀 11개(#299 2단계). 원본은 Secret Manager(../secrets.tf 의 보관함)에 있고, 여기서 읽어 Vercel 로 보낸다.
# 값은 ephemeral·쓰기 전용이라 상태·plan 에 남지 않는다.
# 바꿀 때: 보관함에 새 판을 넣고 아래 번호를 올려 적용한다(../README.md '비밀 바꾸기'). 보관함만 바꾸면 Vercel 은 그대로다.
locals {
  # 비밀 이름 → 보관함의 판 번호. 'latest' 를 쓰지 않는다: 번호가 바뀐 줄만 Vercel 로 간다.
  secret_versions = {
    BETTER_AUTH_SECRET         = 1
    CRON_SECRET                = 1
    DATA_GO_KR_SERVICE_KEY     = 1
    GOOGLE_CLIENT_ID           = 1
    GOOGLE_CLIENT_SECRET       = 1
    GOOGLE_MAPS_SERVER_KEY     = 1
    KAKAO_REST_API_KEY         = 1
    NAVER_SEARCH_CLIENT_ID     = 1
    NAVER_SEARCH_CLIENT_SECRET = 1
    OPERATOR_EMAIL             = 1
    STATS_API_KEY              = 1
  }

  # 가져올 줄의 id(Production 대상 줄만). 같은 이름의 Preview·staging 줄과 헷갈리지 않는다.
  secret_env_ids = {
    BETTER_AUTH_SECRET         = "kBxMok6FT29WynDY"
    CRON_SECRET                = "fCvcJ9YX8TE28k4O"
    DATA_GO_KR_SERVICE_KEY     = "uuzfTNwlFtK70q53"
    GOOGLE_CLIENT_ID           = "QxG6xb6WMu0i0sEV"
    GOOGLE_CLIENT_SECRET       = "2qQBhvciP0oMBuJA"
    GOOGLE_MAPS_SERVER_KEY     = "n23Fm0RiVAE66tpU"
    KAKAO_REST_API_KEY         = "irD2nRq9fUkKBCNO"
    NAVER_SEARCH_CLIENT_ID     = "I9f1aUmYpaC2omfk"
    NAVER_SEARCH_CLIENT_SECRET = "9Eo8dVXaP18LPd4x"
    OPERATOR_EMAIL             = "naAxctxs0SAoh2Mi"
    STATS_API_KEY              = "91EwMd4KDPGLIUmi"
  }
}

ephemeral "google_secret_manager_secret_version" "vercel_production" {
  for_each = local.secret_versions
  secret   = "vercel-production-${each.key}"
  version  = tostring(each.value)

  lifecycle {
    postcondition {
      condition     = length(self.secret_data) > 0 && self.secret_data == trimspace(self.secret_data)
      error_message = "${each.key} 의 판 ${each.value} 이 비었거나 앞뒤에 공백·줄바꿈이 있습니다. 새 판을 넣고 번호를 올리세요."
    }
  }
}

import {
  for_each = local.secret_env_ids
  to       = vercel_project_environment_variable.secret[each.key]
  id       = "${var.vercel_team_id}/${var.vercel_project_id}/${each.value}"
}

resource "vercel_project_environment_variable" "secret" {
  for_each         = local.secret_versions
  project_id       = vercel_project.this.id
  key              = each.key
  value_wo         = ephemeral.google_secret_manager_secret_version.vercel_production[each.key].secret_data
  value_wo_version = each.value
  sensitive        = true
  target           = ["production"]

  lifecycle {
    prevent_destroy = true
  }
}

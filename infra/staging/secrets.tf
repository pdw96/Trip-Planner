# 시험 서버 비밀 7개(#300). 여섯은 Secret Manager(../secrets.tf 의 보관함)에서 읽고, BETTER_AUTH_SECRET 은 여기서 만든다.
# 값은 ephemeral·쓰기 전용이라 상태·plan 에 남지 않는다.
# 바꿀 때: 보관함에 새 판을 넣고 아래 번호를 올려 적용한다(../README.md '비밀 바꾸기').
locals {
  # 비밀 이름 → 보관함의 판 번호. 'latest' 를 쓰지 않는다: 번호가 바뀐 줄만 Vercel 로 간다.
  secret_versions = {
    DATA_GO_KR_SERVICE_KEY     = 1
    GOOGLE_MAPS_SERVER_KEY     = 1
    KAKAO_REST_API_KEY         = 1
    NAVER_SEARCH_CLIENT_ID     = 1
    NAVER_SEARCH_CLIENT_SECRET = 1
    STAGING_LOGIN_PASSWORD     = 1
  }

  # 시험 서버만의 값. 나머지 넷은 프로덕션과 같은 값이라 프로덕션 보관함을 함께 읽는다.
  # 그 넷의 번호는 ../vercel/secrets.tf 와 같아야 한다(.github/scripts/terraform-code.test.mjs 가 본다).
  staging_only_secrets = ["GOOGLE_MAPS_SERVER_KEY", "STAGING_LOGIN_PASSWORD"]

  # 올리면 BETTER_AUTH_SECRET 을 새로 만들어 보낸다(시험 계정이 로그아웃된다).
  better_auth_secret_version = 1
}

ephemeral "google_secret_manager_secret_version" "secret" {
  for_each = local.secret_versions
  secret   = "${contains(local.staging_only_secrets, each.key) ? "vercel-staging" : "vercel-production"}-${each.key}"
  version  = tostring(each.value)

  lifecycle {
    postcondition {
      condition     = length(self.secret_data) > 0 && self.secret_data == trimspace(self.secret_data)
      error_message = "${each.key} 의 판 ${each.value} 이 비었거나 앞뒤에 공백·줄바꿈이 있습니다. 새 판을 넣고 번호를 올리세요."
    }
    postcondition {
      condition     = each.key != "STAGING_LOGIN_PASSWORD" || length(self.secret_data) >= 32
      error_message = "시험 비밀번호는 32자 이상이어야 합니다(짧으면 앱이 시험 계정 로그인을 열지 않습니다)."
    }
  }
}

# 시험 전용 BETTER_AUTH_SECRET. 실행마다 새 값이 나오지만 Vercel 로는 번호가 바뀔 때만 보낸다(value_wo_version).
ephemeral "random_password" "better_auth_secret" {
  length  = 48
  special = false
}

resource "vercel_project_environment_variable" "secret" {
  for_each   = merge(local.secret_versions, { BETTER_AUTH_SECRET = local.better_auth_secret_version })
  project_id = var.vercel_project_id
  key        = each.key
  value_wo = (
    each.key == "BETTER_AUTH_SECRET"
    ? ephemeral.random_password.better_auth_secret.result
    : ephemeral.google_secret_manager_secret_version.secret[each.key].secret_data
  )
  value_wo_version       = each.value
  sensitive              = true
  custom_environment_ids = [vercel_custom_environment.staging.id]
  comment                = "시험 서버(#292, infra/staging). 값은 Terraform 상태에 없다"
}

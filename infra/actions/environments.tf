locals {
  repository          = "Trip-Planner"
  repository_id       = "1459232299"
  repository_owner_id = "222007398"
  workflow            = "pdw96/Trip-Planner/.github/workflows/terraform.yml"

  # 루트 → 돌 수 있는 브랜치와 읽는 보관함. 보관함 이름은 ../vercel/secrets.tf·../staging/secrets.tf 와 같아야 한다
  # (.github/scripts/terraform-code.test.mjs 가 본다).
  roots = {
    vercel = {
      branch = "main"
      secrets = [
        "vercel-production-BETTER_AUTH_SECRET",
        "vercel-production-CRON_SECRET",
        "vercel-production-DATA_GO_KR_SERVICE_KEY",
        "vercel-production-GOOGLE_CLIENT_ID",
        "vercel-production-GOOGLE_CLIENT_SECRET",
        "vercel-production-GOOGLE_MAPS_SERVER_KEY",
        "vercel-production-KAKAO_REST_API_KEY",
        "vercel-production-NAVER_SEARCH_CLIENT_ID",
        "vercel-production-NAVER_SEARCH_CLIENT_SECRET",
        "vercel-production-OPERATOR_EMAIL",
        "vercel-production-STATS_API_KEY",
      ]
    }
    staging = {
      branch = "dev"
      secrets = [
        "vercel-production-DATA_GO_KR_SERVICE_KEY",
        "vercel-production-KAKAO_REST_API_KEY",
        "vercel-production-NAVER_SEARCH_CLIENT_ID",
        "vercel-production-NAVER_SEARCH_CLIENT_SECRET",
        "vercel-staging-GOOGLE_MAPS_SERVER_KEY",
        "vercel-staging-STAGING_LOGIN_PASSWORD",
      ]
    }
  }

  # 신원 넷: vercel-plan, vercel-apply, staging-plan, staging-apply.
  identities = {
    for pair in setproduct(keys(local.roots), ["plan", "apply"]) :
    "${pair[0]}-${pair[1]}" => {
      root   = pair[0]
      phase  = pair[1]
      branch = local.roots[pair[0]].branch
    }
  }
}

# 승인 규칙. 사용자가 눌러야 작업이 시작되고, 그 작업만 아래 신원을 빌린다.
# 자기 승인 금지는 끈다: 실행이 사용자 계정으로 기록돼, 켜면 승인할 사람이 없다.
resource "github_repository_environment" "terraform" {
  for_each            = local.identities
  repository          = local.repository
  environment         = "terraform-${each.key}"
  can_admins_bypass   = false
  prevent_self_review = false

  reviewers {
    users = [tonumber(local.repository_owner_id)]
  }

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "terraform" {
  for_each       = local.identities
  repository     = local.repository
  environment    = github_repository_environment.terraform[each.key].environment
  branch_pattern = each.value.branch
}

# 워크플로가 연결에 쓰는 이름들. 비밀이 아니지만(이것만으로는 아무것도 열 수 없다) 공개 기록에서 가려지게 시크릿 칸에 둔다.
resource "github_actions_secret" "connection" {
  for_each = {
    GCP_WIF_PROVIDER = google_iam_workload_identity_pool_provider.terraform.name
    GCP_PROJECT_ID   = var.project_id
    TF_STATE_BUCKET  = var.state_bucket
  }
  repository  = local.repository
  secret_name = each.key
  value       = each.value
}

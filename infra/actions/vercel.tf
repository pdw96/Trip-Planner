# GitHub Actions 의 Vercel 권한. 작업의 증명서를 10분짜리 토큰으로 바꿔 준다. 저장된 토큰은 없다.
# 정책은 Vercel CLI 명령으로 고르고, 실제 권한(permissions)은 Vercel 이 명령에서 끌어낸다. 고른 명령보다 넓을 수 있어 쓰기 권한은 아래 postcondition 으로 본다.
# 알림(모니터)을 고치는 권한은 없다. 모니터는 운영자가 Cloud Shell 에서 적용한다.
locals {
  vercel_policies = {
    vercel-plan = {
      commands = ["env ls (production)", "firewall alerts list", "project inspect", "teams list"]
      writes   = []
    }
    vercel-apply = {
      commands = [
        "env add (production)", "env ls (production)", "env update (production)",
        "firewall alerts list", "project add", "project inspect", "teams list",
      ]
      # Vercel 은 프로덕션 환경 변수를 고치는 명령(add·update·rm) 모두에 non-production 쓰기를 함께 준다(2026-12-22 화면 확인). 명령을 바꿔서는 뺄 수 없어 받아들인다(설계 §5.3).
      writes = ["read-write:project", "read-write:project-env-vars-non-production", "read-write:project-env-vars-production"]
    }
    staging-plan = {
      commands = ["env ls (non-production)", "project inspect", "teams list"]
      writes   = []
    }
    # 프로젝트 설정·프로덕션 환경 변수 쓰기를 주지 않는다: 시험 쪽 열쇠로 프로덕션을 바꿀 수 없다. 여기에 쓰기가 늘면 받아들이지 않는다.
    staging-apply = {
      commands = ["env add (non-production)", "env ls (non-production)", "env update (non-production)", "project inspect", "teams list"]
      writes   = ["read-write:project-env-vars-non-production"]
    }
  }
}

resource "vercel_oidc_federation_policy" "terraform" {
  for_each   = local.identities
  name       = "terraform-${each.key}"
  client     = "vercel"
  issuer_url = "https://token.actions.githubusercontent.com"

  claims = [
    for name, value in {
      aud                 = "https://github.com/pdw96"
      environment         = "terraform-${each.key}"
      ref                 = "refs/heads/${each.value.branch}"
      repository_id       = local.repository_id
      repository_owner_id = local.repository_owner_id
      workflow_ref        = "${local.workflow}@refs/heads/${each.value.branch}"
    } : { name = name, values = [{ value = value, wildcards = false }] }
  ]

  commands = local.vercel_policies[each.key].commands

  resources = {
    project_ids = [var.vercel_project_id]
  }

  lifecycle {
    postcondition {
      condition = (
        toset([for p in self.permissions : p if !startswith(p, "read:")]) ==
        toset(local.vercel_policies[each.key].writes)
      )
      error_message = "정책 terraform-${each.key} 의 쓰기 권한이 정한 것과 다릅니다: ${join(", ", self.permissions)}. TERRAFORM_ACTIONS 를 켜지 말고 세션에 알려 주세요."
    }
  }

  # 승인 규칙이 먼저 있어야 권한을 준다.
  depends_on = [
    github_repository_environment.terraform,
    github_repository_environment_deployment_policy.terraform,
  ]
}

# 정책마다 실제로 열린 권한. 비밀이 아니다. 처음 적용한 뒤 세션이 설계 §5.3 과 견준다.
output "vercel_permissions" {
  value = { for key, policy in vercel_oidc_federation_policy.terraform : key => sort(policy.permissions) }
}

# human-gate 의 승인 버튼과 전용 앱 열쇠(#203, 설계 docs/superpowers/specs/2026-12-22-human-gate-approval-design.md §5.4).
# 둘 다 브랜치 dev 만 허용한다: pull_request_target 은 기본 브랜치(dev)의 워크플로로 돌고 GITHUB_REF 도 dev 다.
# 작업 브랜치의 워크플로가 이 이름을 적어도 규칙이 거절한다. 브랜치 제한을 풀거나 승인자를 빼는 PR 은 리뷰에서 막는다.

# 사용자가 눌러야 시작되는 작업(approve). 승인자 번호는 .github/scripts/human-gate-app.mjs 의 APPROVER_ID 와 같다(시험이 본다).
# 자기 승인 금지는 끈다: 실행이 사용자 계정으로 기록돼, 켜면 승인할 사람이 없다.
resource "github_repository_environment" "human_approval" {
  repository          = github_repository.this.name
  environment         = "human-approval"
  can_admins_bypass   = false
  prevent_self_review = false

  reviewers {
    users = [222007398]
  }

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "human_approval" {
  repository     = github_repository.this.name
  environment    = github_repository_environment.human_approval.environment
  branch_pattern = "dev"
}

# 전용 앱의 열쇠(시크릿 HUMAN_GATE_APP_KEY)와 Client ID(변수 HUMAN_GATE_APP_CLIENT_ID)를 담는다.
# 값은 사용자가 화면에서 넣는다. Terraform 으로 넣으면 상태 파일에 남는다.
resource "github_repository_environment" "human_gate_app" {
  repository        = github_repository.this.name
  environment       = "human-gate-app"
  can_admins_bypass = false

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "human_gate_app" {
  repository     = github_repository.this.name
  environment    = github_repository_environment.human_gate_app.environment
  branch_pattern = "dev"
}

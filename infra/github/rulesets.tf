# 브랜치 규칙(설계 §5.1·§6.3). 우회 주체(bypass_actors)는 두지 않는다. 게이트가 고장 나면 사람이 콘솔에서 규칙을 잠시 끈다(../README.md 비상 절차).
# 필수 검사의 integration_id 는 그 신호를 보낼 수 있는 앱이다. 15368 = GitHub Actions(check).
# 사람 승인(human-gate/main·human-gate/dev)은 전용 앱이 보낸 것만 인정한다(#203). Actions 의 신호는 저장소에 쓸 수 있으면
# 누구나 흉내 낼 수 있지만, 전용 앱의 열쇠는 dev 의 워크플로만 읽는다(environments.tf).
# 설계: docs/superpowers/specs/2026-12-22-human-gate-approval-design.md

locals {
  # 전용 GitHub 앱 trip-planner-human-gate 의 App ID(비밀 아님).
  human_gate_app_id = 6358442
}

import {
  to = github_repository_ruleset.main
  id = "${var.repository}:27488852"
}

# main = 프로덕션. 들어오는 길은 출시 PR(dev→main)과 급한 수정 PR 뿐이고, 늘 사람 승인이 필요하다(human-gate/main).
# 바꾸는 것 둘: 조건을 ~DEFAULT_BRANCH 에서 refs/heads/main 으로(기본 브랜치가 dev 로 바뀌어도 main 을 지킨다),
# 병합 방법을 merge 만으로(지금 merge·squash·rebase). 나머지 칸은 지금 값 그대로.
# 지금 규칙의 require_extra_approval_for_unattributed_changes(true)는 provider 에 칸이 없어 적지 못한다.
resource "github_repository_ruleset" "main" {
  name        = "main"
  repository  = github_repository.this.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/heads/main"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = false
      require_code_owner_review         = false
      require_last_push_approval        = false
      required_review_thread_resolution = false
      allowed_merge_methods             = ["merge"]
    }

    required_status_checks {
      strict_required_status_checks_policy = false
      do_not_enforce_on_create             = false

      required_check {
        context        = "check"
        integration_id = 15368
      }
      required_check {
        context        = "human-gate/main"
        integration_id = local.human_gate_app_id
      }
    }
  }
}

# dev = 시험 서버. 기능 PR 은 squash, 되합치기(main→dev)는 merge.
# human-gate/dev 는 통제면(목록은 .github/scripts/human-gate.mjs 의 isControlPlane)을 건드린 PR 에만 사람 승인을 요구한다.
resource "github_repository_ruleset" "dev" {
  name        = "dev"
  repository  = github_repository.this.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/heads/dev"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = false
      require_code_owner_review         = false
      require_last_push_approval        = false
      required_review_thread_resolution = false
      allowed_merge_methods             = ["squash", "merge"]
    }

    required_status_checks {
      # PR 이 dev 의 최신을 담아야 머지된다(#203). 뒤처진 PR 은 머지 결과가 human-gate 가 판정한 변경과 다를 수 있다:
      # 판정은 갈라진 지점부터의 변경을 보는데, 그 지점이 옛 커밋이면 이름 바꾸기나 엇갈린 병합으로 통제면 변경을 숨길 수 있다.
      strict_required_status_checks_policy = true
      do_not_enforce_on_create             = false

      required_check {
        context        = "check"
        integration_id = 15368
      }
      required_check {
        context        = "human-gate/dev"
        integration_id = local.human_gate_app_id
      }
    }
  }

  # 브랜치를 먼저 만든다. 규칙이 먼저 있으면 필수 검사(do_not_enforce_on_create = false)가 브랜치 만들기를 막을 수 있다.
  depends_on = [github_branch.dev]
}

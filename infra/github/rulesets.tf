# 브랜치 규칙(설계 §5.1·§6.3). 우회 주체(bypass_actors)는 두지 않는다. 게이트가 고장 나면 사람이 콘솔에서 규칙을 잠시 끈다(../README.md 비상 절차).
# 필수 검사 integration_id 15368 = GitHub Actions(지금 main 규칙 그대로).

import {
  to = github_repository_ruleset.main
  id = "${var.repository}:27488852"
}

# main = 프로덕션. 들어오는 길은 출시 PR(dev→main)과 급한 수정 PR 뿐이고, 늘 human-approved 가 필요하다(human-gate).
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
        context        = "human-gate"
        integration_id = 15368
      }
    }
  }
}

# dev = 시험 서버. 기능 PR 은 squash, 되합치기(main→dev)는 merge.
# human-gate 는 dev 로 가는 PR 에서 통제면(.github/·.claude/·CLAUDE.md·AGENTS.md·.mcp.json)만 human-approved 를 요구한다.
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
        context        = "human-gate"
        integration_id = 15368
      }
    }
  }

  # 브랜치를 먼저 만든다. 규칙이 먼저 있으면 필수 검사(do_not_enforce_on_create = false)가 브랜치 만들기를 막을 수 있다.
  depends_on = [github_branch.dev]
}

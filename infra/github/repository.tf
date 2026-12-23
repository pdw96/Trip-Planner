# 이미 있는 저장소·라벨은 가져온다(import). 가져온 뒤 plan 에서 아래에 적은 바꿈 말고는 바뀌는 칸이 없어야 한다(../README.md).
import {
  to = github_repository.this
  id = var.repository
}

import {
  to = github_issue_label.human_approved
  id = "${var.repository}:human-approved"
}

# 값은 2026-12-21 `gh api repos/pdw96/trip-planner` 그대로. 바꾸는 것은 allow_merge_commit 하나:
# 출시 PR(dev→main)·되합치기는 일반 merge 로 한다(squash 하면 dev 와 main 의 역사가 갈라져 다음 출시 PR 이 충돌한다).
# 폐기 예정 칸(private·default_branch·has_downloads·vulnerability_alerts)은 적지 않는다. 기본 브랜치는 github_branch_default 가 정한다.
resource "github_repository" "this" {
  name         = var.repository
  homepage_url = "https://trip-planner-beta-pink.vercel.app"
  visibility   = "public"

  has_issues      = true
  has_projects    = true
  has_wiki        = true
  has_discussions = false
  is_template     = false
  archived        = false

  allow_merge_commit          = true
  allow_squash_merge          = true
  allow_rebase_merge          = false
  allow_auto_merge            = true
  allow_update_branch         = false
  delete_branch_on_merge      = true
  squash_merge_commit_title   = "COMMIT_OR_PR_TITLE"
  squash_merge_commit_message = "COMMIT_MESSAGES"
  merge_commit_title          = "MERGE_MESSAGE"
  merge_commit_message        = "PR_TITLE"
  web_commit_signoff_required = false

  # 공개 저장소라 advanced_security 는 적을 수 없다(provider 문서).
  # secret_scanning_non_provider_patterns 는 적지 않는다: provider 가 읽어 오지 않아 plan 마다 update 로 남았다(2026-12-21).
  security_and_analysis {
    secret_scanning {
      status = "enabled"
    }
    secret_scanning_push_protection {
      status = "enabled"
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# 옛 사람 확인 라벨(#203 전). 지금은 승인 버튼이 대신한다(environments.tf). 지난 PR 의 승인 흔적이 남도록 지우지 않는다.
resource "github_issue_label" "human_approved" {
  repository  = github_repository.this.name
  name        = "human-approved"
  color       = "adc5d2"
  description = "옛 승인 방식(#203 전). 쓰지 않음"
}

# 기본 브랜치이자 시험 서버가 따라가는 브랜치. 기능 PR·Dependabot 이 여기로 간다.
resource "github_branch" "dev" {
  repository    = github_repository.this.name
  branch        = "dev"
  source_branch = "main"
}

# 기본 브랜치를 dev 로. 규칙 둘(main 조건을 refs/heads/main 으로 바꾼 것, dev 규칙)이 먼저 적용된 뒤에 바꾼다:
# 기본 브랜치가 먼저 바뀌면 그사이 main 이 보호 없이 남는다(옛 main 규칙은 ~DEFAULT_BRANCH 에 걸려 있었다).
resource "github_branch_default" "this" {
  repository = github_repository.this.name
  branch     = github_branch.dev.branch

  depends_on = [
    github_repository_ruleset.main,
    github_repository_ruleset.dev,
  ]
}

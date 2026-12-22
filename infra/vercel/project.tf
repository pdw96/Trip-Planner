# Vercel 프로젝트 설정. 2026-12-22 에 읽은 프로덕션 값 그대로다(plan 바뀜 0).
# 칸을 빼면 provider 가 그 설정을 지우려 할 수 있다(예: git_repository 를 빼면 Git 연결이 끊긴다). 바꿀 때는 plan 을 본다.
import {
  to = vercel_project.this
  id = "${var.vercel_team_id}/${var.vercel_project_id}"
}

resource "vercel_project" "this" {
  name         = "trip-planner"
  framework    = var.framework
  node_version = "26.x"
  # build_command 는 적지 않는다: 덮어쓰면 package.json 의 vercel-build(마이그레이션)가 돌지 않는다.

  git_repository = {
    type              = "github"
    repo              = "pdw96/Trip-Planner"
    production_branch = "main"
  }
  git_comments = {
    on_commit       = false
    on_pull_request = true
  }
  git_provider_options = {
    create_deployments         = false
    repository_dispatch_events = false
  }
  git_fork_protection = true
  git_lfs             = false

  # 로그인 보호: 프로덕션 도메인만 열려 있다. 별도 자원으로 나누면 프로젝트에 바뀜이 생겨 여기에 둔다.
  vercel_authentication = {
    deployment_type = "standard_protection_new"
  }
  manage_deployment_protection = true
  manage_passport              = true
  manage_trusted_sources       = true
  passport = {
    enabled = false
  }

  # GCP WIF 의 issuer(https://oidc.vercel.com/<팀>)가 이 방식에 기댄다(infra/iam.tf). 바꾸면 DB 연결이 끊긴다.
  oidc_token_config = {
    issuer_mode = "team"
  }

  resource_config = {
    fluid                    = true
    function_default_regions = var.function_default_regions
  }

  auto_assign_custom_domains                        = true
  automatically_expose_system_environment_variables = true
  build_machine_type                                = "elastic"
  customer_success_code_visibility                  = false
  directory_listing                                 = false
  enable_affected_projects_deployments              = true
  on_demand_concurrent_builds                       = true
  preview_deployments_disabled                      = false
  prioritise_production_builds                      = true
  protected_sourcemaps                              = true
  skew_protection                                   = "12 hours"

  lifecycle {
    prevent_destroy = true
  }
}

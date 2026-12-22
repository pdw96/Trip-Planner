# 값은 terraform.tfvars(커밋하지 않음)에 둔다. 비밀은 없다.

variable "project_id" {
  type        = string
  description = "DB 프로젝트 ID(infra/ 의 project_id)"
}

variable "maps_project_id" {
  type        = string
  description = "지도 프로젝트 ID(Google 지도 키가 있는 곳)"
}

variable "state_bucket" {
  type        = string
  description = "Terraform 상태 버킷 이름(backend.hcl 의 bucket). 균일한 버킷 수준 접근이어야 한다(조건부 권한)"
}

variable "vercel_team_id" {
  type        = string
  description = "Vercel 팀 ID(team_...)"
}

variable "vercel_project_id" {
  type        = string
  description = "Vercel 프로젝트 ID(prj_...)"
}

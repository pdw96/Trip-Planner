# 프로덕션을 가리키는 값은 terraform.tfvars(커밋하지 않음)에 둔다. 저장소에는 terraform.tfvars.example 만.

variable "project_id" {
  type        = string
  description = "GCP 프로젝트 ID"
}

variable "billing_account" {
  type        = string
  description = "크레딧이 들어가는 결제 계정 ID(XXXXXX-XXXXXX-XXXXXX)"
}

variable "region" {
  type    = string
  default = "asia-northeast3"
}

variable "instance_name" {
  type    = string
  default = "trip-planner"
}

variable "database_version" {
  type        = string
  default     = "POSTGRES_18"
  description = "Neon 과 같은 메이저 버전"
}

variable "tier" {
  type        = string
  default     = "db-f1-micro"
  description = "가장 작은 공유 코어(설계 §8-1)"
}

variable "database_name" {
  type    = string
  default = "trip_planner"
}

variable "operator_email" {
  type        = string
  description = "운영자 Google 계정. IAM DB 사용자가 된다(pgAudit 로 기록되는 사람)"
}

variable "readonly_email" {
  type        = string
  default     = ""
  description = "세션용 읽기 전용 Google 계정(설계 §5.11). 비우면 만들지 않는다"
}

variable "readonly_mcp_deny" {
  type        = bool
  default     = false
  description = "읽기 전용 계정의 '읽기 전용이 아닌 MCP 도구' 호출 거부 정책. 속성 이름을 문서로 확인한 뒤 켠다(계획 Task 7)"
}

variable "vercel_team_slug" {
  type        = string
  description = "Vercel 팀 slug(OIDC issuer https://oidc.vercel.com/<slug>)"
}

variable "vercel_project_name" {
  type        = string
  description = "Vercel 프로젝트 이름(OIDC sub 의 project)"
}

variable "log_bucket_locked" {
  type        = bool
  default     = false
  description = "접속기록 버킷 잠금. 로그가 들어오는 것을 확인한 뒤 true 로 다시 적용한다. 되돌릴 수 없다"
}

variable "budget_amount_krw" {
  type        = number
  default     = 34000
  description = "크레딧 적용 전 금액 기준 월 예산(원). 약 $25 = 크레딧 $10(₩13,436) + 추가 상한 $15. 결제 계정 통화가 원화라 원으로 적는다"
  validation {
    condition     = var.budget_amount_krw == floor(var.budget_amount_krw) && var.budget_amount_krw > 0
    error_message = "budget_amount_krw 는 양의 정수여야 합니다(Billing Budgets 의 units 는 정수)."
  }
}

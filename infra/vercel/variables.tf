# 값은 terraform.tfvars(커밋하지 않음)에 둔다. 저장소에는 terraform.tfvars.example 만. 비밀 값은 적지 않는다.

variable "project_id" {
  type        = string
  description = "DB 프로젝트 ID(infra/ 의 project_id)"
}

variable "maps_project_id" {
  type        = string
  description = "지도 프로젝트 ID(infra/staging/ 의 maps_project_id)"
}

variable "region" {
  type    = string
  default = "asia-northeast3"
}

variable "instance_name" {
  type        = string
  default     = "trip-planner"
  description = "Cloud SQL 인스턴스 이름(infra/ 의 instance_name)"
}

variable "database_name" {
  type        = string
  default     = "trip_planner"
  description = "프로덕션 DB 이름(infra/ 의 database_name)"
}

variable "vercel_team_id" {
  type        = string
  description = "Vercel 팀 ID(team_...)"
}

variable "vercel_project_id" {
  type        = string
  description = "Vercel 프로젝트 ID(prj_...)"
}

variable "production_url" {
  type        = string
  default     = "https://trip-planner-beta-pink.vercel.app"
  description = "프로덕션 주소(끝에 / 없이). BETTER_AUTH_URL 과 지도 브라우저 키의 허용 주소"
}

variable "kakao_js_key" {
  type        = string
  description = "카카오 JavaScript 키(NEXT_PUBLIC_KAKAO_MAP_JS_KEY). 브라우저로 나가는 공개 값"
}

variable "google_maps_map_id" {
  type        = string
  description = "Google 지도 Map ID(NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID). 공개 값"
}

# 아래 둘은 바꾸려고 둔 변수가 아니다. project.tf 에 글자로 적으면 provider 가 validate 때 Vercel 의 목록을 받으러 나가
# CI 가 그 주소에 기대게 된다. 변수면 validate 때는 값을 몰라 건너뛰고 plan 때 검사한다.
variable "framework" {
  type    = string
  default = "nextjs"
}

variable "function_default_regions" {
  type        = set(string)
  default     = ["iad1"]
  description = "프로젝트 칸의 지금 값. 실제 함수 지역은 vercel.json 의 regions(icn1)가 정한다"
}

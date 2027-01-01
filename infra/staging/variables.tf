# 값은 terraform.tfvars(커밋하지 않음)에 둔다. 저장소에는 terraform.tfvars.example 만.
# 비밀 값은 변수로 받지 않는다: 보관함에서 읽는다(secrets.tf).

variable "project_id" {
  type        = string
  description = "DB 프로젝트 ID(프로덕션 Cloud SQL 인스턴스가 있는 곳, infra/ 의 project_id)"
}

variable "maps_project_id" {
  type        = string
  description = "지도 프로젝트 ID(Google 지도 키가 있는 곳). 시험 브라우저 키를 여기에 만든다"
}

variable "region" {
  type    = string
  default = "asia-northeast3"
}

variable "instance_name" {
  type        = string
  default     = "trip-planner"
  description = "프로덕션 Cloud SQL 인스턴스 이름(infra/ 의 instance_name). 시험 DB 를 이 안에 만든다"
}

variable "vercel_team_id" {
  type        = string
  description = "Vercel 팀 ID(team_...). provider 기본 팀"
}

variable "vercel_team_slug" {
  type        = string
  description = "Vercel 팀 slug(OIDC issuer https://oidc.vercel.com/<slug>, infra/ 와 같은 값)"
}

variable "vercel_project_id" {
  type        = string
  description = "Vercel 프로젝트 ID(prj_...). 이미 있는 프로젝트를 가리키기만 한다"
}

variable "vercel_project_name" {
  type        = string
  description = "Vercel 프로젝트 이름(OIDC sub 의 project, infra/ 와 같은 값)"
}

variable "staging_domain" {
  type        = string
  description = "시험 서버 고정 주소(예: trip-planner-staging.vercel.app). 지도 키 허용 주소·BETTER_AUTH_URL 도 이것으로"
}

variable "kakao_js_key" {
  type        = string
  description = "카카오 JavaScript 키(NEXT_PUBLIC_KAKAO_MAP_JS_KEY). 브라우저로 나가는 공개 값이라 비밀이 아니다"
}

variable "google_maps_map_id" {
  type        = string
  description = "Google 지도 Map ID(NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID). 공개 값"
}

# 신규 DB 준비와 권한 시험을 마친 뒤 staging.tfvars에만 지정한다.
variable "isolated_staging" {
  type = object({
    project_id     = string
    project_number = string
  })
  default = null
  validation {
    condition = var.isolated_staging == null ? true : (
      can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.isolated_staging.project_id)) &&
      can(regex("^[1-9][0-9]{5,19}$", var.isolated_staging.project_number)) &&
      !contains([var.project_id, var.maps_project_id], var.isolated_staging.project_id)
    )
    error_message = "독립 시험 DB의 프로젝트 ID와 번호를 확인하세요. 운영·지도 프로젝트는 사용할 수 없습니다."
  }
}

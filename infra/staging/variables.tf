# 값은 terraform.tfvars(커밋하지 않음)에 둔다. 저장소에는 terraform.tfvars.example 만.
# 비밀 값은 tfvars 에 적지 않는다: 아래 ephemeral 변수는 적용 때 TF_VAR_<이름> 환경 변수로 넣는다(../README.md).
# ephemeral 변수는 상태·plan 파일에 남지 않고, Vercel 쓰기 전용 인자(value_wo)로만 넘어간다.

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

variable "secrets_version" {
  type        = number
  default     = 1
  description = "비밀 환경 변수를 다시 보낼 때 1 올린다. 올리면 아래 비밀 값을 모두 다시 보내고 BETTER_AUTH_SECRET 도 새로 만든다(시험 계정이 로그아웃된다)"
}

# --- 비밀(ephemeral). 적용 때마다(plan·apply 모두) 넣는다. secrets_version 이 그대로면 Vercel 로 보내지 않는다. ---

variable "staging_login_password" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "STAGING_LOGIN_PASSWORD. 운영자가 정해 비밀번호 관리자에 둔다(32자 이상 무작위)"
  validation {
    condition     = length(var.staging_login_password) >= 32
    error_message = "시험 비밀번호는 32자 이상이어야 합니다(짧으면 앱이 시험 계정 로그인을 열지 않습니다)."
  }
}

variable "google_maps_server_key" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "GOOGLE_MAPS_SERVER_KEY. 지도 프로젝트에서 콘솔로 만든 시험 서버 키(Terraform 으로 만들면 키 값이 상태에 남는다)"
}

variable "kakao_rest_api_key" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "KAKAO_REST_API_KEY. 프로덕션과 같은 값"
}

variable "naver_search_client_id" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "NAVER_SEARCH_CLIENT_ID. 프로덕션과 같은 값"
}

variable "naver_search_client_secret" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "NAVER_SEARCH_CLIENT_SECRET. 프로덕션과 같은 값"
}

variable "data_go_kr_service_key" {
  type        = string
  ephemeral   = true
  sensitive   = true
  description = "DATA_GO_KR_SERVICE_KEY. 프로덕션과 같은 값"
}

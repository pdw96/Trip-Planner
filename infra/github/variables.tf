# 이 루트의 값은 모두 저장소에 적혀도 되는 공개 값이라 코드에 둔다. 변수는 저장소 이름 하나.

variable "repository" {
  type        = string
  default     = "Trip-Planner"
  description = "GitHub 저장소 이름(owner 는 versions.tf 의 pdw96)"
}

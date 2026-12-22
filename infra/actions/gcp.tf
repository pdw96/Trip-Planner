# GitHub Actions 의 GCP 신원. 키는 만들지 않고 작업의 짧은 증명서(OIDC)로만 빌린다.
# 주지 않는 것: DB 로그인, 로그, 회원 접속기록 버킷, 서비스 계정 가장, IAM 쓰기, 넓은 보기 역할(roles/viewer).

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  description               = "Terraform 워크플로만(#300)"
}

resource "google_iam_workload_identity_pool_provider" "terraform" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "terraform"
  display_name                       = "Trip-Planner terraform.yml"

  attribute_mapping = {
    "google.subject"        = "assertion.sub"
    "attribute.environment" = "assertion.environment"
  }

  # 이 저장소(번호)의 이 워크플로 파일이, 그 루트의 브랜치에서, 그 루트의 Environment 로 돌 때만.
  attribute_condition = join(" && ", [
    "assertion.repository_id == '${local.repository_id}'",
    "assertion.repository_owner_id == '${local.repository_owner_id}'",
    "(${join(" || ", [
      for root, r in local.roots :
      "(assertion.environment in ['terraform-${root}-plan', 'terraform-${root}-apply'] && assertion.ref == 'refs/heads/${r.branch}' && assertion.workflow_ref == '${local.workflow}@refs/heads/${r.branch}')"
    ])})",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "terraform" {
  for_each     = local.identities
  account_id   = "terraform-${each.key}"
  display_name = "Terraform ${each.key} (GitHub Actions)"
}

# 승인 규칙이 먼저 있어야 빌려준다.
resource "google_service_account_iam_member" "wif" {
  for_each           = local.identities
  service_account_id = google_service_account.terraform[each.key].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.environment/terraform-${each.key}"

  depends_on = [
    github_repository_environment.terraform,
    github_repository_environment_deployment_policy.terraform,
  ]
}

# --- DB 프로젝트: 자기 루트가 가리키는 설정만 읽는다. plan·apply 가 같다(쓰기 없음). ---

locals {
  settings_permissions = {
    vercel = [
      "cloudsql.instances.get",
      "iam.serviceAccounts.get",
      "serviceusage.services.use",
    ]
    staging = [
      "cloudsql.databases.get",
      "cloudsql.instances.get",
      "cloudsql.users.list",
      "iam.serviceAccounts.get",
      "iam.serviceAccounts.getIamPolicy",
      "resourcemanager.projects.getIamPolicy",
      "serviceusage.services.use",
    ]
  }
}

resource "google_project_iam_custom_role" "settings" {
  for_each    = local.settings_permissions
  role_id     = "terraformSettings${title(each.key)}"
  title       = "Terraform ${each.key} settings reader"
  description = "infra/${each.key} 의 plan 이 읽는 설정만(#300). 데이터·로그·비밀은 못 읽는다."
  permissions = each.value
}

resource "google_project_iam_member" "settings" {
  for_each = local.identities
  project  = var.project_id
  role     = google_project_iam_custom_role.settings[each.value.root].name
  member   = google_service_account.terraform[each.key].member
}

# WIF 풀·provider 설정 읽기. 그 권한은 이름이 달라(iam.googleapis.com/…) 사용자 정의 역할 대신 읽기 전용 기본 역할을 쓴다.
resource "google_project_iam_member" "wif_viewer" {
  for_each = local.identities
  project  = var.project_id
  role     = "roles/iam.workloadIdentityPoolViewer"
  member   = google_service_account.terraform[each.key].member
}

# --- 보관함: 자기 루트의 비밀만, 비밀마다 따로. provider 가 판 정보(get)를 먼저 읽어 secretAccessor 로는 모자란다. ---

resource "google_project_iam_custom_role" "secret_reader" {
  role_id     = "terraformSecretReader"
  title       = "Terraform secret version reader"
  description = "비밀 하나의 판을 읽는다(#300). 비밀마다 준다."
  permissions = [
    "secretmanager.versions.access",
    "secretmanager.versions.get",
  ]
}

resource "google_secret_manager_secret_iam_member" "reader" {
  for_each = merge([
    for key, identity in local.identities : {
      for secret in local.roots[identity.root].secrets :
      "${key}/${secret}" => { identity = key, secret = secret }
    }
  ]...)
  project   = var.project_id
  secret_id = each.value.secret
  role      = google_project_iam_custom_role.secret_reader.name
  member    = google_service_account.terraform[each.value.identity].member
}

# --- 지도 프로젝트: 키 읽기, apply 는 고치기도. 키마다 나눌 수 있는지 확인하지 못했다(설계 §6). ---

resource "google_project_iam_custom_role" "maps_keys" {
  for_each = {
    plan = [
      "apikeys.keys.get",
      "apikeys.keys.getKeyString",
      "serviceusage.services.use",
    ]
    apply = [
      "apikeys.keys.get",
      "apikeys.keys.getKeyString",
      "apikeys.keys.update",
      "serviceusage.operations.get",
      "serviceusage.services.use",
    ]
  }
  project     = var.maps_project_id
  role_id     = "terraformMapsKeys${title(each.key)}"
  title       = "Terraform maps keys ${each.key}"
  description = "지도 브라우저 키 설정(#300)"
  permissions = each.value
}

resource "google_project_iam_member" "maps_keys" {
  for_each = local.identities
  project  = var.maps_project_id
  role     = google_project_iam_custom_role.maps_keys[each.value.phase].name
  member   = google_service_account.terraform[each.key].member
}

# --- 상태 버킷: 자기 루트의 앞부분만. ---

locals {
  bucket_objects = "projects/_/buckets/${var.state_bucket}/objects"

  # 신원마다 (역할, 이름 앞부분). 상태(<루트>/)는 apply 만 쓰고, plan 파일(plans/<루트>/)은 plan 만 만든다.
  bucket_grants = merge([
    for key, i in local.identities : {
      "${key}/state" = {
        identity = key
        role     = i.phase == "apply" ? "roles/storage.objectUser" : "roles/storage.objectViewer"
        prefix   = "${i.root}/"
      }
      "${key}/vars" = {
        identity = key
        role     = "roles/storage.objectViewer"
        prefix   = "vars/${i.root}.tfvars"
      }
      "${key}/plans" = {
        identity = key
        role     = i.phase == "apply" ? "roles/storage.objectViewer" : "roles/storage.objectCreator"
        prefix   = "plans/${i.root}/"
      }
    }
  ]...)
}

resource "google_storage_bucket_iam_member" "objects" {
  for_each = local.bucket_grants
  bucket   = var.state_bucket
  role     = each.value.role
  member   = google_service_account.terraform[each.value.identity].member

  condition {
    title      = "terraform ${each.key}"
    expression = "resource.name.startsWith('${local.bucket_objects}/${each.value.prefix}')"
  }
}

# terraform init 이 객체 목록을 읽는다. 목록에는 앞부분 조건이 걸리지 않아 이름 목록만 버킷 전체에 준다(내용은 못 읽는다).
resource "google_storage_bucket_iam_member" "list" {
  for_each = local.identities
  bucket   = var.state_bucket
  role     = "roles/storage.legacyBucketReader"
  member   = google_service_account.terraform[each.key].member
}

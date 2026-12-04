# 회원 접속기록 버킷(#164). 앱이 회원 접속기록(회원 번호·IP·시각, 대체로 10분에 한 줄)과 탈퇴 회원 이메일을
# 객체로 쓰고 93일 뒤 지운다. 설계 §5.5.
# 앱은 쓰기만 한다(objectCreator). 읽기·삭제·덮어쓰기 권한이 없어, 앱이 뚫려도 기록을 읽거나 고치지 못한다.
# 읽기는 프로젝트 소유자만(아래 버킷 IAM 정책). 프로젝트 뷰어·편집자는 이 버킷을 읽지 못한다.
# 운영자의 읽기는 project.tf 의 Storage DATA_READ 감사로 남아 access-log 버킷(logging.tf)으로 간다.
resource "google_storage_bucket" "member_access" {
  name          = "${var.project_id}-member-access"
  location      = var.region
  storage_class = "STANDARD"

  # 객체별 ACL 과 공개 접근을 끈다. 접근은 버킷 IAM 하나로만 정한다.
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  # 93일 동안은 지우거나 덮어쓸 수 없다. 잠그지 않는다(is_locked = false): 잠그면 되돌릴 수 없고 이 기간을 줄일 수 없다.
  # 잠글지는 기록이 들어오는 것을 확인한 뒤 따로 정한다.
  retention_policy {
    retention_period = 93 * 86400
    is_locked        = false
  }

  # 보관 기간이 끝난 객체는 93일 뒤 자동으로 지운다.
  lifecycle_rule {
    condition {
      age = 93
    }
    action {
      type = "Delete"
    }
  }

  # 소프트 삭제(기본 7일)를 끈다. 지운 기록이 기간을 넘겨 남지 않게 한다.
  soft_delete_policy {
    retention_duration_seconds = 0
  }

  versioning {
    enabled = false
  }

  # 기록이 든 버킷은 실수로 지워지지 않게 한다. PREVENT 는 빈 버킷의 destroy·교체도 막고,
  # force_destroy = false 는 객체가 든 버킷 삭제를 막는다(logging.tf 의 기록 버킷과 같은 방식).
  deletion_policy = "PREVENT"
  force_destroy   = false

  depends_on = [google_project_service.apis]
}

# 버킷 IAM 정책 전체를 여기서 정한다(authoritative). 앱 서비스 계정은 객체 만들기만, 읽기는 프로젝트 소유자(운영자)만.
# 균일한 버킷 수준 액세스로 새 버킷을 만들면 Google 이 편의 값(convenience values)을 붙여 프로젝트 뷰어·편집자도
# 이 버킷을 읽게 된다("Principals granted roles/viewer gain the roles/storage.legacyBucketReader and
# roles/storage.legacyObjectReader roles for the bucket", 편집자는 legacyBucketOwner·legacyObjectOwner.
# 출처: Cloud Storage 문서 'IAM roles for Cloud Storage' → Modifiable behavior. 같은 곳에 "you can later edit your
# bucket IAM policies ... to remove or change the access"). 이 정책은 projectEditor·projectViewer 항목을 지운다.
# 콘솔에서 이 버킷에 역할을 손으로 더하면 다음 apply 가 되돌린다. 바꿀 것은 여기서 고친다.
data "google_iam_policy" "member_access" {
  binding {
    role    = "roles/storage.objectCreator"
    members = ["serviceAccount:${google_service_account.app.email}"]
  }

  # 프로젝트 소유자에게 Google 기본값과 같은 소유자 역할을 남긴다(운영자가 읽고 버킷 설정을 바꾼다).
  binding {
    role    = "roles/storage.legacyBucketOwner"
    members = ["projectOwner:${var.project_id}"]
  }

  binding {
    role    = "roles/storage.legacyObjectOwner"
    members = ["projectOwner:${var.project_id}"]
  }
}

resource "google_storage_bucket_iam_policy" "member_access" {
  bucket      = google_storage_bucket.member_access.name
  policy_data = data.google_iam_policy.member_access.policy_data
}

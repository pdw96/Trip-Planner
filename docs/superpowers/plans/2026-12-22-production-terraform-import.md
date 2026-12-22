# 프로덕션 설정 Terraform 가져오기 구현 계획 (#299)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 프로덕션 Vercel 설정·환경 변수 22개·알림 모니터·지도 브라우저 키를 Terraform 으로 관리하고, 비밀의 원본을 Secret Manager 에 둔다.

**Architecture:** 새 루트 `infra/vercel/` 이 이미 있는 자원을 `import` 블록으로 가져온다. 비밀은 `infra/` 가 만든 빈 보관함에 운영자가 넣고, `infra/vercel/` 이 ephemeral 로 읽어 `value_wo` 로 보낸다.

**Tech Stack:** Terraform 1.17.3(최소 1.11), `vercel/vercel` 5.33.3, `hashicorp/google` 8.12.0.

**Spec:** `docs/superpowers/specs/2026-12-22-production-terraform-import-design.md`(사용자 승인 2026-12-22)

## Global Constraints

- 비밀 값은 상태·plan·저장소·세션에 남기지 않는다. GCP 프로젝트 ID·Vercel 팀/프로젝트 ID 는 저장소에 적지 않고 `terraform.tfvars` 로 받는다.
- 적용 조건: `create`·`delete`·`replace` 가 하나도 없다(2단계 `infra/` 의 보관함 만들기만 예외).
- 프로덕션 적용은 2027-01-03 이후. 그 전에는 읽기와 코드까지만.
- `framework` 는 변수로 받는다(글자로 적으면 `validate` 가 외부 주소를 부른다).
- 모든 가져온 자원에 `prevent_destroy`.

## Review Focus

- 환경 변수 id 를 다른 이름의 줄에 잘못 짝지음 → `key` 가 바뀌는 plan 이 나와야 하고, 적용 조건에서 멈춘다. (Task 2 Step 4)
- 시험 서버(`staging`) 줄을 프로덕션으로 잘못 가져옴 → `target`·`custom_environment_ids` 가 바뀌는 plan 이 나온다. (Task 2 Step 4)
- 프로젝트의 어떤 칸을 빠뜨려 `null` 로 바뀜(Git 연결 등) → 프로젝트는 바뀜 0 이어야 한다. (Task 2 Step 4)
- 보관함 값 끝에 줄바꿈이 붙음 → 넣는 명령이 줄바꿈을 붙이지 않고, 길이를 확인한다. (Task 5)
- 판 번호를 올리지 않고 보관함만 바꿈 → Vercel 은 그대로다. README 에 적는다. (Task 4)

## 1단계 — 비밀 아닌 것 (PR #307)

### Task 1: 지금 설정 읽기 (운영자)

- [x] 운영자가 Vercel 팀 토큰(1일)을 만들고 세션이 준 읽기 명령을 Cloud Shell 에서 돌려 결과를 붙인다. 가짜 API 로 시험해 쓰기 요청이 0건임을 확인한 명령이다.
- [x] 운영자가 토큰을 지운다. 세션은 토큰을 만든 날·지운 날을 `docs/access-rights.md` 에 적는다.

### Task 2: `infra/vercel/` 루트

**Files:** Create `infra/vercel/{versions,variables,project,env,monitors,maps}.tf`, `terraform.tfvars.example`, `backend.hcl.example`, `.terraform.lock.hcl`. Modify `.github/workflows/ci.yml`.

**Interfaces — Produces:** 자원 `vercel_project.this`, `vercel_project_environment_variable.connection[<이름>]`(8), `.public[<이름>]`(3), `vercel_custom_monitor.server_error`·`.app_error`, `google_apikeys_key.browser`. 변수 `project_id`, `maps_project_id`, `region`, `instance_name`, `vercel_team_id`, `vercel_project_id`, `production_url`, `kakao_js_key`, `google_maps_map_id`, `framework`(기본 `nextjs`).

- [x] **Step 1:** Task 1 결과의 값 그대로 자원을 적고, 자원마다 `import` 블록을 둔다. 연결 정보의 값은 `infra/iam.tf`·`sql.tf`·`member-access.tf` 와 같은 규칙으로 만든다(`trip-planner-app@…`, WIF provider `vercel`, `<project_id>-member-access`).
- [x] **Step 2:** `terraform fmt -check -recursive infra`, `init -backend=false`, `validate` 통과. 잠금 파일에 `linux_amd64` 해시.
- [x] **Step 3:** `ci.yml` 에 `infra/vercel` 의 `init -backend=false -lockfile=readonly`·`validate` 두 줄과 머리 주석.
- [x] **Step 4:** 가짜 API(실제 응답과 같은 값)로 plan: 프로젝트·공개 값·지도 키 바뀜 0, 연결 정보 8개 `update`, 모니터 둘 `update`(빈 메모 칸·provider 태그). id 하나를 다른 줄로 바꾸면, `git_repository` 를 빼면 plan 에 그 차이가 보이는지도 본다.
- [x] **Step 5:** 커밋.

### Task 3: 문서

**Files:** Modify `infra/README.md`, `docs/access-rights.md`, `docs/status.md`, `infra/staging/vercel.tf`(머리 주석), 이 설계 문서의 상태 줄.

- [x] README: 루트 표에 `infra/vercel/`(prefix `vercel`), 적용 절차(tfvars·토큰·plan 요약 명령·예상 결과·멈출 조건·Redeploy·확인·되돌리기), '대시보드에서 환경 변수를 고칠 때' 에 코드로 고칠 이름.
- [x] status: '다음 할 일' 에 "여행 뒤(2027-01-03~): #299 1단계 적용 → 2단계".
- [x] `/code-review`, draft 해제, Codex, `human-approved`(통제면 `ci.yml`), `dev` 머지, 출시 PR.

### 1단계 적용 (운영자, 2026-12-22 — 사용자가 당겨서 함)

- [x] plan 요약 확인 → apply → plan `No changes.` → 프로덕션 Redeploy → 로그인·지도 확인 → 권한 기록.
- [ ] 회원 접속기록 파일이 생기는지(12/23 시행 뒤, #117).

## 2단계 — 비밀 11개 (따로 PR, 1단계 적용 뒤)

### Task 4: 보관함과 비밀 줄

**Files:** Create `infra/secrets.tf`, `infra/vercel/secrets.tf`. Modify `infra/project.tf`(API `secretmanager.googleapis.com`), `infra/README.md`, `docs/access-rights.md`, `docs/production-access.md`.

**Interfaces — Consumes:** Task 2 의 `var.project_id`, `var.vercel_project_id`. **Produces:** `google_secret_manager_secret.vercel_production[<이름>]`(11), `vercel_project_environment_variable.secret[<이름>]`(11), 지역 값 `secret_versions`(이름 → 판 번호, 처음 모두 1).

- [x] `infra/secrets.tf`: 이름만, 복제는 `var.region` 하나, 지우기 막음. IAM 은 주지 않는다.
- [x] `infra/vercel/secrets.tf`: `ephemeral "google_secret_manager_secret_version"` 을 판 번호로 읽고, `value_wo_version` 에 같은 번호를 쓴다.
- [x] 가짜 API 두 개로 확인: 가져오기 11 `update`, 두 번째 plan `No changes.`, 번호 하나를 올리면 그 줄만 `update`, 상태·plan 파일에 값 0건, 없는 번호는 오류.
- [x] README: 비밀 바꾸는 법(새 판 → 번호 올림 → 적용 → Redeploy → 옛 판 destroy), 보관함만 바꾸면 Vercel 은 그대로라는 것.

### Task 5: 옮기기 (운영자)

- [x] (2026-12-22) `infra/` 적용(`create` 만) → 값 11개 넣기(줄바꿈 없이, 길이 확인) → 외부 키 시험 → `infra/vercel/` 적용 → Redeploy(14:23 직후) → 확인 → 통계 열쇠 교체 → 옛 Google 비밀 끄기 → 권한 기록 → #299 닫기.

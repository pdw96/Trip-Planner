# Terraform 적용을 GitHub Actions 로 구현 계획 (#300)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `infra/vercel/`·`infra/staging/` 의 plan·apply 를 GitHub Actions 가 돌리고, 운영자는 승인 버튼만 두 번 누른다.

**Architecture:** 워크플로 하나가 브랜치로 루트를 정한다(`main` → `vercel`, `dev` → `staging`). 열쇠를 받기 전에 코드 검사, plan 뒤에 plan 판정을 Node 스크립트 둘이 맡는다. 승인 규칙과 신원은 운영자만 적용하는 새 루트 `infra/actions/` 에 모은다.

**Tech Stack:** Terraform 1.17.3, google 8.12.0, vercel 5.33.3, github 6.13, random 3.7, Node 26(의존성 없음), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-terraform-actions-design.md`(사용자 승인 2026-12-22)

## Global Constraints

- GitHub 에 비밀 값과 키 파일을 저장하지 않는다. 공개 기록·요약·산출물에 비밀 값, 프로젝트 ID, 이메일을 남기지 않는다.
- plan 신원은 인프라를 바꾸지 못한다. DB 로그인·로그·접속기록 버킷·서비스 계정 가장·IAM 쓰기는 어느 신원에도 주지 않는다.
- 허용 목록에 없는 것은 멈춘다(모르는 모양도 멈춘다). 지우기·재생성·관리에서 빼기는 늘 멈춘다.
- 저장소 `1459232299`, 소유자 `222007398`. Environment `terraform-{vercel,staging}-{plan,apply}`. `vercel` 은 `main`, `staging` 은 `dev`.
- 저장소 변수 `TERRAFORM_ACTIONS` 가 `on` 이 아니면 아무 작업도 돌지 않는다.
- 외부 액션은 커밋 SHA 로 고정, 워크플로에서 `npm install`·artifact 를 쓰지 않는다. 체크아웃은 `persist-credentials: false`.
- 요약과 오류 문구는 한국어.

## Review Focus

- 승인을 며칠 미룬 사이 새 머지가 들어옴 → 옛 실행은 승인해도 "더 새 실행을 쓰세요" 로 멈춘다. (Task 4)
- Terraform 이 plan 중간에 실패 → 원문 대신 프로젝트 ID·이메일을 가린 오류만 보인다. (Task 2)
- 값을 아직 모르는 칸(`after_unknown`)이 프로젝트·환경에 걸림 → 통과가 아니라 멈춤. (Task 2)
- 출시 PR 에 두 루트가 함께 들어 있음 → `main` 에서는 `vercel` 만 돌고, `infra/vercel/` 이 안 바뀐 출시는 승인을 묻지 않는다. (Task 4)
- 카카오 키 등 함께 쓰는 비밀의 번호를 한쪽만 올림 → CI 가 실패한다. (Task 3)

## Task 0: Vercel 정책이 되는지 보기 (운영자, 저장하지 않음)

- [x] 2026-12-22 확인. 결과는 설계 §5.3. 모니터 쓰기만 없어 모니터 변경은 Cloud Shell 에 남긴다.

## Task 1: 코드 검사 `.github/scripts/terraform-code.mjs`

**Files:** Create `.github/scripts/terraform-code.mjs`, `.github/scripts/terraform-code.test.mjs`. Modify `.github/workflows/ci.yml`.

**Interfaces — Produces:**
- `ROOTS: Record<"vercel"|"staging", { branch, types: { resource: string[], data: string[], ephemeral: string[] }, pins: { "versions.tf": string, ".terraform.lock.hcl": string } }>`(pins 는 sha256)
- `topLevelBlocks(source: string): { kind: string, labels: string[], body: string }[]` — 못 읽는 모양이면 던진다
- `checkRoot(root: string, files: Map<string, string>): string[]` — 문제 문장 목록, 빈 배열이면 통과
- CLI `node .github/scripts/terraform-code.mjs <root>` — 문제가 있으면 적고 종료 1

- [ ] **Step 1: 실패하는 시험.** 지금 저장소의 두 루트는 `[]`. 메모리 속 파일로 아래를 하나씩 넣으면 각각 문제 1개 이상:
  `data "terraform_remote_state" "x" {}` · `data "external" "x" {}` · `data "google_secret_manager_secret_version" "x" {}` · `module "x" {}` · `removed {}` · `check "x" {}` · resource 안 `provisioner "local-exec" {}`·`connection {}` · `versions.tf` 밖의 `provider "google" {}`·`terraform {}` · `versions.tf`·lock 파일 한 글자 바꿈 · 파일 이름 `x.tf.json`·`x_override.tf`·`override.tf`·`a.auto.tfvars`·`terraform.tfvars` · `file("/proc/self/environ")`·`templatefile(…)`·`filebase64(…)` · heredoc(`<<EOT`) · 닫히지 않은 `{`·`"`.
  속이기: 주석(`#`, `//`, `/* */`)이나 문자열 안의 `module "x" {` 는 문제가 아니고, `module /* */ "x" {` 는 문제다.
- [ ] **Step 2:** `node --test .github/scripts/terraform-code.test.mjs` → FAIL(모듈 없음).
- [ ] **Step 3: 구현.** 글자를 하나씩 읽어 주석·문자열(`${…}` 중첩 포함)을 벗기고 깊이 0 의 블록 머리만 뽑는다. 정규식으로 줄을 훑지 않는다. 허용하는 최상위 블록은 `terraform`·`provider`(둘은 `versions.tf` 만)·`resource`·`data`·`ephemeral`·`locals`·`variable`·`output`·`import`. 허용하는 파일은 `*.tf`(override 제외)·`.terraform.lock.hcl`·`*.example`. 심볼릭 링크와 하위 폴더는 거절. 종류 목록은 지금 두 루트가 쓰는 것과 Task 3 의 `google_secret_manager_secret_version`(ephemeral)뿐이다.
- [ ] **Step 4:** 같은 명령 → PASS. `ci.yml` 의 `validate` 뒤(setup-node 다음)에 두 루트 CLI 를 더한다.
- [ ] **Step 5: 커밋.** Terraform 이나 provider 를 올리는 PR 은 pin 을 함께 고쳐야 한다는 줄을 스크립트 머리 주석에 적는다.

## Task 2: plan 판정 `.github/scripts/terraform-plan.mjs`

**Files:** Create `.github/scripts/terraform-plan.mjs`, `.github/scripts/terraform-plan.test.mjs`.

**Interfaces — Produces:**
- `judge(root, plan: object): { status: "none"|"apply"|"blocked", lines: string[], problems: string[] }`(plan 은 `terraform show -json`)
- `summary(root, verdict): string` — 마크다운. 값은 넣지 않는다
- `redact(text: string, secrets: string[]): string`, `maskValues(tfvars: string): string[]`, `errorSummary(text: string, secrets: string[]): string`
- CLI: `judge <root> <plan.json>`(요약을 `GITHUB_STEP_SUMMARY`, `status=` 를 `GITHUB_OUTPUT` 에. `blocked` 면 종료 1), `mask <tfvars>`(`::add-mask::` 줄), `error <log> <tfvars>`

- [ ] **Step 1: 실패하는 시험.** 고정 자료는 손으로 만든 plan JSON.
  - `none`: 모두 `["no-op"]`. `data` 의 `["read"]` 도 `none`.
  - `apply`: 설계 §5.2 표의 허용 짝마다 하나.
  - `blocked`: `["delete"]`, `["delete","create"]`, `["create","delete"]`, `["forget"]`, `change.importing` 있음, `plan.errored`, 비어 있지 않은 `deferred_changes`·`action_invocations`, 표에 없는 종류(시험 쪽 `google_sql_user`·`vercel_custom_environment`·`vercel_project_domain`, 프로덕션 쪽 `vercel_custom_monitor` 는 문구에 "운영자가 Cloud Shell 에서 적용"), 모르는 동작 이름.
  - 시험 쪽 환경 변수: `target` 이 비어 있지 않음 / `custom_environment_ids` 가 시험 환경 하나가 아님 / `project_id` 가 `variables.vercel_project_id` 와 다름 / 셋 중 하나가 `after_unknown` → 모두 `blocked`. 시험 환경 id 는 같은 plan 의 `vercel_custom_environment.staging` 의 `before.id` 에서 읽고, 없으면 `blocked`.
  - 프로덕션 쪽: `target` 이 `["production"]` 이 아님, `custom_environment_ids` 가 비어 있지 않음 → `blocked`.
  - `before.sensitive: true → false`, `value_wo_version` 이 있는데 `sensitive !== true` → `blocked`.
  - 요약: 설계 §4 의 모양과 같은 글자(`- 고침: 프로덕션 환경 변수 KAKAO_REST_API_KEY (비밀, 새 판을 보냄)`). 자료의 `value`·`project_id` 문자열이 요약에 없다. 이름에 든 백틱·줄바꿈·`<` 는 무력하게 나온다.
  - `redact`: tfvars 값, 이메일, 10자리 넘는 숫자, `prj_…`·`team_…` 이 사라진다. `errorSummary` 는 `Error:` 덩어리만 남긴다.
- [ ] **Step 2:** `node --test .github/scripts/terraform-plan.test.mjs` → FAIL.
- [ ] **Step 3:** 구현. 바뀐 칸 이름은 `before`·`after`·`after_unknown` 최상위 키 비교로 낸다. 출력 값만 바뀌면 `apply` 이고 "출력 값만 바뀜" 이라고 적는다.
- [ ] **Step 4:** PASS, `npm run lint` 통과. 커밋.

## Task 3: 시험 서버 비밀을 보관함에서 읽기

**Files:** Modify `infra/secrets.tf`, `infra/project.tf`, `infra/staging/{variables,vercel,versions}.tf`, `infra/staging/terraform.tfvars.example`, `infra/vercel/versions.tf`(주석). Test: `.github/scripts/terraform-code.test.mjs`.

**Interfaces — Produces:** 보관함 `vercel-staging-GOOGLE_MAPS_SERVER_KEY`·`vercel-staging-STAGING_LOGIN_PASSWORD`(자원 `google_secret_manager_secret.vercel_staging`). `infra/staging` 의 `local.secret_versions`(보관함에서 읽는 6개, 모두 1), `local.better_auth_secret_version = 1`.

- [ ] **Step 1: 실패하는 시험.** 두 루트의 `secret_versions` 를 읽어 `KAKAO_REST_API_KEY`·`NAVER_SEARCH_CLIENT_ID`·`NAVER_SEARCH_CLIENT_SECRET`·`DATA_GO_KR_SERVICE_KEY` 번호가 같다. `infra/staging/*.tf` 에 `ephemeral   = true` 변수가 없다. → FAIL.
- [ ] **Step 2: 구현.** `infra/secrets.tf` 에 보관함 둘(서울, `deletion_protection`, `prevent_destroy`). `infra/project.tf` 에 `google_project_iam_audit_config.secretmanager`(`DATA_READ`). `infra/staging` 은 비밀 변수 6개와 `secrets_version` 을 빼고 `infra/vercel/secrets.tf` 와 같은 ephemeral 모양(공백 postcondition 포함, 시험 비밀번호는 32자 이상 postcondition 추가)으로 읽는다. 함께 쓰는 4개는 `vercel-production-*` 를 가리킨다. 자원 주소 `vercel_project_environment_variable.secret[…]` 는 그대로 둔다(첫 plan 바뀜 0).
- [ ] **Step 3:** 토큰 주석을 "Actions 는 OIDC(`VERCEL_TERRAFORM_OIDC_TOKEN`), 비상 때만 `VERCEL_API_TOKEN`" 으로 고치고 Task 1 의 pin 을 맞춘다.
- [ ] **Step 4:** `terraform fmt -check -recursive infra`, 세 루트 `validate`, 두 시험 파일 → 모두 통과. 커밋.

## Task 4: 워크플로 `.github/workflows/terraform.yml`

**Files:** Create `.github/workflows/terraform.yml`, `.github/scripts/terraform-workflow.test.mjs`.

**Interfaces — Consumes:** Task 1·2 의 CLI, Task 5 의 GitHub 시크릿 `GCP_WIF_PROVIDER`·`GCP_PROJECT_ID`·`TF_STATE_BUCKET`, 서비스 계정 `terraform-<루트>-<plan|apply>@<프로젝트>.iam.gserviceaccount.com`.

- [ ] **Step 1: 실패하는 시험**(파일 글자를 읽는다). `pull_request`·`upload-artifact`·`npm ` 이 없다. 모든 `uses:` 가 40자 SHA. 최상위 `permissions` 는 `contents: read` 뿐, `id-token: write` 는 `plan`·`apply` 에만. `prepare` 에 `environment:` 와 `secrets.` 가 없다. 세 작업 모두 `TERRAFORM_ACTIONS` 조건을 지난다.
- [ ] **Step 2: 구현.**
  - 시작: `push`(브랜치 `main`·`dev`, 경로 `infra/vercel/**`·`infra/staging/**`), `workflow_dispatch`(입력 없음. 고른 브랜치가 루트를 정한다. 설계의 '루트 고르기' 를 이렇게 단순하게 한다).
  - `prepare`(`if: vars.TERRAFORM_ACTIONS == 'on'`): 브랜치 → 루트. push 면 `github.event.before..sha` 에서 `infra/<루트>` 가 바뀌었을 때만 `run=true`. 고친 파일과 커밋 제목을 요약에 적는다(제목은 환경 변수로 넘긴다. `${{ }}` 를 셸에 바로 넣지 않는다).
  - `plan`·`apply` 앞부분은 같다: 브랜치를 다시 받아 `infra/<루트>` 와 `.github/` 가 `HEAD` 와 다르면 "더 새 실행을 쓰세요" 로 종료 1 → `terraform-code.mjs` → `google-github-actions/auth`(SHA 는 이 단계에서 확인) → `vars/<루트>.tfvars` 받기·가리기 → Vercel OIDC 토큰 받아 가리기 → `terraform init -lockfile=readonly -backend-config=…`.
  - `plan`: `-lock=false -out`, 판정, `apply` 면 `plans/<루트>/<run_id>-<attempt>` 로 올리고 이름과 `sha256` 을 작업 출력으로.
  - `apply`(`if: status == 'apply'`): 받은 파일의 sha256 비교 → `terraform apply` → 새 `plan -lock=false -detailed-exitcode` 가 0 이 아니면 실패 → 요약에 "적용됨. Vercel 에서 Redeploy 해야 들어갑니다".
  - Terraform 출력은 모두 파일로. 실패하면 `terraform-plan.mjs error` 의 결과만 찍는다. 작업 시간 제한 15분.
- [ ] **Step 3:** 시험 PASS. 스위치가 없는 상태에서 `prepare` 부터 건너뛰는 것은 `dev` 머지 뒤 실제 실행으로 본다. 커밋.

## Task 5: 신원과 승인 규칙 `infra/actions/`

**Files:** Create `infra/actions/{versions,variables,environments,gcp,vercel,github}.tf`, `terraform.tfvars.example`, `backend.hcl.example`, `.terraform.lock.hcl`. Modify `.github/workflows/ci.yml`(validate).

**Interfaces — Produces:** Task 4 가 쓰는 Environment 넷, 서비스 계정 넷, WIF 풀 `github`, 시크릿 셋(`github_actions_secret` 으로 넣는다. 비밀이 아닌 이름이라 상태에 남아도 된다. 손으로 넣는 단계가 준다), Vercel 정책 넷.

- [ ] **Step 1: Environment.** 승인자 `users = [222007398]`, `can_admins_bypass = false`, `prevent_self_review = false`, 사용자 지정 브랜치 정책 하나.
- [ ] **Step 2: GCP.** WIF 조건은 `repository_id`·`repository_owner_id`·`workflow_ref`(`pdw96/Trip-Planner/.github/workflows/terraform.yml@refs/heads/<브랜치>`)와 `environment`↔`ref` 짝. 서비스 계정마다 `principalSet://…/attribute.environment/<이름>` 만 빌린다. 권한은 설계 §5.3 표대로 사용자 정의 역할. 처음 권한 목록:
  - 공통 `serviceusage.services.use`; `vercel`: `cloudsql.instances.get`, `iam.workloadIdentityPools.get`, `iam.serviceAccounts.get`
  - `staging` 은 거기에 `cloudsql.databases.get`, `cloudsql.users.list`, `resourcemanager.projects.getIamPolicy`, `iam.serviceAccounts.getIamPolicy`, `iam.workloadIdentityPoolProviders.get`
  - 지도 프로젝트: `apikeys.keys.get`, `apikeys.keys.getKeyString`, apply 에 `apikeys.keys.update`
  - 비밀마다 `secretmanager.versions.get`·`access`. 버킷은 `objects.list` 만 전체, 나머지는 `<루트>/`·`vars/<루트>.tfvars`·`plans/<루트>/` 조건
- [ ] **Step 3: Vercel 정책.** `vercel_oidc_federation_policy` 넷, `client = "vercel"`, `commands` 는 화면의 명령 이름. plan 은 읽기 명령만(`env ls`, `project inspect`, `teams list` 와 `read:alerts` 를 여는 명령), `vercel` apply 는 거기에 production 환경 변수 쓰기와 `read-write:project`, `staging` apply 는 non-production 환경 변수 쓰기만. 만든 뒤 `vercel oidc-policies inspect <id> --json` 의 권한이 설계 §5.3 과 같은지 본다. 넓으면 쓰지 않는다. `resources.project_ids` 는 이 프로젝트 하나, claim 은 `aud = https://github.com/pdw96`·`repository_id`·`ref`·`environment`·`workflow_ref`.
- [ ] **Step 4:** 신원·정책이 Environment 와 브랜치 정책에 `depends_on`. `fmt`·`validate` 통과. 커밋.

## Task 6: 문서

**Files:** Modify `infra/README.md`, `docs/production-access.md`, `docs/access-log-review.md`, `docs/status.md`, `CLAUDE.md`, `infra/{versions,secrets}.tf`·`infra/{vercel,staging}/versions.tf` 주석(pin 다시 맞춤), 설계 문서(입력 없는 `workflow_dispatch`, 시크릿 넣기).

- [ ] README: 평소 흐름, 처음 설정(설계 §7-3 의 명령 그대로. 버킷 수명 규칙은 **있는 규칙을 먼저 보고 합친다**, 균일한 접근 확인, 운영자 파일의 `secrets_version` 이 1 인지 확인), 비상 절차, '비밀 바꾸기'(두 루트 적용 뒤 옛 판 없애기).
- [ ] "세션·CI 에는 GCP 자격이 없다", "읽을 수 있는 것은 운영자뿐" 을 모두 찾아 고친다: `grep -rn '자격이 없\|운영자)뿐\|운영자뿐' infra docs .github CLAUDE.md`.
- [ ] CLAUDE.md '하지 않는 것' 에 "Environment 승인을 부르지 않는다", 머지 뒤 실행을 보고 요약을 알리는 일.
- [ ] `docs/access-rights.md` 는 실제로 권한이 생기는 처음 설정 뒤에 적는다.

## Task 7: 확인과 PR

- [ ] `npm run lint`·`typecheck`·`npm test`·게이트 스크립트 시험, 네 루트와 `infra/actions` 의 `validate`.
- [ ] `/code-review`, `/security-review`. PR [#316](https://github.com/pdw96/Trip-Planner/pull/316) 본문에 '사람 확인 필요'·위험 경로·남은 지적을 적고 draft 해제 → Codex → 사용자의 `human-approved`.
- [ ] `dev` 머지 뒤 스위치가 꺼진 채 실행이 건너뛰는지 본다. 출시 PR → `main`.

## Task 8: 처음 설정과 첫 실행 (운영자 + 세션)

- [ ] 설계 §7 의 3~5 를 README 대로. 두 루트의 첫 plan 이 "바뀌는 것 없음" 이 아니면 적용하지 않는다.
- [ ] 실행 기록을 세션이 읽어 ID·이메일이 없는지 본다. 승인 알림이 휴대폰에 오는지 사용자에게 묻는다.
- [ ] `docs/access-rights.md` 기록, #204·#205 본문 정리, #300 닫기.

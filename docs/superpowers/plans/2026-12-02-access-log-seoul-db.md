# 운영자 DB 접속기록 + DB 서울 이전 (#146) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운영자의 프로덕션 DB 접속이 필수 5항목으로 자동 기록돼 400일 동안 지울 수 없게 보관되고, 회원 데이터의 처리(Vercel 함수)와 보관(DB)이 서울에서 일어난다.

**Architecture:** 1단계로 Vercel 함수 지역을 `icn1` 로 옮긴다. 2단계는 Terraform(`infra/`, 운영자가 Cloud Shell 에서 적용)으로 Cloud SQL 서울·pgAudit·잠근 로그 버킷·Vercel OIDC·읽기 전용 신원을 만들고, 앱·마이그레이션을 `pg`(+ Cloud SQL 커넥터) 한 드라이버로 바꿔 **환경 변수만으로 Neon ↔ Cloud SQL 을 고를 수 있게** 머지한 뒤, 운영자가 데이터를 옮기고 Vercel 환경 변수를 바꿔 전환한다. 세션 개발 DB 는 컨테이너 안 로컬 Postgres 로 바꾼다.

**Tech Stack:** Next 16.4.6, Drizzle 0.45.4(`drizzle-orm/node-postgres`), `pg`, `@google-cloud/cloud-sql-connector`, `google-auth-library`(`ExternalAccountClient`), `@vercel/oidc`, `@vercel/functions`, Terraform + `hashicorp/google` provider, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md`

## Global Constraints

- 세션·CI·프리뷰 빌드는 프로덕션 DB 접속 정보도 GCP 쓰기 권한도 갖지 않는다(#139). 세션의 GCP 읽기는 §5.11 읽기 전용 신원뿐이고 Data Access 로그·DB 데이터에 닿지 않는다.
- 공개 저장소: 프로젝트 ID·번호, 인스턴스 이름·연결 이름, 계정 이메일, IP, 접속 정보, 키를 커밋하지 않는다. Terraform 값은 `*.tfvars`(커밋 안 함), 저장소에는 `*.tfvars.example`.
- Terraform 은 비밀 값을 만들지 않는다: `root_password`·`BUILT_IN` 사용자·서비스 계정 키 금지. 인스턴스 `deletion_protection = true`, 로그 버킷 `deletion_policy = "PREVENT"`.
- 지역: Cloud SQL·로그 버킷 `asia-northeast3`, Vercel 함수 `icn1`.
- 로그 버킷 보관 400일, 로그가 들어오는 것을 확인한 뒤 `locked = true`. 프로젝트에 lien.
- pgAudit: 전역 `pgaudit.log = 'none'`, 운영자 IAM 사용자만 `'all'`, `pgaudit.log_parameter = off`, `log_connections`·`log_disconnections` on.
- 비용: 크레딧 $10 를 뺀 추가 비용이 매달 $15 를 넘을 것 같으면 멈추고 사용자에게 묻는다. 예산 알림 $25(50·90·100%).
- 환경 변수 이름(앱·마이그레이션 공통): `DB_CONNECTION`(`url` 기본 | `cloudsql`), url 모드 `DATABASE_URL`(런타임)·`DATABASE_URL_UNPOOLED`(배포 마이그레이션), cloudsql 모드 `CLOUD_SQL_INSTANCE`·`CLOUD_SQL_DATABASE`·`CLOUD_SQL_IAM_USER`·`GCP_WIF_AUDIENCE`·`GCP_SERVICE_ACCOUNT_EMAIL`. Vercel 에는 Production 에만, 모두 Sensitive.
- 마이그레이션 원칙 유지: 프로덕션 적용은 `vercel-build` → `scripts/migrate.mjs --deploy` 만, `pg_advisory_xact_lock(139_202_612)`, `planMigrations`, 배포 모드 오류는 SQLSTATE 만, 빌드 로그 줄 `migrate: 대상 프로덕션`·`migrate: 적용 <이름>` 유지.
- 오류·로그 문구에 URL·호스트·연결 이름을 넣지 않는다. 사용자에게 보이는 문구는 한국어.
- 위험 경로를 건드린 PR 은 맨 위 "사람 확인 필요" + 이유. 권한을 바꾸는 일은 같은 PR 이나 바로 뒤 docs PR 로 `docs/access-rights.md` 에 한 줄.
- 커밋 전 `npm run lint`·`npm run typecheck`·`npm test`, `.github/scripts` 를 고쳤으면 `node --test '.github/scripts/*.test.mjs'`, `infra/` 를 고쳤으면 `terraform fmt -check -recursive infra`·`terraform -chdir=infra validate`.

## Review Focus

1. **DB 환경 변수가 하나도 없는 프리뷰 빌드**: 모듈을 불러올 때 네트워크·커넥터 호출이 없어 빌드가 통과하고, 첫 쿼리에서야 "DATABASE_URL is not set" 류 오류가 난다(#154) → Task 5 시험 `createPool does no I/O until first connect`, `resolveDbConnection runtime url mode without DATABASE_URL throws`.
2. **`DB_CONNECTION=cloudsql` 인데 변수 하나가 빠진 프로덕션 빌드**: 붙기 전에 멈추고, 메시지에 다른 변수 값(연결 이름 등)이 없다 → Task 4 시험 `deploy cloudsql missing CLOUD_SQL_INSTANCE throws without values`.
3. **`pg` 의 DatabaseError(detail·where 에 값이 든 오류)가 로그로 감**: `code`·`constraint`·`table`·`column`·`schema`·`dataType` 만 남고 `detail`·`where`·`hint`·메시지는 지워진다 → Task 5 시험 `pg DatabaseError keeps only allowed fields`.
4. **세션 `DATABASE_URL` 이 로컬이 아닌 곳(Neon·Cloud SQL 공개 IP·아무 호스트)**: 개발 명령이 붙기 전에 멈춘다 → Task 4 시험 `dev mode refuses non-local host`(`127.0.0.2`·`localhost.evil.com`·`::ffff:...` 포함).
5. **raw `db.execute` 결과의 타입이 드라이버 교체로 바뀜**(`date`·`timestamp`·`numeric`·`bigint`·JSON): `trip-records`·`user-deletion`·`stats`·`trip-members` 의 raw 쿼리가 neon-http 때와 같은 JS 값을 낸다 → Task 5 단계 `raw query parity`.

---

### Task 1: 설계 승인 표시와 뒤로 미룬 일 이슈 (docs, PR #163)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md`(머리 상태 줄)
- Create: `docs/superpowers/plans/2026-12-02-access-log-seoul-db.md`(이 문서)

- [ ] **Step 1:** 설계 머리 상태를 "**사용자 승인(2026-12-02).** 구현 계획: `docs/superpowers/plans/2026-12-02-access-log-seoul-db.md`" 로 고친다.
- [ ] **Step 2:** 이슈 두 개를 만든다(`enhancement`, 본문에 판단 근거, 이 설계 §9 링크): "회원(이용자) 접속기록 3개월 보관(통신비밀보호법)", "앱(서버 코드) GCP 이전과 자기 도메인 + Terraform CI 적용". 설계 §9 의 "새 이슈" 두 곳에 번호를 적는다.
- [ ] **Step 3:** 커밋·push, PR #163 본문에 계획 링크. #163 은 문서만이라 `/code-review` 뒤 draft 해제 → Codex 결과 뒤 자동 머지.

### Task 2: 1단계 — Vercel 함수 지역 `icn1` (PR, 위험 경로)

**Files:**
- Modify: `vercel.json`

- [ ] **Step 1:** 바꾸기 전 응답 시간을 잰다: `curl -s -o /dev/null -w '%{time_starttransfer}\n' https://trip-planner-beta-pink.vercel.app/` 를 5번(로그인 화면), `.../api/internal/stats` 를 5번(DB 를 읽는 경로). 중앙값을 적어 둔다.
- [ ] **Step 2:** `vercel.json` 최상위에 `"regions": ["icn1"]` 를 더한다(다른 키는 그대로).
- [ ] **Step 3:** `npm run lint`(Biome 가 JSON 형식도 봄) 통과 확인, 세션 브랜치 새로 따서 커밋·PR. 본문 맨 위 "사람 확인 필요: `vercel.json`(함수 지역)". `Refs #146`.
- [ ] **Step 4:** 머지 뒤 Vercel MCP `get_deployment` 로 새 프로덕션 배포의 `regions` 가 `["icn1"]`·READY, `get_runtime_errors` 비어 있음, 통계 주소 200 을 확인하고 Step 1 과 같은 측정을 다시 해 PR 댓글에 전후 중앙값을 남긴다.

### Task 3: 비용 관문과 GCP 준비 (운영자 + 세션, 코드 없음)

- [ ] **Step 1 (세션):** `cloud.google.com` 을 잠시 허용 목록에 넣어(승인 카드) Cloud SQL 가격(서울, 가장 작은 공유 코어·저장·백업)·Cloud SQL PostgreSQL 버전 문서(18 지원)·Cloud Logging 보관 요금을 읽고 지운다. `docs/access-rights.md` 에 한 줄.
- [ ] **Step 2 (세션):** 월 예상 = 인스턴스 + 저장 10GB 이하 + 백업 7일 + 로그(사람 사용자만, 400일). 크레딧 $10 를 뺀 값이 $15 를 넘으면 **멈추고 사용자에게 묻는다.** 버전이 18 이 아니면 지원하는 최고 버전과 덤프 호환(18 → 낮은 버전 복원은 `pg_dump` 를 대상 버전 클라이언트로 하지 않으면 실패할 수 있음)을 적는다.
- [ ] **Step 3 (운영자, 세션이 안내문 작성):** Google Developer Program 에서 AI Pro 혜택 활성화 → 결제 계정에 크레딧 적용("Always use this billing account") → 지도 API 와 같은 결제 계정인지 확인 → 새 GCP 프로젝트 생성·결제 연결 → Terraform 상태용 GCS 버킷(서울, 버전 관리 켬, 공개 접근 막음).
- [ ] **Step 4 (운영자):** 읽기 전용 신원용 Google 계정을 만들고 2단계 인증. 운영자가 결과(프로젝트가 만들어짐, 버킷 이름은 알리지 않음)를 알려 주면 다음으로.

### Task 4: 세션 개발 DB 를 로컬 Postgres 로 + 마이그레이션 도구를 `pg` 로 (PR, 위험 경로)

**Files:**
- Create: `src/lib/db-connect.ts`
- Modify: `src/lib/db-target.ts`, `src/lib/db-target.test.mjs`, `scripts/migrate.mjs`, `scripts/db-reset-dev.mjs`, `package.json`·`package-lock.json`(`pg`, `@types/pg`, `@google-cloud/cloud-sql-connector`, `google-auth-library`, `@vercel/oidc` 추가), `CLAUDE.md`(환경·명령의 개발 DB 문단), `docs/access-rights.md`
- Test: `src/lib/db-connect.test.mjs`, `src/lib/db-target.test.mjs`

**Interfaces:**
- Produces (`src/lib/db-connect.ts`, 지울 수 있는 TS 만·`server-only` 없음 — 스크립트가 직접 import):
  - `type DbConnection = { kind: "url"; url: string } | { kind: "cloudsql"; instance: string; database: string; user: string; audience: string; serviceAccount: string }`
  - `resolveDbConnection(env: Record<string, string | undefined>, purpose: "runtime" | "deploy"): DbConnection` — `DB_CONNECTION` 이 없거나 `url` 이면 runtime 은 `DATABASE_URL`, deploy 는 `DATABASE_URL_UNPOOLED`. `cloudsql` 이면 다섯 변수 모두 필요. 빠지면 빠진 **변수 이름만** 넣은 오류. 그 밖의 `DB_CONNECTION` 값은 오류.
  - `createPool(conn: DbConnection, options: { max: number; idleTimeoutMillis: number }): import("pg").Pool` — 동기. `cloudsql` 은 첫 연결 때 `ExternalAccountClient`(subject token = `getVercelOidcToken({ audience })`, 서비스 계정 가장)로 커넥터 `getOptions({ instanceConnectionName, authType: "IAM", ipType: "PUBLIC" })` 를 한 번 구해 쓴다. 만들 때는 I/O 가 없다.
- Produces (`src/lib/db-target.ts`): `resolveMigrationTarget(env, mode): { kind: "skip"; reason: string } | { kind: "apply"; connection: DbConnection; label: string }`, `isLocalDatabase(url: string): boolean`, `migrationErrorMessage`·`planMigrations` 는 그대로. `DEV_ENDPOINT_IDS`·`endpointId`·`unpooledUrl` 는 지운다.

- [ ] **Step 1 (세션, 승인 카드):** 클라우드 환경 설정 스크립트에 로컬 Postgres 설치·시작·DB 생성을 더하고(가능하면 18, 안 되면 배포판 버전 — 이유를 PR 에), `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/trip_planner` 로 바꾸는 `update_environment` 를 제안한다. 스크립트는 이 세션에서 먼저 돌려 동작을 본다. `docs/access-rights.md` 에 한 줄.
- [ ] **Step 2: 실패하는 시험을 쓴다.**
  - `db-connect.test.mjs`: `resolveDbConnection url runtime uses DATABASE_URL`, `resolveDbConnection url deploy uses DATABASE_URL_UNPOOLED`, `resolveDbConnection runtime url mode without DATABASE_URL throws`, `resolveDbConnection cloudsql requires all five variables`(하나씩 빼며 오류에 그 이름이 있고 다른 변수의 값은 없음), `resolveDbConnection rejects unknown DB_CONNECTION`, `createPool does no I/O until first connect`(가짜 커넥터·토큰 공급자를 주입해 호출 0회 확인 — 주입 지점은 `createPool` 의 세 번째 선택 인자 `deps` 로 둔다).
  - `db-target.test.mjs`: 기존 Neon 시험을 바꾼다. `deploy mode skips outside production`, `deploy mode in production applies with label 프로덕션`(url·cloudsql 둘 다), `deploy cloudsql missing CLOUD_SQL_INSTANCE throws without values`, `dev mode refuses non-local host`(`127.0.0.2`·`localhost.evil.com`·`10.0.0.5`·Neon 형 호스트), `dev mode accepts 127.0.0.1, localhost, ::1`, `dev mode ignores VERCEL_ENV and DB_CONNECTION=cloudsql`(dev 는 언제나 url·로컬만), `errors do not contain the password`, 기존 `migrationErrorMessage`·`planMigrations` 시험 유지.
- [ ] **Step 3:** `npm test` 로 실패 확인.
- [ ] **Step 4:** `db-connect.ts`·`db-target.ts` 구현. 개발 판정은 URL 호스트가 정확히 `127.0.0.1`·`localhost`·`::1`(`[::1]`) 일 때만.
- [ ] **Step 5:** `scripts/migrate.mjs`·`db-reset-dev.mjs` 를 `createPool(target.connection, { max: 1, idleTimeoutMillis: 1000 })` 의 한 연결로 바꾼다. 트랜잭션은 `BEGIN ISOLATION LEVEL READ COMMITTED` → `select pg_advisory_xact_lock($1)` → (기존 문장들) → `COMMIT`, 실패 시 `ROLLBACK`. stale 재시도·skipped 검사·출력 줄은 그대로. 머리 주석의 "Neon HTTP / WebSocket" 설명을 지금 방식으로 고친다.
- [ ] **Step 6:** `npm test` 통과, 로컬에서 `npm run db:reset:dev` → `npm run db:migrate`(적용할 것 없음) 확인. `DATABASE_URL` 을 Neon 형 호스트로 바꿔 `npm run db:migrate` 가 붙기 전에 멈추는지 확인.
- [ ] **Step 7:** `CLAUDE.md` 의 `dev` 브랜치·`DEV_ENDPOINT_IDS`·"`dev` 를 다시 만들면" 문단을 로컬 Postgres 로 고친다(Neon 프로덕션 문단은 Task 8 까지 둔다). lint·typecheck·test, PR(사람 확인 필요: `scripts/*`, `db-target.ts`, `package.json`, `CLAUDE.md`).

### Task 5: 앱 드라이버를 `pg` 로 (PR, 위험 경로) — 머지해도 프로덕션은 Neon

**Files:**
- Modify: `src/db/index.ts`, `src/lib/log-scrub.ts`, `src/lib/log-scrub.test.mjs`, `package.json`·`package-lock.json`(`@vercel/functions` 추가, `@neondatabase/serverless` 제거)
- Test: `src/lib/log-scrub.test.mjs`, `src/lib/db-connect.test.mjs`(Task 4)

**Interfaces:**
- Consumes: `resolveDbConnection(env, "runtime")`, `createPool(conn, opts)` (Task 4).
- Produces: `src/db/index.ts` 의 `export const db` 는 지금처럼 동기 export(`lazyProxy`), `drizzle({ client: pool, schema })`(`drizzle-orm/node-postgres`). 프로덕션 빌드 + 연결 설정 없음이면 빌드에서 멈추는 동작(#154) 유지 — 판정은 `resolveDbConnection` 이 던지는지로.

- [ ] **Step 1: 실패하는 시험:** `log-scrub.test.mjs` 에 `pg DatabaseError keeps only allowed fields` — `{ name: "error", severity: "ERROR", code: "23505", detail: "Key (email)=(a@b.c) already exists.", where: "…", hint: "…", table: "user", constraint: "user_email_unique", schema: "public", message: "duplicate key … a@b.c" }` 를 거르면 `code=23505`·`table=user`·`constraint=user_email_unique`·`schema=public` 만 있고 `a@b.c`·`detail`·`where`·`hint` 가 없다. Drizzle 오류의 `cause` 로 들어와도 같다.
- [ ] **Step 2:** `npm test` 로 실패 확인.
- [ ] **Step 3:** `log-scrub.ts` 에서 Postgres 오류 판별을 `name === "NeonDbError"` 또는 (`typeof severity === "string"` 이고 `code` 가 SQLSTATE `^[0-9A-Z]{5}$`) 로 넓혀 기존 `NEON_FIELDS` 를 같은 규칙으로 남긴다. 다른 규칙은 그대로.
- [ ] **Step 4:** `src/db/index.ts` 를 `pg` 로: 풀 `max: 2`, `idleTimeoutMillis: 5000`, Vercel 런타임이면 `attachDatabasePool(pool)`. 공유 코어 최대 연결 수(Task 3 에서 확인한 값)에 동시 함수 인스턴스 수 × 2 가 들어오는지 PR 에 적는다.
- [ ] **Step 5: raw query parity:** 로컬 DB 에 시험 데이터를 넣고 raw `db.execute` 다섯 곳(`trip-records.ts:399`, `user-deletion.ts:39·50`, `stats.ts:18`, `trip-members.ts:170`)을 실행해, 칸마다 JS 값의 형(`Date`/`string`/`number`/객체)이 그 코드의 제네릭 타입·쓰는 방식과 맞는지 본다. neon-http 도 `pg` 타입 파서를 써서 같아야 한다. 어긋나면 쿼리에서 형을 못박는다(`::text` 등).
- [ ] **Step 6:** `npm run build`(CI 값으로) 가 DB 변수 없이 통과하는지, `npm run dev` + Playwright 로 로그인·여행 열기·장소 추가·지출 추가가 로컬 DB 에서 되는지 본다(`run` 스킬).
- [ ] **Step 7:** lint·typecheck·test, `/code-review`, PR(사람 확인 필요: `src/db/index.ts`, `log-scrub.ts`, `package.json`). 본문 "옛 코드와 새 DB": 스키마 변경 없음 — 안전. 머지 뒤 프로덕션(여전히 `DATABASE_URL` = Neon, `pg` 로 TCP)에서 READY·런타임 오류·통계 주소·Task 2 측정을 확인해 PR 댓글로.

### Task 6: Terraform `infra/` (PR, 위험 경로)

**Files:**
- Create: `infra/versions.tf`(Terraform·provider 버전 고정, `backend "gcs" {}` 부분 설정), `infra/variables.tf`, `infra/sql.tf`, `infra/logging.tf`, `infra/iam.tf`(앱 서비스 계정·WIF·읽기 전용 신원·거부 정책), `infra/project.tf`(lien·예산·감사 로그 설정), `infra/outputs.tf`(Vercel 에 넣을 값 — 출력은 운영자 화면에만), `infra/terraform.tfvars.example`, `infra/backend.hcl.example`, `infra/README.md`(운영자 적용 순서)
- Modify: `.gitignore`(`infra/*.tfvars`, `infra/backend.hcl`, `infra/.terraform/`, `*.tfstate*`), `.github/scripts/human-gate.mjs`(`RISKY_PREFIXES` 에 `"infra/"`), `.github/scripts/human-gate.test.mjs`, `CLAUDE.md`(위험 경로 목록에 `infra/**`)

**Interfaces:**
- Produces (`outputs.tf`): `cloud_sql_instance_connection_name`, `cloud_sql_database`, `cloud_sql_iam_user`(서비스 계정 이메일에서 `.gserviceaccount.com` 뺀 값), `gcp_wif_audience`, `gcp_service_account_email` — Task 8 에서 Vercel 변수 `CLOUD_SQL_INSTANCE`·`CLOUD_SQL_DATABASE`·`CLOUD_SQL_IAM_USER`·`GCP_WIF_AUDIENCE`·`GCP_SERVICE_ACCOUNT_EMAIL` 다섯 개로(`resolveDbConnection` 이 다섯 모두 요구, Codex #163).
- Variables: `project_id`, `billing_account`, `operator_email`, `readonly_email`, `vercel_team_slug`, `vercel_project_name`, `database_name`(기본 `trip_planner`), `log_bucket_locked`(bool, 기본 `false`), `budget_amount_krw`(기본 34000 ≈ $25. 결제 계정 통화가 원화라 원으로, 첫 적용에서 확인).

- [ ] **Step 1: 실패하는 시험:** `human-gate.test.mjs` 에 `infra/ is risky`(`infra/sql.tf`, `infra/README.md` 가 위험, `docs/infra.md` 는 아님).
- [ ] **Step 2:** `node --test '.github/scripts/*.test.mjs'` 실패 확인 → `RISKY_PREFIXES` 에 `"infra/"` → 통과.
- [ ] **Step 3 (세션, 승인 카드):** 설정 스크립트에 Terraform CLI 설치, 허용 호스트 `registry.terraform.io`·`releases.hashicorp.com` 추가(`docs/access-rights.md`).
- [ ] **Step 4:** Terraform 작성. 정한 값:
  - `google_sql_database_instance`: `asia-northeast3`, Task 3 에서 정한 버전, 가장 작은 공유 코어, `ZONAL`, `deletion_protection = true`, 공개 IP·승인된 네트워크 없음·`ssl_mode = "ENCRYPTED_ONLY"`, 백업·PITR 켬(7일), 플래그 `cloudsql.iam_authentication=on`·`cloudsql.enable_pgaudit=on`·`pgaudit.log=none`·`pgaudit.log_parameter=off`·`log_connections=on`·`log_disconnections=on`. `root_password` 없음.
  - `google_sql_database`: `var.database_name`.
  - `google_sql_user`: 운영자 `CLOUD_IAM_USER`, 앱 `CLOUD_IAM_SERVICE_ACCOUNT`. `database_roles` 는 두지 않는다(DB 안 권한은 Step 6 SQL).
  - `google_service_account` 앱용 + `roles/cloudsql.client`·`roles/cloudsql.instanceUser`, `google_iam_workload_identity_pool`·`_provider`(issuer `https://oidc.vercel.com/<팀>`, 기본 audience, `attribute_condition` 으로 `assertion.sub == "owner:<팀>:project:<프로젝트>:environment:production"`), 서비스 계정에 `roles/iam.workloadIdentityUser`(그 principal 만).
  - `google_project_iam_audit_config`: `cloudsql.googleapis.com` 의 `DATA_READ`·`DATA_WRITE`, `iam.googleapis.com` 의 `DATA_READ`(서비스 계정 가장 — `GenerateAccessToken` 은 `iamcredentials.googleapis.com` 의 Data Access 기록인데, 이 서비스는 따로 켤 수 없고 IAM API 로 켠다. 첫 적용에서 확인. 앱의 OIDC 토큰 교환도 함께 남는다).
  - `google_logging_project_bucket_config`: `asia-northeast3`, `retention_days = 400`, `locked = var.log_bucket_locked`, `deletion_policy = "PREVENT"`. `google_logging_project_sink`: 이 인스턴스의 `cloudaudit.googleapis.com%2Fdata_access`·`activity`, IAM·Resource Manager 관리 기록, **`iamcredentials.googleapis.com` 의 Data Access 기록(서비스 계정 가장)** 을 그 버킷으로. `_Default`(30일)에만 남으면 400일 보관·월간 점검 사이에 공백이 생긴다(Codex #163).
  - `google_resource_manager_lien`(origin `trip-planner-access-log`, restriction `resourcemanager.projects.delete`).
  - `google_billing_budget`: `budget_amount_krw`(`currency_code = "KRW"`, 결제 계정 통화와 같아야 한다), 50·90·100%, 크레딧 적용 전 금액(`credit_types_treatment = "EXCLUDE_ALL_CREDITS"`).
  - 읽기 전용 신원: `roles/cloudsql.viewer`, `roles/logging.viewer`(프로젝트), 결제 계정 `roles/billing.viewer`. `google_iam_deny_policy`: 그 계정의 읽기 전용이 아닌 MCP 도구 호출 거부(속성 이름은 적용 시점 문서로 — `README.md` 에 확인 명령).
- [ ] **Step 5:** `terraform fmt -check -recursive infra`, `terraform -chdir=infra init -backend=false`, `terraform -chdir=infra validate` 통과. `git status` 에 `*.tfvars`·상태 파일이 없는지.
- [ ] **Step 6:** `infra/README.md` 에 운영자 순서: `backend.hcl`·`terraform.tfvars` 작성(예시 복사) → `init -backend-config=backend.hcl` → `plan`(출력을 세션에 붙여 줌) → `apply` → **초기 설정만 기본 사용자 `postgres`(`cloudsqlsuperuser`)로**: 콘솔에서 `postgres` 비밀번호를 무작위로 재설정해 Cloud SQL Studio 로 접속, 아래 SQL 실행, 끝나면 비밀번호를 다시 무작위로 재설정해 버린다(두 재설정 모두 Admin Activity 에 남음. `CREATE EXTENSION pgaudit`·`ALTER ROLE … SET pgaudit.log` 는 `cloudsqlsuperuser` 가 필요하고 운영자는 그 역할에 넣지 않으므로, Codex #163). 실행할 SQL(`var.database_name` DB 에서: 앱 사용자를 그 DB 와 `public` 스키마의 소유자로(`ALTER DATABASE … OWNER TO`·`ALTER SCHEMA public OWNER TO` — 앱과 마이그레이션이 같은 소유자 역할, 설계 §5.3), 운영자에게 `GRANT "<앱 사용자>" TO "<운영자>"`(복원 때 `SET ROLE` 용, Task 8), `CREATE EXTENSION pgaudit`, `ALTER ROLE "<운영자 이메일>" SET pgaudit.log = 'all'`) → 시험 조회 1번 + 서비스 계정 가장 시험 1번(`gcloud auth print-access-token --impersonate-service-account=<앱 서비스 계정>`) → 로그 탐색기에서 **둘 다** 전용 버킷에 들어온 것 확인 → `log_bucket_locked = true` 로 `apply`. 이어서 **운영자 IAM 사용자로 Studio 에 다시 접속해** 일상 권한을 확인한다(`public` 테이블 조회는 되고, `ALTER ROLE` 은 거부). 기본 사용자 `postgres` 비밀번호는 저장하지 않는다. 복원 뒤 `REASSIGN OWNED` 가 필요할 때(Task 8)도 같은 방식으로 `postgres` 를 잠깐 쓴다.
- [ ] **Step 7:** lint, gate 시험, `/code-review`, PR(사람 확인 필요: `infra/`, `.github/scripts/human-gate.mjs`, `.gitignore`, `CLAUDE.md`).
- [ ] **Step 8 (운영자):** 머지 뒤 Step 6 순서로 적용. 세션은 붙여 준 `plan` 을 검토하고(지우는 자원 0, 비밀 값 없음), 적용 뒤 Task 7 신원으로 설정을 확인. `docs/access-rights.md` 에 단계별 줄.

### Task 7: 읽기 전용 신원 커넥터 (운영자 + 세션)

- [x] **Step 1 (운영자, 세션이 안내):** GCP 에서 원격 MCP 활성화(`gcloud beta services mcp enable sqladmin.googleapis.com`·`logging.googleapis.com` 등, 정확한 명령은 문서로), OAuth 클라이언트 생성 → claude.ai 설정 → 커넥터 → 사용자 지정 커넥터로 `https://sqladmin.googleapis.com/mcp`·`https://logging.googleapis.com/mcp` 를 읽기 전용 계정으로 연결.
- [x] **Step 2 (세션):** 새 세션에서 도구 목록을 받아 읽기 전용이 아닌 도구·SQL 실행 도구를 표로 정리하고, `.claude/settings.json` 에 그 도구 deny 를 더하는 PR(위험 경로). 연결된 도구로 시험: 인스턴스 설정 읽기 성공, SQL 실행 시도 → 거부, Data Access 로그 조회 → 결과 없음/거부. 하나라도 데이터가 보이면 커넥터를 끊고 사용자에게 알린다.
- 문서 확인(2026-12-03, Google Cloud MCP 문서)에서 바뀐 것:
  - 원격 MCP 는 그 API 를 켜면 함께 켜진다(`gcloud beta services mcp enable` 단계 없음). 도구 호출에는 `roles/mcp.toolUser`(`mcp.tools.call`)가 따로 필요하다.
  - IAM 거부 정책은 만들 수 없다: Deny Admin(`roles/iam.denyAdmin`)은 조직에만 줄 수 있고, `iam.denypolicies.create` 는 커스텀 역할에 넣을 수 없으며 Owner 에도 없다. 이 프로젝트는 조직이 없다. → `readonly_mcp_deny`·`google_iam_deny_policy` 를 지우고, `mcp.toolUser` 를 **읽기 도구 이름 허용 목록 조건**(`resource.service` + `api.getAttribute('mcp.googleapis.com/tool.name', '')`, 허용 정책에서 쓸 수 있는 속성)으로만 준다. 거부 목록보다 좁고, 새 도구는 저절로 거부된다.
  - Cloud SQL MCP 의 SQL 도구는 `execute_sql`·`execute_sql_readonly` 둘이고, 인스턴스가 `ALLOW_DATA_API` 여야 하며 `cloudsql.instances.executeSql`·`login` 이 필요하다. 읽기 전용 계정에는 둘 다 없고, 인스턴스는 `data_api_access = "DISALLOW_DATA_API"` 를 적어 둔다(비워도 같음). Cloud Logging MCP 도구 6개는 모두 읽기.
  - claude.ai 연결: Google Auth Platform 웹 클라이언트, 리디렉션 `https://claude.ai/api/mcp/auth_callback`. 외부·테스트 상태에 테스트 사용자를 읽기 전용 계정만 두면 다른 계정이 연결되지 않는 대신 갱신 토큰이 7일마다 만료된다(Google OAuth 문서).
  - 조직으로 옮기는 안(2026-12-03 사용자 결정: 지금은 안 옮김): 운영자 gmail 이 본인 도메인 Cloud Identity 조직의 조직 관리자이고, 조직 정책(기본 보안 6개)에 이 프로젝트를 막는 것은 없다. 옮기면 Deny Admin 을 스스로 받아 거부 정책을 프로젝트 전체(운영자 포함)에 걸 수 있지만 '조직 없음'으로는 고객지원 없이 되돌릴 수 없다. 도메인 슈퍼 관리자 계정(admin.google.com)에 지금 들어가지 못한다 — 그 계정도 조직 관리자를 가질 수 있으니 옮기기 전에 복구하고 2단계 인증을 켠다.
  - Step 2 의 deny 는 이름을 미리 정해(`GCP SQL` → `mcp__GCP_SQL__*`) 같은 PR 에 넣었다. 연결 뒤 세션이 실제 도구 이름과 대조한다.
- 결과(2026-12-03, #174 적용 뒤): 커넥터는 연결 직후 같은 세션의 ToolSearch 로 떴다(새 세션 불필요). 확인 내용은 `infra/README.md` '세션용 읽기 전용 커넥터' 4번. 쓰기 도구를 IAM 까지 보내 거부되는지는 세션에 도구가 없어 시험하지 못했다(앞 두 겹에서 막힘).
- [x] **Step 3:** (해당 없음 — 커넥터가 떴다) 커넥터가 클라우드 세션에 뜨지 않으면 신원 바인딩을 Terraform 에서 빼는 PR 을 내고 "운영자가 결과를 붙여 줌"으로 간다. `docs/access-rights.md` 에 결과.

### Task 8: 전환 (운영자, 세션이 진행 안내·확인)

**Files:**
- Create: `docs/runbooks/2026-12-db-seoul-cutover.md`(운영자 순서, 접속 정보 자리는 비움), `docs/access-log-review.md`(점검 기준과 점검 기록 표)
- Modify: `CLAUDE.md`(스택·환경의 Neon 프로덕션 문단, 프로덕션 접근 표), `docs/access-rights.md`(지금 권한 표)

- [x] **Step 1:** (#176) 런북 작성 — 설계 §5.7 1~7 을 명령으로. 핵심 값: 쓰기 멈춤 `ALTER DATABASE neondb SET default_transaction_read_only = on` + 연결 재시작, `pg_dump --schema=public --schema=drizzle --no-owner --no-privileges`(기본 COPY 형식, `--inserts` 금지), 복원은 Cloud Shell 에서 Auth Proxy + `psql` 로 **운영자 IAM 사용자**가 접속해 `SET ROLE "<앱 사용자>"` 한 뒤 실행 — 덤프가 `--no-owner` 라 복원한 객체는 실행 역할 소유가 되므로, 이렇게 해야 `public`·`drizzle` 스키마·테이블·시퀀스가 앱 역할 소유가 된다(Codex #163). pgAudit 기록의 사용자가 운영자로 남는지 확인하고, 안 되면 운영자로 복원한 뒤 `REASSIGN OWNED BY "<운영자>" TO "<앱 사용자>"` 로 넘긴다(그 실행도 기록됨). 이어서 **전환 전에 앱 역할로 확인**: Cloud Shell 에서 앱 서비스 계정을 가장해(기록됨) `drizzle.__drizzle_migrations` 조회와 `node scripts/migrate.mjs` 상당의 "적용할 것 없음", 테이블 하나 `SELECT count(*)`. 테이블별 `count(*)` 대조(숫자만 세션에), 덤프 파일 삭제, Vercel Production 에 `DB_CONNECTION=cloudsql` 과 Terraform 출력 다섯 값(`CLOUD_SQL_INSTANCE`·`CLOUD_SQL_DATABASE`·`CLOUD_SQL_IAM_USER`·`GCP_WIF_AUDIENCE`·`GCP_SERVICE_ACCOUNT_EMAIL`, Sensitive) → Neon 통합 연결 해제 → 재배포. 되돌리기: 24시간 안, Neon 읽기 전용 해제 + `DB_CONNECTION` 삭제 + 통합 재연결 + 재배포.
- 첫 적용(2026-12-03)에서 알게 된 것, 런북에 반영:
  - 운영자에게는 앱 서비스 계정 Token Creator 가 없다(프로젝트 Owner 에도 없음). 위 "앱 서비스 계정을 가장" 은 그 권한을 잠깐 주고(IAM 변경이 Admin Activity 로 버킷에 남음, `docs/access-rights.md` 한 줄) 끝나면 회수하는 단계가 필요하다. 거부된 가장은 감사 기록이 생기지 않는다.
  - Studio 로그인(`cloudsql.instances.login`)에는 `requestMetadata.callerIp` 가 없다. 접속지(제8조)를 무엇으로 남길지 정한다: Auth Proxy 로 붙을 때의 SQL Admin API 기록(`callerIp`), `postgres.log` 의 `host=`, 또는 Studio 를 쓰지 않는 운영 규칙. 고른 근거를 `docs/access-log-review.md` 에.
- 런북 작성(2026-12-03 세션, `docs/runbooks/2026-12-db-seoul-cutover.md`)에서 정한 것:
  - 접속지(사용자 결정): 운영자 DB 접속은 Auth Proxy + psql 만, Studio 는 쓰지 않는다. 접속지 칸은 전환 날 복원 접속 기록으로 확정(런북 11단계).
  - 앱 역할 확인(사용자 결정): 임시 Token Creator 를 주지 않고, 운영자 접속에서 `SET ROLE` 로 소유자·읽기를 확인한다. 서비스 계정 IAM 로그인과 Vercel OIDC 는 전환 빌드의 `migrate` 가 처음 확인한다(실패하면 옛 배포가 그대로라 되돌리기가 쉽다).
  - Neon 통합 해제(사용자 결정): 전환 때가 아니라 되돌리기 창(24시간) 뒤. 되돌리기는 Instant Rollback 또는 `DB_CONNECTION` 삭제 + 재배포.
  - 로컬 Postgres 로 덤프·복원을 미리 해 봄: `--schema=public` 을 주면 `pg_dump` 가 `CREATE SCHEMA public` 을 써 복원이 멈춘다 → 그 한 줄만 뺀다. `SET ROLE` 복원으로 모든 객체가 앱 역할 소유. 읽기 전용 DB 에서 `ALTER DATABASE … RESET` 은 먼저 그 세션의 `default_transaction_read_only = off` 가 필요하다.
  - 세션 확인: 첫 자동 백업 `STATUS_ATTEMPT_FAILED`(System Event) → 런북 0단계에 성공한 백업 확인, 복원 뒤 주문형 백업. Cloud SQL 사용자 생성·`postgres` 비밀번호 재설정은 `_Required` Admin Activity 에 없음 → 운영자가 확인: Data Access 로 접속기록 버킷에 들어옴(싱크 생성 16:46 KST 뒤 24줄이 프로젝트 범위와 같음, 그 전 첫 적용분은 `_Default` 에만). Vercel OIDC 설정은 세션 도구로 안 보여 운영자가 확인.
- [x] **Step 2:** (#176) `docs/access-log-review.md` — 주기(매월 1회 + 운영자 DB 접속 직후), 로그 탐색기 저장 쿼리 3개(pgAudit 운영자 문장, 소유자 조작 목록 — 설계 §5.6, lien·프로젝트 삭제), 점검 기준(안내서 비정상 행위 예시), 사후조치, "1인 운영이라 별도 부서 점검 불가", 점검 기록 표(날짜·결과·조치, 내용 없이).
- [x] **Step 3 (운영자):** (2026-12-04 금 낮에 실행 — 사용자 결정. 쓰기 멈춤 약 32분, 고친 것은 런북의 '실행에서 고침') 평일 새벽에 런북 실행. 세션은 단계마다 확인: Vercel 배포 READY·`get_runtime_errors`·통계 주소 숫자가 전환 전과 같음, Task 7 신원으로 인스턴스 연결 수·플래그.
- [x] **Step 4:** (2026-12-04, 접속지는 `cloudsql.instances.connect` 의 `callerIp`) 실제 로그로 필수 5항목 확인(운영자가 시험 조회 1번 → 로그 항목의 칸 이름만 세션에 알려 줌). 설계 §5.6 표를 실제 칸 이름으로 고치고 첫 점검 기록을 남긴다.
- [x] **Step 5:** (#189·#190) `CLAUDE.md`·`docs/access-rights.md`·런북을 PR(사람 확인 필요: `CLAUDE.md`). Neon 덤프·복원 기록을 PR 댓글과 권한 기록에.

### Task 9: 정리 (전환 1주 뒤)

- [x] **Step 1 (운영자):** (2026-12-04, 사용자 결정으로 전환 당일. Neon 의 7일 복구 보관 조건이고 같은 통합에 다른 프로젝트 DB 2개가 있어 통합 설치는 남김 — 런북 12단계) Neon 프로젝트 삭제(백업 포함), Vercel 의 Neon 통합 설치 정리. Neon 커넥터·`.claude/settings.json` Neon deny 는 그대로.
- [x] **Step 2:** `docs/access-rights.md` 줄, `CLAUDE.md` 에 남은 Neon 언급 정리(`db:studio` 등), `docs/status.md` '다음 할 일'·'알아 둘 것'(Cloud SQL·Terraform·런북·점검 위치), #147 에 "DB·함수 지역 서울 완료, 남은 것: 위탁·국외 이전 판정(#142)" 댓글, #142 에 §7 내용 댓글. #146 닫기.

---

## Self-review 메모

- 설계 §5.1→Task 2, §5.2·5.6·5.9·5.10→Task 3·6, §5.3→Task 5, §5.4·5.5→Task 4, §5.7→Task 8, §5.8→각 Task 의 권한 기록, §5.11→Task 6·7, §7·§9→Task 1·9.
- 코드 PR(Task 4·5)은 전환 전에 머지해도 프로덕션은 `DB_CONNECTION` 이 없어 Neon 으로 돈다. 전환은 환경 변수만 바꾼다.

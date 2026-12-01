# 운영자 접근 줄이기 (#139) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 클라우드 세션의 기본 DB 를 회원 데이터 없는 개발 브랜치로 바꾸고, 프로덕션은 통계 뷰(`stats` 스키마)와 그것만 읽는 `stats_reader` 역할로 보게 하며, 접근 규칙을 `CLAUDE.md` 에 적는다.

**Architecture:** DB 대상 고르기는 순수 함수 하나(`src/lib/db-target.ts`)가 맡고 `drizzle.config.ts` 와 개발용 스크립트가 모두 이것을 쓴다. 통계 뷰는 `schema.ts` 의 `pgSchema("stats")` 로 정의해 평소 마이그레이션으로 만든다. 권한(GRANT)은 Drizzle 이 만들지 않으니 개발 브랜치는 스크립트가, 프로덕션은 사용자가 SQL 편집기에서 한 번 준다.

**Tech Stack:** Next.js 16, Drizzle ORM 0.45 / drizzle-kit 0.31, Neon Postgres 18(`@neondatabase/serverless` neon-http), Node 22 타입 지우기(`.mjs` 가 `.ts` 를 바로 import), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-01-operator-access-design.md` (사용자 승인 2026-12-01). 계획과 함께 읽는다.

## Global Constraints

- 저장소는 공개다. 커밋·PR·이슈에 회원 내용, 접속 문자열, 비밀번호를 쓰지 않는다. 호스트를 출력할 때는 `new URL(u).hostname` 만.
- 개발 브랜치: `dev`(`br-wispy-wind-a1ctnjmj`), 호스트 `ep-floral-tooth-a1iadxpy-pooler.ap-southeast-1.aws.neon.tech`. 프로덕션 `main`(`br-shiny-lab-a1ug9vha`), 호스트 `ep-bitter-field-a17osuxw-pooler.ap-southeast-1.aws.neon.tech`. Neon `project_id` = `round-haze-44237754`.
- 프로덕션 쓰기는 `npm run db:migrate`(사람 확인 뒤)뿐이다. 이 계획의 모든 시험 데이터는 `dev` 에만 넣는다.
- `drizzle/**` 는 손으로 고치지 않는다(`npm run db:generate` 결과만). `npx drizzle-kit push` 금지.
- 개발용 명령은 `PROD_DATABASE_URL` 과 `DATABASE_URL` 이 둘 다 있고 엔드포인트가 다를 때만 돈다. `db:migrate` 는 `PROD_DATABASE_URL` 이 없으면 멈추고 `DATABASE_URL` 로 넘어가지 않는다.
- 통계 뷰 출력에는 사람 id, 여행 id, 자유 입력 칸(`title`·`notes`·`destination`·`label`·`memo`·`place`), 좌표, 이름·이메일, IP·User-Agent, 토큰, 금액이 없다. 날짜는 주 단위 이상, 퍼널 코호트는 월 단위.
- 뷰에 `security_invoker` 를 켜지 않는다.
- 새 의존성을 더하지 않는다(`tsx` 아님, Node 타입 지우기 사용).
- 사용자에게 보이는 문구(스크립트 오류 포함)는 한국어.
- 커밋 전 `npm run lint`, `npm run typecheck`, `npm test`.

## Review Focus

1. `DB_TARGET` 없이 `npx drizzle-kit migrate` 를 직접 돌림 → 어느 DB 에도 붙지 않고 멈춰야 한다(Task 1 테스트 `unknown target throws`).
2. `DATABASE_URL` 과 `PROD_DATABASE_URL` 이 같은 엔드포인트의 직접/풀러 주소(`ep-x` vs `ep-x-pooler`) → 다른 것으로 보면 안 된다(Task 1 테스트 `pooler and direct host are the same endpoint`).
3. `STATS_DATABASE_URL` 에 실수로 소유자 접속 정보를 넣음 → `npm run stats` 가 멈춰야 한다(Task 4 `assertStatsRole` 테스트).
4. 회원이 0명인 브랜치(지금의 `dev`)에서 뷰 조회 → 0 나누기 오류 없이 0 또는 null(Task 3 검증 1단계).
5. `db:reset:dev` 를 프로덕션 접속 정보로 돌림 → 스키마를 지우기 전에 멈춰야 한다(Task 2 는 Task 1 의 `resolveDbUrl(env, "dev")` 를 지우기 전에 부르고, Task 2 검증에서 `DATABASE_URL` 을 프로덕션 값으로 바꿔 한 번 돌려 본다).

---

### Task 0: 새 세션 시작 점검

설계 세션에서 바꾼 환경 변수가 들어왔는지 보고, 설계 세션 브랜치를 이어받는다.

- [ ] **Step 1: 호스트 확인**

Run: `node -e 'for (const k of ["DATABASE_URL","PROD_DATABASE_URL","STATS_DATABASE_URL"]) { const v=process.env[k]; console.log(k, v ? new URL(v).hostname : "(없음)") }'`
Expected: `DATABASE_URL ep-floral-tooth-…`, `PROD_DATABASE_URL ep-bitter-field-…`, `STATS_DATABASE_URL (없음)`. 다르면 멈추고 사용자에게 알린다.

- [ ] **Step 2: 설계 브랜치 이어받기**

Run: `git fetch origin ccr-5d912a0f-3tixpf && git merge --no-edit FETCH_HEAD`
Expected: 설계 문서와 이 계획이 작업 트리에 있다. 이 세션의 PR 을 연 뒤 PR #145(설계 초안)를 "새 PR 로 옮김" 댓글과 함께 닫는다.

### Task 1: DB 대상 고르기와 마이그레이션 명령

**Files:**
- Create: `src/lib/db-target.ts`
- Test: `src/lib/db-target.test.mjs`
- Modify: `drizzle.config.ts`, `package.json`(scripts), `.env.example`

**Interfaces:**
- Produces:
  - `type DbTarget = "prod" | "dev"`
  - `resolveDbUrl(env: Record<string, string | undefined>, target: string | undefined): string`: `"prod"` → `PROD_DATABASE_URL`(없으면 throw). `"dev"` → `DATABASE_URL`(둘 다 있고 `sameEndpoint` 가 false 일 때만, 아니면 throw). 그 밖 → throw.
  - `sameEndpoint(a: string, b: string): boolean`: 호스트 첫 마디에서 `-pooler` 를 떼고 비교한다.
  - `describeDbUrl(url: string): string`: `"<hostname><pathname>"`(비밀번호·사용자 없음).
  - 오류 메시지는 한국어이고 접속 문자열을 담지 않는다.

- [ ] **Step 1: 실패하는 테스트**

`src/lib/db-target.test.mjs`(`node:test`, `assert/strict`, `import … from "./db-target.ts"`). 예시 URL 은 가짜 호스트(`postgres://u:p@ep-prod-1-pooler.x.neon.tech/db` 등):
- `prod target returns PROD_DATABASE_URL`
- `prod target without PROD_DATABASE_URL throws` (`DATABASE_URL` 만 있어도 throw)
- `dev target returns DATABASE_URL when endpoints differ`
- `dev target throws without PROD_DATABASE_URL` (사용자 컴퓨터 상황)
- `dev target throws when endpoints are the same`
- `pooler and direct host are the same endpoint` (`ep-a-pooler.x` vs `ep-a.x` → `sameEndpoint` true, dev throw)
- `unknown target throws` (`undefined`, `""`, `"production"`)
- `describeDbUrl hides credentials` (결과에 `u`·`p` 없음, `ep-prod-1-pooler.x.neon.tech/db`)
- `error messages do not contain the url` (throw 된 message 에 비밀번호 문자열이 없음)

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: `db-target.ts` 를 찾지 못해 FAIL.

- [ ] **Step 3: `src/lib/db-target.ts` 구현** — 타입 지우기로 돌아야 하니 enum·namespace·매개변수 속성 같은 지울 수 없는 문법은 쓰지 않는다. `server-only` 를 import 하지 않는다(drizzle-kit·스크립트가 쓴다).

- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS.

- [ ] **Step 5: `drizzle.config.ts`·`package.json`·`.env.example`**
  - `drizzle.config.ts`: `dbCredentials.url` = `process.env.DB_TARGET` 이 있으면 `resolveDbUrl(process.env, process.env.DB_TARGET)`, 없으면 `""`(`db:generate` 는 DB 에 붙지 않음). URL 을 정했으면 `console.error("DB 대상: " + describeDbUrl(url))` 한 줄. `config({ path: ".env.local" })` 는 그대로 둔다.
  - scripts: `"db:migrate": "DB_TARGET=prod drizzle-kit migrate"`, `"db:migrate:dev": "DB_TARGET=dev drizzle-kit migrate"`, `"db:reset:dev": "node scripts/db-reset-dev.mjs"`(Task 2), `"stats": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/stats.mjs"`(Task 4). `db:studio` 는 그대로(대상 없음 → 붙지 않음, 쓰려면 `DB_TARGET=dev npm run db:studio`).
  - `.env.example`: `DATABASE_URL`(개발 브랜치), `PROD_DATABASE_URL`(마이그레이션 전용), `STATS_DATABASE_URL`(`stats_reader`, `npm run stats` 전용) 키와 한 줄 주석. 값은 비운다.

- [ ] **Step 6: 확인**
  - `npx drizzle-kit migrate`(대상 없음) → 접속 시도 없이 실패.
  - `npm run db:migrate:dev` → `DB 대상: ep-floral-tooth-…` 출력, 적용할 것 없음(이미 13개).
  - `npm run db:migrate` 는 돌리지 않는다.
  - `npm run lint && npm run typecheck`.

- [ ] **Step 7: Commit** — `git commit -m "DB 대상 고르기: db:migrate 는 PROD_DATABASE_URL, db:migrate:dev 는 개발 브랜치 (#139)"`

### Task 2: 개발 브랜치 되돌리기와 통계 권한 스크립트

**Files:**
- Create: `scripts/stats-grants.mjs`, `scripts/db-reset-dev.mjs`

**Interfaces:**
- Consumes: `resolveDbUrl`, `describeDbUrl` (Task 1).
- Produces:
  - `scripts/stats-grants.mjs` 가 export 하는 `STATS_GRANT_SQL: string[]`(아래 순서)와 `applyStatsGrants(sql, { createRole: boolean })`.
    1. (`createRole` 일 때) 역할이 없으면 `CREATE ROLE stats_reader NOLOGIN`. 개발 브랜치 전용이라 비밀번호가 없다.
    2. `GRANT USAGE ON SCHEMA stats TO stats_reader`
    3. `GRANT SELECT ON ALL TABLES IN SCHEMA stats TO stats_reader`
    4. `ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA stats GRANT SELECT ON TABLES TO stats_reader`
    5. (`createRole` 일 때) `GRANT stats_reader TO neondb_owner WITH INHERIT FALSE, SET TRUE`. Task 4 의 `--dev` 가 `SET ROLE` 로 시험할 수 있게 하고, 소유자가 역할 권한을 저절로 물려받지는 않는다.
  - 직접 실행 `node scripts/stats-grants.mjs` = 개발 브랜치에 `createRole: true` 로 적용(`resolveDbUrl(env,"dev")`).
  - `npm run db:reset:dev`: `resolveDbUrl(process.env, "dev")` → 대상 출력 → `DROP SCHEMA IF EXISTS stats CASCADE`, `DROP SCHEMA IF EXISTS drizzle CASCADE`, `DROP SCHEMA public CASCADE`, `CREATE SCHEMA public AUTHORIZATION pg_database_owner`, `GRANT USAGE ON SCHEMA public TO PUBLIC` → `npm run db:migrate:dev` 를 자식 프로세스로 → `stats_reader` 가 있으면 `applyStatsGrants(sql, { createRole: false })`. `neon_auth` 스키마는 건드리지 않는다.

- [ ] **Step 1: 두 스크립트 작성** — 둘 다 접속 전에 `resolveDbUrl(process.env, "dev")` 를 부른다. throw 되면 한국어 메시지만 내고 exit 1.

- [ ] **Step 2: 안전장치 확인** — Run: `DATABASE_URL="$PROD_DATABASE_URL" npm run db:reset:dev`
Expected: 지우기 전에 "같은 엔드포인트" 오류로 멈춘다. Neon MCP 로 `main` 의 `select count(*) from drizzle.__drizzle_migrations` 가 그대로 13 인지 본다.

- [ ] **Step 3: reset 확인** — Run: `npm run db:reset:dev`
Expected: 마이그레이션 0000–0012 적용. Neon MCP `compare_database_schema`(`branch_id` dev, `base_branch_id` main)에서 `public` 차이가 없다(`neon_auth` 소유자 표기 차이는 원래 있음). `drizzle.__drizzle_migrations` 13줄.

- [ ] **Step 4: Commit** — `git commit -m "개발 브랜치 되돌리기(db:reset:dev)와 통계 권한 스크립트 (#139)"`

`stats` 스키마는 Task 3 에서 생기므로 권한 스크립트 실행은 Task 3 Step 4 에서 한다.

### Task 3: 통계 뷰 (`stats` 스키마)

**Files:**
- Modify: `src/db/schema.ts`(파일 끝에 `// --- 운영 통계 (#139) ---` 절)
- Create(생성물): `drizzle/0013_*.sql`, `drizzle/meta/*`

**Interfaces:**
- Produces: `export const statsSchema = pgSchema("stats")` 과 아래 뷰. 칸 이름과 의미는 고정이고 SQL 은 구현자가 쓴다. 숫자 칸은 `bigint`(mode number) 또는 `numeric`, 비율은 0–1 의 `numeric`.

| export | 뷰 | 칸 |
|---|---|---|
| `statsTotals` | `stats.totals` | `metric text`, `value numeric` — metric: `users`, `trips`, `record_trips`, `places`, `schedule_items`, `budget_items`, `trip_members`, `trips_per_user`, `places_per_trip` |
| `statsWeeklySignups` | `stats.weekly_signups` | `week date`(월요일, `date_trunc('week', created_at)`), `signups bigint` |
| `statsActiveUsers` | `stats.active_users` | `window_days int`(7, 30), `users bigint` — `session.updated_at >= now() - n days` 인 서로 다른 `user_id` 수 |
| `statsFeatureUsage` | `stats.feature_usage` | `feature text`, `trips bigint`, `share numeric` — feature: `has_members`, `invite_link_created`(`invite_token_created_at` 있음), `budget_set`(`trip_budgets` 행), `personal_budget`(`trip_personal_budgets` 행), `personal_schedule`(`schedule_items.for_user_id` 있음), `expense_recorded`(`budget_items.actual_amount` 있음), `lodging`(`trip_bases` 행). 분모 = 기록 아닌 여행 수 |
| `statsTripLength` | `stats.trip_length` | `days_bucket text`(`1`, `2-3`, `4-7`, `8-14`, `15+`), `trips bigint` — `end_date - start_date + 1`, 기록 제외 |
| `statsTripCountries` | `stats.trip_countries` | `country_code text`(null 그대로), `trips bigint` — 기록 제외 |
| `statsPlaceRegions` | `stats.place_regions` | `country_place_id text`, `region_place_id text`, `places bigint` — 둘 다 null 인 묶음이 "지역 비어 있음" |
| `statsPlaceCategories` | `stats.place_categories` | `category text`, `places bigint` |
| `statsBudgetSetup` | `stats.budget_setup` | `mode text`, `currency text`, `trips bigint` |
| `statsFunnel` | `stats.funnel` | `cohort_month date`, `signed_up bigint`, `made_trip bigint`, `added_place bigint`, `invited bigint` — 단계는 사람 단위: 기록 아닌 여행의 주인 → 그 여행들 중 하나에 장소 → 그 여행들 중 하나에 `trip_members` 행 |

규칙: 기록 여행 = `trips.detached_at IS NOT NULL`. 0 으로 나누면 null(`nullif`). 출력 칸에 Global Constraints 의 금지 칸이 없다.

- [ ] **Step 1: 뷰 정의 작성** — `pgSchema`·`.view(name, columns).as(sql\`…\`)`. 바탕 테이블 이름은 `sql` 안에서 스키마 객체(`${trips}` 등)로 참조한다.

- [ ] **Step 2: 생성** — Run: `npm run db:generate`
Expected: `drizzle/0013_*.sql` 에 `CREATE SCHEMA "stats"` 와 `CREATE VIEW "stats"."…"` 10개만 있다. 다른 테이블 변경이 섞이면 멈춘다. 파일 전문을 PR 본문용으로 남긴다.

- [ ] **Step 3: 개발 브랜치 적용** — Run: `npm run db:migrate:dev` / Expected: 0013 적용.

- [ ] **Step 4: 권한** — Run: `node scripts/stats-grants.mjs` / Expected: 오류 없음.

- [ ] **Step 5: 빈 DB 검증** — Neon MCP `run_sql`(dev)로 뷰 10개를 하나씩 `select *` 한다. Expected: 오류 없음, `totals` 의 `users`=0, 비율 칸은 null(Review Focus 4).

- [ ] **Step 6: 고정 데이터 검증(dev 전용)** — scratchpad 스크립트(커밋 안 함)가 `resolveDbUrl(env,"dev")` 로 붙어, id·이메일 접두어 `stats-test-` / `@example.invalid` 로 아래를 넣는다.
  - 사람: A `2026-11-02`, B `2026-11-03`, C `2026-12-01` 가입. 세션: A `now()`, B `now() - 20 days`, C 없음.
  - 여행: T1(주인 A, 3일, `JP`, 멤버 B, 예산 `shared`/`KRW`, 장소 P1 `food` + 지역 ID 있음, P2 `sight` 지역 없음, 일정 1개 `for_user_id`=A), T2(주인 B, 1일, 나라 null), T3(주인 A, `detached_at` 있음).
  - 기대: `totals` users 3 · trips 2 · record_trips 1 · places 2 · schedule_items 1 · trip_members 1. `weekly_signups` `2026-11-02`→2, `2026-11-30`→1. `active_users` 7→1, 30→2. `feature_usage` has_members 1(0.5) · budget_set 1 · personal_schedule 1. `trip_length` `1`→1, `2-3`→1. `trip_countries` JP→1, null→1. `place_categories` food 1 · sight 1. `funnel` `2026-11-01`→(2,2,1,1), `2026-12-01`→(1,0,0,0).
  - 확인 뒤 `npm run db:reset:dev` 로 지운다(권한 다시 적용 포함).

- [ ] **Step 7: Commit** — `git commit -m "통계 뷰: stats 스키마 (#139)"`

### Task 4: `npm run stats`

**Files:**
- Create: `scripts/stats.mjs`, `scripts/stats-format.mjs`
- Test: `src/lib/stats-format.test.mjs`(테스트는 `src/**` 만 돈다, `../../scripts/stats-format.mjs` 를 import)

**Interfaces:**
- Consumes: `resolveDbUrl` (Task 1), `REGION_ROWS`(`src/lib/region-table.ts`), `indexRegions`·`regionLabel`(`src/lib/regions.ts`).
- Produces (`scripts/stats-format.mjs`):
  - `assertStatsRole(currentUser: string): void`: `"stats_reader"` 가 아니면 한국어 오류로 throw.
  - `labelRegionRows(rows, index): rows`: `place_regions` 행에 `region_name` 을 붙인다. 표에 없으면 `"(표에 없음)"`, 둘 다 null 이면 `"지역 비어 있음"`.
  - `formatTable(name: string, rows: object[]): string`: 뷰 이름 머리줄 + `console.table` 과 같은 칸. 행이 없으면 `(없음)`.

- [ ] **Step 1: 실패하는 테스트** — `assertStatsRole accepts stats_reader`, `assertStatsRole rejects neondb_owner`, `labelRegionRows names known ids`(테스트용 작은 ROWS 로 `indexRegions`), `labelRegionRows marks unknown and empty`, `formatTable prints (없음) for empty`.
- [ ] **Step 2: 실패 확인** — `npm test` FAIL.
- [ ] **Step 3: 구현** — `scripts/stats.mjs`:
  - 기본: `STATS_DATABASE_URL` 로 붙는다(없으면 한국어 오류). `select current_user` → `assertStatsRole`.
  - `--dev`: `resolveDbUrl(env,"dev")` 로 붙고, 매 조회를 `sql.transaction([sql\`set local role stats_reader\`, query])` 로 한다. current_user 검사도 같은 트랜잭션 안에서.
  - 뷰 목록은 `information_schema.views where table_schema = 'stats' order by table_name`. 각 뷰를 `select *` 해 `formatTable` 로 출력한다. 뷰 이름은 목록에서 온 값을 식별자로 따옴표 처리한다.
- [ ] **Step 4: 통과 확인** — `npm test` PASS.
- [ ] **Step 5: 실행 확인** — Run: `npm run stats -- --dev` / Expected: 뷰 10개 출력, `users` 0. `npm run stats`(변수 없음) → 한국어 오류.
- [ ] **Step 6: Commit** — `git commit -m "npm run stats: 통계 역할로 뷰 출력 (#139)"`

### Task 5: 통계 역할이 원본을 못 읽는지 (dev)

**Files:** 없음(검증만, 결과는 PR 본문).

- [ ] **Step 1** — dev 에서 `set local role stats_reader` 트랜잭션으로 각각 실행한다(Task 4 `--dev` 와 같은 방식의 scratchpad 스크립트).
  - `select * from stats.totals` → 성공
  - `select 1 from public."user" limit 1`, `public.trips`, `public.session`, `public.account`, `neon_auth."user"` → 모두 `permission denied`
  - `select count(*) from pg_stats where schemaname = 'public'` → 0
  - `select pg_has_role('stats_reader','pg_read_all_data','member'), pg_has_role('stats_reader','neon_superuser','member')` → 둘 다 false
- [ ] **Step 2** — 결과 표를 PR 본문 "권한 확인"에 옮긴다.

### Task 6: 규칙과 문서

**Files:**
- Modify: `CLAUDE.md`('환경', '명령', '규칙', '작업 흐름'의 마이그레이션 PR), `docs/status.md`
- 이슈: '원본 조회 기록'

내용은 설계 §5.6·§5.7 을 그대로 옮긴다. 빠뜨리기 쉬운 것:
- [ ] **Step 1: `CLAUDE.md`**
  - 환경: `DATABASE_URL`=개발 브랜치, `PROD_DATABASE_URL`(`db:migrate` 전용), `STATS_DATABASE_URL`(`npm run stats`). 호스트 확인 한 줄은 세 변수 모두. `preview/*` 는 회원 데이터 복사본.
  - 명령: `db:migrate`(프로덕션) / `db:migrate:dev` / `db:reset:dev` / `stats` / `stats -- --dev`.
  - 규칙: 프로덕션 조회 규칙(평소·예외·데이터 직접 수정 직전 확인·기록·토큰·IP 금지). 통계 뷰만 다시 만드는 `DROP VIEW` 는 파괴적 마이그레이션이 아님.
  - 작업 흐름: 마이그레이션 PR 은 PR 전에 `db:migrate:dev` 로 먼저 적용해 본다.
- [ ] **Step 2: `docs/status.md`**
  - '다음 할 일' 의 "#139 가 끝나기 전에도…" 줄 삭제.
  - '로그인한 화면의 브라우저 확인', '소유권 브라우저 확인'을 개발 브랜치 기준으로 고친다(SQL 전문 확인 절차 삭제, 스크립트는 `resolveDbUrl(env,"dev")` 로 붙음).
  - '알아 둘 것': schema-only 브랜치에는 적용 기록이 없음(`db:reset:dev` 또는 기록 복사), 뷰 의존성 때문에 칸 삭제·타입 변경 마이그레이션은 같은 마이그레이션에서 뷰를 고쳐야 함(drizzle-kit 0.31 이 뷰를 바꿀 때 무엇을 만드는지 Task 3 에서 본 결과), 통계 역할 확인(Task 5).
- [ ] **Step 3: 이슈** — 제목 "원본 조회 기록"(라벨 없음). 본문에 기록 형식(설계 §5.6 의 적는 것 / 적지 않는 것)과 "저장소가 공개라 회원 내용·id 를 쓰지 않는다".
- [ ] **Step 4:** `npm run lint` → Commit `git commit -m "docs: 프로덕션 조회 규칙과 개발 브랜치 절차 (#139)"`

### Task 7: PR 과 프로덕션 적용

`CLAUDE.md` 작업 흐름의 마이그레이션 PR 절차를 따른다. 자동 머지는 적용 성공 뒤에만 켠다.

- [ ] **Step 1: PR** — draft. 본문 맨 위 "사람 확인 필요"(위험 경로: `drizzle/**`, `schema.ts`, `drizzle.config.ts`, `package.json`, `.env.example`, `CLAUDE.md`). `Closes #139`. 0013 SQL 전문, 파괴적 여부(아님), "옛 코드와 새 DB"(설계 §6: 둘 다 안전), 권한 확인 표(Task 5), **사용자가 프로덕션에서 실행할 SQL**(아래), "남은 지적". PR #145 를 닫는다.
- [ ] **Step 2: 리뷰** — `/code-review`, `/security-review`(접근 권한 코드). 막는 지적 0건 → draft 해제 → Codex 결과 확인.
- [ ] **Step 3: 사람 승인 뒤 적용** — `human-approved` 확인 → 실행 직전 사용자 확인 → `npm run db:migrate` → `DB 대상: ep-bitter-field-…` 출력과 0013 적용 확인.
- [ ] **Step 4: 사용자 SQL(프로덕션)** — 사용자에게 Neon SQL 편집기(`main`, `neondb_owner`)에서 실행할 블록을 준다. 비밀번호는 사용자가 정한다(긴 무작위 문자열).
  ```sql
  CREATE ROLE stats_reader LOGIN PASSWORD '<직접 정한 비밀번호>';
  GRANT USAGE ON SCHEMA stats TO stats_reader;
  GRANT SELECT ON ALL TABLES IN SCHEMA stats TO stats_reader;
  ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA stats GRANT SELECT ON TABLES TO stats_reader;
  ```
  그다음 사용자는 `STATS_DATABASE_URL` 을 클라우드 환경에 넣는다. 형식은 `main` pooled 주소에서 사용자·비밀번호만 `stats_reader`·직접 정한 비밀번호로 바꾼 것이다. 새 세션부터 들어온다.
- [ ] **Step 5: 프로덕션 권한 확인(소유자, Neon MCP)** — `has_table_privilege('stats_reader','stats.totals','select')` true, `has_table_privilege('stats_reader','public.user','select')`·`'public.trips'` false, `pg_has_role('stats_reader','pg_read_all_data','member')` false. 통과하면 자동 머지(검사가 이미 끝났으면 squash 머지).
- [ ] **Step 6: 배포 확인** — 머지 커밋, READY, 런타임 오류를 PR 댓글로. `docs/status.md` '다음 할 일' 갱신(#141 다음). 사용자가 해 볼 것("새 세션에서 `npm run stats` 가 프로덕션 통계를 내는지")은 #117 에 더한다.

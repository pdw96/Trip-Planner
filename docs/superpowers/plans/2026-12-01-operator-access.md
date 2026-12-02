# 운영자 접근 줄이기 (#139) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 클라우드 세션이 프로덕션 회원 데이터에 상시로 닿지 않게 하고, 통계는 앱의 집계 주소로 보며, 프로덕션 마이그레이션은 Vercel 프로덕션 빌드가 잠금을 걸고 적용하게 한다. 권한 기록 문서와 규칙도 갖춘다.

**Architecture:** DB 대상 판정은 순수 함수 하나(`src/lib/db-target.ts`)가 맡고, `scripts/migrate.mjs`(배포·개발)와 `scripts/db-reset-dev.mjs` 가 쓴다. 통계는 `src/db/queries/stats.ts`(SQL 집계)와 `src/lib/stats-shape.ts`(순수 가공)로 나누고, Route Handler `GET /api/internal/stats` 가 열쇠를 확인한 뒤 하루 단위로 캐시한 결과를 돌려준다. 막는 장치의 대부분은 사용자의 대시보드·커넥터 설정이다(Task 6).

**Tech Stack:** Next.js 16(`cacheComponents: true`, `'use cache'`), Drizzle ORM 0.45(`drizzle-orm/neon-serverless` migrator), `@neondatabase/serverless` 1.2(`Pool`/`Client` WebSocket, Node 전역 `WebSocket`), Node 22+ 타입 지우기, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-01-operator-access-design.md`(3차 설계, 사용자 승인 2026-12-02). 계획과 함께 읽는다.

## Global Constraints

- 저장소는 공개다. 커밋·PR·이슈에 회원 내용, 접속 문자열, 비밀번호, **프로덕션 호스트 이름**을 쓰지 않는다. 개발 브랜치 호스트(`ep-floral-tooth-a1iadxpy`)는 적어도 된다.
- 세션의 `DATABASE_URL` 은 개발 브랜치 `dev`(`br-wispy-wind-a1ctnjmj`)다. 시험 데이터는 여기에만 넣는다. 세션에는 프로덕션 접속 정보가 없다(있으면 멈추고 사용자에게 알린다).
- 이번 이슈에는 마이그레이션이 없다. `src/db/schema.ts`·`drizzle/**` 를 바꾸지 않는다.
- 새 의존성을 더하지 않는다.
- 통계 응답에는 사람 id, 여행 id, 자유 입력 칸(`title`·`notes`·`destination`·`label`·`memo`·`place`), 좌표, 이름·이메일, IP·User-Agent, 토큰, 금액, 사람별 행이 없다. 날짜는 주 단위 이상, 퍼널은 월 단위. 값은 한국 시간 날짜당 한 번만 바뀐다. 집계는 SQL 안에서 끝낸다.
- 빌드 로그에 프로덕션 호스트를 출력하지 않는다(배포 모드는 "프로덕션" 이라는 말만).
- 사용자에게 보이는 문구(스크립트 오류 포함)는 한국어.
- 커밋 전 `npm run lint`, `npm run typecheck`, `npm test`. 게이트 스크립트를 고치면 `node --test '.github/scripts/*.test.mjs'`.
- 권한이 바뀌는 일을 하거나 안내하면 `docs/access-rights.md` 에 한 줄을 더한다(설계 §5.10).

## Review Focus

1. 프리뷰 빌드(`VERCEL_ENV=preview`) → 마이그레이션을 건너뛰고 빌드는 성공해야 한다(Task 1 `deploy mode skips outside production`).
2. 프로덕션 빌드인데 `DATABASE_URL_UNPOOLED` 가 없음 → 조용히 건너뛰지 말고 빌드를 실패시켜야 한다(Task 1 `deploy mode in production requires DATABASE_URL_UNPOOLED`).
3. 사용자 컴퓨터처럼 `DATABASE_URL` 이 프로덕션인 곳에서 `npm run db:migrate`·`db:reset:dev` → 붙기 전에 멈춰야 한다(Task 1 `dev mode refuses non-dev host`, Task 2 Step 3).
4. 통계 주소에 열쇠 없이, 틀린 열쇠로, 또는 `STATS_API_KEY` 가 비어 있는 배포에서 요청 → 404 여야 한다(Task 3 `keyMatches` 테스트).
5. 두 마이그레이션이 동시에 돎 → 잠금으로 차례로 돌아야 한다(Task 2 Step 5). 회원이 0명인 DB 에서 통계 → 0 나누기 없이 0/null(Task 3 Step 7).

---

### Task 0: 새 세션 시작 점검

- [ ] **Step 1: 환경 변수** — Run: `node -e 'for (const k of ["DATABASE_URL","PROD_DATABASE_URL","STATS_DATABASE_URL"]) { const v=process.env[k]; console.log(k, v ? new URL(v).hostname : "(없음)") }'`
Expected: `DATABASE_URL ep-floral-tooth-a1iadxpy-pooler…`, 나머지 `(없음)`. `PROD_DATABASE_URL` 이 있으면 사용자에게 삭제를 요청하고 기다린다(설계 §6 순서 1).
- [ ] **Step 2: 설계 브랜치 이어받기** — Run: `git fetch origin ccr-5d912a0f-3tixpf && git merge --no-edit FETCH_HEAD`. 이 세션의 PR 을 연 뒤 PR #145 를 "새 PR 로 옮김" 댓글과 함께 닫는다.
- [ ] **Step 3: 사용자 점검 결과 받기**(설계 §5.9): GitHub Actions secrets, Codex 환경, 다른 클라우드 환경, Vercel 빌드 로그 보호. 결과를 `docs/access-rights.md`(Task 5)에 적을 메모로 남긴다.

### Task 1: DB 대상 판정

**Files:**
- Create: `src/lib/db-target.ts`
- Test: `src/lib/db-target.test.mjs`

**Interfaces:**
- Produces:
  - `export const DEV_ENDPOINT_IDS: readonly string[]` = `["ep-floral-tooth-a1iadxpy"]`
  - `export function endpointId(url: string): string` — 호스트 첫 마디에서 끝의 `-pooler` 를 뗀 값.
  - `export function isDevDatabase(url: string): boolean`
  - `export function unpooledUrl(url: string): string` — 호스트 첫 마디의 `-pooler` 를 뺀 URL(나머지 그대로).
  - `export type MigrationTarget = { kind: "skip"; reason: string } | { kind: "apply"; url: string; label: string }`
  - `export function resolveMigrationTarget(env: Record<string, string | undefined>, mode: "deploy" | "dev"): MigrationTarget`
    - `deploy`: `env.VERCEL_ENV !== "production"` 이면 `{ kind: "skip", reason: "프로덕션 빌드가 아니라 마이그레이션을 건너뜀" }`. production 이면 `DATABASE_URL_UNPOOLED` 가 없을 때 throw, 있으면 `{ kind: "apply", url, label: "프로덕션" }`.
    - `dev`: `DATABASE_URL` 이 없거나 `isDevDatabase` 가 false 면 throw. 아니면 `{ kind: "apply", url: unpooledUrl(DATABASE_URL), label: <호스트> }`.
  - 오류 메시지는 한국어이고 URL 을 담지 않는다. 타입 지우기로 돌아야 하니 enum 같은 지울 수 없는 문법을 쓰지 않는다. `server-only` 를 import 하지 않는다.

- [ ] **Step 1: 실패하는 테스트**(`node:test`, `assert/strict`, `import … from "./db-target.ts"`, 가짜 URL: `postgres://u:pw@ep-floral-tooth-a1iadxpy-pooler.x.neon.tech/db`, `postgres://u:pw@ep-prod-0000-pooler.x.neon.tech/db`)
  - `endpointId strips -pooler`
  - `isDevDatabase accepts dev pooled and direct host`
  - `isDevDatabase rejects other host`
  - `unpooledUrl removes -pooler only from the host` (경로·사용자 그대로)
  - `deploy mode skips outside production` (`VERCEL_ENV` 없음, `"preview"`, `"development"` → `kind: "skip"`)
  - `deploy mode in production requires DATABASE_URL_UNPOOLED` (throw)
  - `deploy mode in production applies with label 프로덕션` (`url` 은 `DATABASE_URL_UNPOOLED` 그대로)
  - `dev mode refuses non-dev host` (throw, 사용자 컴퓨터 상황)
  - `dev mode refuses missing DATABASE_URL`
  - `dev mode applies unpooled dev url`
  - `errors do not contain the password` (throw 된 message 에 `pw` 없음)
- [ ] **Step 2: 실패 확인** — `npm test` FAIL(모듈 없음).
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — `npm test` PASS.
- [ ] **Step 5: Commit** — `git commit -m "DB 대상 판정: 배포는 프로덕션 빌드만, 개발 명령은 dev 브랜치만 (#139)"`

### Task 2: 마이그레이션 스크립트와 개발 브랜치 되돌리기

**Files:**
- Create: `scripts/migrate.mjs`, `scripts/db-reset-dev.mjs`
- Modify: `package.json`(scripts)

**Interfaces:**
- Consumes: `resolveMigrationTarget`, `DEV_ENDPOINT_IDS`(Task 1). 두 스크립트는 `../src/lib/db-target.ts` 를 import 한다.
- Produces: `npm run db:migrate`(개발), `node scripts/migrate.mjs --deploy`(배포), `npm run db:reset:dev`, `vercel-build`.

- [ ] **Step 1: `scripts/migrate.mjs`**
  - `resolveMigrationTarget(process.env, argv 에 --deploy 가 있으면 "deploy" 아니면 "dev")`. `skip` 이면 사유를 출력하고 exit 0. throw 는 한국어 메시지 출력 후 exit 1.
  - 시작 줄: `migrate: 대상 <label>`.
  - `neonConfig.webSocketConstructor = globalThis.WebSocket`. `Client`(연결 하나)로 붙어 `select pg_advisory_lock(<고정 키>)` → 적용 전 `drizzle.__drizzle_migrations` 의 `created_at` 목록(스키마가 없으면 빈 목록) → `drizzle({ client })` + `migrate(db, { migrationsFolder: "drizzle" })`(`drizzle-orm/neon-serverless/migrator`) → 적용 뒤 목록 → 새로 생긴 `created_at` 을 `drizzle/meta/_journal.json` 의 `entries[].when` 과 맞춰 `tag` 출력. 없으면 `migrate: 적용할 것 없음` → `pg_advisory_unlock` → `client.end()`. 오류가 나도 잠금 해제·연결 종료를 `finally` 로 한다.
  - 잠금 키는 상수 하나(빌더가 정함, 코드에 이유 한 줄).
- [ ] **Step 2: `scripts/db-reset-dev.mjs`** — `resolveMigrationTarget(env, "dev")` 를 **붙기 전에** 부른다 → `DROP SCHEMA IF EXISTS drizzle CASCADE`, `DROP SCHEMA public CASCADE`, `CREATE SCHEMA public AUTHORIZATION pg_database_owner`, `GRANT USAGE ON SCHEMA public TO PUBLIC` → 자식 프로세스로 `node scripts/migrate.mjs`. `neon_auth` 는 건드리지 않는다.
- [ ] **Step 3: 안전장치 확인** — Run: `DATABASE_URL='postgres://u:pw@ep-prod-0000-pooler.x.neon.tech/db' npm run db:reset:dev` 와 `… npm run db:migrate`
Expected: 둘 다 접속 시도 없이 한국어 오류, exit 1.
- [ ] **Step 4: 개발 브랜치 확인** — `npm run db:migrate` → `migrate: 대상 ep-floral-tooth-…`, `적용할 것 없음`. `npm run db:reset:dev` → 0000–0012 적용 출력. Neon MCP `compare_database_schema`(dev vs main)에서 `public` 차이 없음.
- [ ] **Step 5: 잠금 확인** — `npm run db:reset:dev` 뒤 `npm run db:migrate & npm run db:migrate & wait` 를 두 번째 reset 직후(적용할 것이 있는 상태)에 돌린다. Expected: 하나가 0000–0012 를 적용하고 다른 하나는 기다린 뒤 "적용할 것 없음". 오류 없음.
- [ ] **Step 6: `package.json`** — `"vercel-build": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/migrate.mjs --deploy && next build"`, `"db:migrate": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/migrate.mjs"`, `"db:reset:dev": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/db-reset-dev.mjs"`. `build` 는 그대로. `VERCEL_ENV` 없이 `npm run vercel-build` 를 돌려 "건너뜀" 뒤 `next build` 가 도는지 본다.
- [ ] **Step 7: Commit** — `git commit -m "마이그레이션: Vercel 프로덕션 빌드가 잠금을 걸고 적용, dev 되돌리기 (#139)"`

### Task 3: 통계 주소

**Files:**
- Create: `src/lib/stats-shape.ts`, `src/db/queries/stats.ts`, `src/app/api/internal/stats/route.ts`
- Test: `src/lib/stats-shape.test.mjs`

**Interfaces:**
- Produces (`src/lib/stats-shape.ts`, 순수, `server-only` 없음):
  - `export function kstDate(now: Date): string` — 한국 시간 `YYYY-MM-DD`.
  - `export function keyMatches(given: string | null, expected: string | undefined): boolean` — `expected` 가 비었거나 `given` 이 없으면 false. 같은지는 두 값의 SHA-256 을 `timingSafeEqual` 로 비교.
  - `export type StatsRaw` — SQL 결과 그대로(아래 표의 원재료, 지역은 Place ID).
  - `export type StatsResponse` — 응답 JSON(설계 §5.2 표의 키 + `asOfDate`).
  - `export function shapeStats(raw: StatsRaw, labelRegion: (ids: { countryPlaceId: string | null; regionPlaceId: string | null; cityPlaceId: null }) => string, asOfDate: string): StatsResponse` — 지역을 이름으로 바꾸고 같은 이름은 합친다. 둘 다 null 이면 "지역 비어 있음". 비율은 분모 0 이면 null.
- Produces (`src/db/queries/stats.ts`, `import "server-only"`): `export async function loadStatsRaw(): Promise<StatsRaw>`. 맨 위에 한 줄: 사용자 범위가 아닌 집계 전용이라 `userId` 를 받지 않는다(`CLAUDE.md` 예외).
- Produces (route): `GET` — `keyMatches(request.headers.get("x-stats-key"), process.env.STATS_API_KEY)` 가 false 면 404(본문 없음). 맞으면 `getDailyStats(kstDate(new Date()))` 결과를 `Cache-Control: no-store` 로. `getDailyStats(asOfDate: string)` 는 `'use cache'` + `cacheLife`(하루)로 감싼다. 구현 전에 `node_modules/next/dist/docs/` 의 `use cache`·`cacheLife`·Route Handler 문서를 읽는다(`AGENTS.md`). 지역 이름은 `placeRegionLabel`(`src/lib/region-lookup.ts`).

응답 키(설계 §5.2): `asOfDate`, `totals`, `weeklySignups`, `activeUsers`, `featureUsage`, `tripLength`, `tripCountries`, `placeRegions`, `placeCategories`, `budgetSetup`, `funnel`. 퍼널 단계는 사람 단위다. 기록 아닌 여행의 주인 → 그 여행들 중 하나에 장소 → 그 여행들 중 하나에 `trip_members` 행.

- [ ] **Step 1: 실패하는 테스트**(`src/lib/stats-shape.test.mjs`)
  - `kstDate uses Asia/Seoul` (`2026-12-01T15:30:00Z` → `2026-12-02`, `2026-12-01T14:59:00Z` → `2026-12-01`)
  - `keyMatches rejects missing given`, `keyMatches rejects empty expected`, `keyMatches rejects different key`, `keyMatches accepts same key`
  - `shapeStats names regions and merges same name`
  - `shapeStats marks empty region` (`"지역 비어 있음"`)
  - `shapeStats returns null share when no trips`
  - `shapeStats output has no id-like fields` (응답을 JSON 으로 바꿔 `PlaceId`·`userId`·`tripId`·`email` 이 없는지)
- [ ] **Step 2: 실패 확인** — `npm test` FAIL.
- [ ] **Step 3: `stats-shape.ts` 구현** → `npm test` PASS.
- [ ] **Step 4: `stats.ts` 쿼리 구현** — 집계를 SQL 안에서 끝낸다. 기록 여행 = `trips.detached_at IS NOT NULL`. 주 = `date_trunc('week', …)`, 월 = `date_trunc('month', …)`. 활동 = `session.updated_at >= now() - interval 'N days'` 인 서로 다른 `user_id`.
- [ ] **Step 5: route 구현.**
- [ ] **Step 6: `npm run lint && npm run typecheck && npm test`.**
- [ ] **Step 7: 빈 DB 확인** — `STATS_API_KEY=test npm run dev` 를 띄우고 `curl -s -H 'x-stats-key: test' localhost:3000/api/internal/stats` → 오류 없음, `totals` 의 가입자 0, 비율 null. 열쇠 없이·틀린 열쇠로 → 404. `STATS_API_KEY` 없이 띄운 서버 → 열쇠를 보내도 404.
- [ ] **Step 8: 고정 데이터 확인(dev 전용, scratchpad 스크립트, 커밋 안 함)** — 스크립트는 붙기 전에 `resolveMigrationTarget(process.env, "dev")` 를 부른다. id 접두어 `stats-test-`, 이메일 `@example.invalid` 로 넣는다.
  - 사람: A `2026-11-02`, B `2026-11-03`, C `2026-12-01` 가입. 세션: A `now()`, B `now() - 20 days`, C 없음.
  - 여행: T1(주인 A, 3일, `JP`, 멤버 B, 예산 `shared`/`KRW`, 장소 P1 `food` + 지역 ID 있음, P2 `sight` 지역 없음, 일정 1개 `for_user_id`=A), T2(주인 B, 1일, 나라 null), T3(주인 A, `detached_at` 있음).
  - 기대: totals 가입자 3 · 여행 2 · 기록 1 · 장소 2 · 일정 1 · 멤버 1. weeklySignups `2026-11-02`→2, `2026-11-30`→1. activeUsers 7일 1 · 30일 2. featureUsage 함께하는 사람 1(0.5) · 예산 1 · 나만 일정 1. tripLength `1`→1, `2-3`→1. tripCountries `JP`→1, null→1. placeCategories food 1 · sight 1. placeRegions 비어 있음 1. funnel `2026-11`→(2, 2, 1, 1), `2026-12`→(1, 0, 0, 0).
  - 같은 날 다시 불러도 값이 같은지(캐시) 본다. 끝나면 `npm run db:reset:dev`.
- [ ] **Step 9: Commit** — `git commit -m "통계 주소: 집계만, 하루 단위, 열쇠 없으면 404 (#139)"`

### Task 4: 위험 경로 게이트

**Files:**
- Modify: `.github/scripts/human-gate.mjs`(`RISKY_FILES`, `RISKY_PREFIXES`), `.github/scripts/human-gate.test.mjs`

- [ ] **Step 1: 테스트 추가** — `isRisky` 가 true 여야 하는 경로: `scripts/migrate.mjs`, `scripts/db-reset-dev.mjs`, `src/lib/db-target.ts`, `src/db/queries/stats.ts`, `src/app/api/internal/stats/route.ts`, `vercel.ts`, `vercel.mjs`. false 여야 하는 경로: `src/lib/stats-shape.ts`, `docs/access-rights.md`.
- [ ] **Step 2: 실패 확인** — `node --test '.github/scripts/*.test.mjs'` FAIL.
- [ ] **Step 3: 목록에 더함** — `RISKY_FILES` 에 파일 6개, `RISKY_PREFIXES` 에 `src/app/api/internal/`.
- [ ] **Step 4: 통과 확인** → Commit `git commit -m "위험 경로에 마이그레이션·DB 대상·통계 주소 추가 (#139)"`

`stats-shape.ts` 를 위험 경로에서 뺀 이유: 순수 가공이고 테스트가 막는다. 응답에 원본이 섞일 길은 SQL(`stats.ts`)과 route 에 있다.

### Task 5: 규칙과 문서

**Files:**
- Create: `docs/access-rights.md`
- Modify: `CLAUDE.md`, `docs/status.md`, `.env.example`

- [ ] **Step 1: `docs/access-rights.md`**(설계 §5.10) — 맨 위에 근거(고시 제5조③, 최소 3년, git 기록이 보관 수단)와 "접속 정보·비밀번호·프로덕션 호스트는 적지 않는다". "지금 권한" 표(운영자 / Claude 세션 / 앱 서버 / Vercel 빌드). "변경 내역"에 2026-12-01~ 항목: `dev` 생성, `dev` 비밀번호 재설정, 세션 `DATABASE_URL` → `dev`, `PROD_DATABASE_URL` 추가·삭제, 그리고 Task 6·7 에서 생기는 것(그때 더함).
- [ ] **Step 2: `CLAUDE.md`**(설계 §5.6) — 환경(세션 DB = dev, 프로덕션 접속 정보는 Vercel 에만, dev 를 다시 만들 때 할 일), 명령(`db:migrate`·`db:reset:dev`·`vercel-build`, 통계 `curl`), 프로덕션 접근(막는 장치 표와 남는 것, 커넥터 허용 목록을 넓혀 달라고 하지 않음), 데이터 수정은 운영자가 콘솔에서, 기계용 Route Handler 예외, 마이그레이션 PR 절차(dev 먼저 → `human-approved` → 머지 → 빌드 적용 → 빌드 로그 확인), 칸·테이블 삭제는 PR 두 개, '적용 안 된 마이그레이션' 절 폐지, 위험 경로 목록, 권한 기록 규칙. 지금 `CLAUDE.md` 의 `db:migrate`(프로덕션)·"실행 직전 사람 확인" 문장을 새 절차로 바꾼다.
- [ ] **Step 3: `docs/status.md`** — '다음 할 일' 의 "#139 가 끝나기 전에도…" 줄 삭제, #146·#147 추가. '로그인한 화면의 브라우저 확인'·'소유권 브라우저 확인'을 dev 기준으로(넣기·지우기 SQL 확인 절차 삭제, 스크립트는 `resolveMigrationTarget(env, "dev")` 로 붙음). '알아 둘 것': dev(schema-only 에는 적용 기록이 없음 → `db:reset:dev`, 비밀번호 재설정), 통계 보는 법, 커넥터 허용 목록, 마이그레이션 적용 확인은 빌드 로그.
- [ ] **Step 4: `.env.example`** — `DATABASE_URL`(주석: 클라우드 세션은 개발 브랜치, 프로덕션 값은 Vercel 에만), `STATS_API_KEY`(주석: 통계 주소 열쇠, Production 에만).
- [ ] **Step 5:** `npm run lint` → Commit `git commit -m "docs: 프로덕션 접근 규칙, 권한 기록, 마이그레이션 절차 (#139)"`

### Task 6: 사용자 설정과 확인 (세션 밖 통제)

순서가 중요하다. 각 단계에서 사용자에게 화면 위치를 안내하고, 끝나면 세션이 확인하고, `docs/access-rights.md` 에 한 줄을 더한다.

- [ ] **Step 1: Neon 통합의 Preview 해제**(설계 §5.7) — 구현 세션이 Vercel 문서(`search_vercel_documentation`)로 Storage → Neon 저장소 → 연결된 프로젝트에서 환경을 고르는 화면을 확인해 안내한다. 사용자가 Production 만 남기고 "프리뷰마다 DB 브랜치 만들기"를 끈다.
- [ ] **Step 2: 확인** — Vercel MCP `filter_project_envs`(`decrypt: "false"`)로 통합 변수 전체(`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PGHOST`·`PGHOST_UNPOOLED`·`PGUSER`·`PGPASSWORD`·`PGDATABASE`, `POSTGRES_*`, `NEON_*`, `VITE_NEON_AUTH_URL`)의 `target` 이 `["production"]` 뿐인지 본다. 남은 `preview/*` Neon 브랜치가 있으면 사용자에게 지우기를 요청한다.
- [ ] **Step 3: 커넥터 허용 목록**(설계 §5.3) — 사용자가 `claude.ai/customize/connectors` 에서 Neon·Vercel 도구를 허용 목록대로 설정한다. 정확한 도구 이름은 그 화면 기준으로 맞춘다.
- [ ] **Step 4: 확인** — 차단돼야 할 도구를 하나씩 부른다: Neon `run_sql`(dev 대상, `select 1`), `list_slow_queries`, `inspect_database`. Vercel `create_deployment`(인자 없이), `filter_project_envs`. 모두 "꺼짐/허용 안 됨"으로 거절돼야 한다. 허용 도구(`list_branches`, `list_deployments`)는 동작해야 한다.
- [ ] **Step 5: 통계 열쇠** — 사용자가 열쇠를 정해(긴 무작위 문자열) Vercel Production 에 `STATS_API_KEY`(Sensitive)로 넣는다. 세션은 `request_credential` 로 프로덕션 앱 호스트(`trip-planner-pdw96s-projects.vercel.app`)에 머리글 `x-stats-key` 네트워크 시크릿을 요청한다. 열쇠 값은 대화에 오가지 않는다.
- [ ] **Step 6: 배포 보호 확인** — 머지 전이라 통계 주소는 아직 없다. `curl -s -o /dev/null -w '%{http_code}' https://trip-planner-pdw96s-projects.vercel.app/` 로 Vercel 배포 보호가 프로덕션 주소를 막는지(401/302) 본다. 막으면 설계 §5.2 대로 "Protection Bypass for Automation" 을 같은 호스트의 두 번째 머리글로 넣을 수 있는지 확인하고, 안 되면 사용자에게 알리고 방법을 다시 정한다.

### Task 7: PR, 배포, 비밀번호 교체

- [ ] **Step 1: PR** — draft. 맨 위 "사람 확인 필요"(위험 경로: `package.json`, `.env.example`, `CLAUDE.md`, `.github/scripts/**`, 새 위험 경로 파일). `Closes #139`. "옛 코드와 새 DB": 마이그레이션 없음. 사용자 설정 목록(Task 6)과 결과. "남은 지적". PR #145 를 닫는다.
- [ ] **Step 2: 리뷰** — `/code-review`, `/security-review`(접근 권한 코드). 막는 지적 0건 → draft 해제 → Codex 결과 확인. Codex 지적을 고쳤으면 `@codex review`.
- [ ] **Step 3: 사람 승인 → 머지** — `human-approved` 를 확인하고, 검사가 통과하면 자동 머지(squash)를 켠다.
- [ ] **Step 4: 배포 확인** — Vercel 빌드 로그(`list_deployment_events`)에서 `migrate: 대상 프로덕션`, `migrate: 적용할 것 없음` 을 본다(호스트가 찍히지 않았는지도). READY, 런타임 오류. 통계 주소를 불러 숫자가 나오는지, 열쇠 없이 404 인지 본다. 결과를 PR 댓글로.
- [ ] **Step 5: 프로덕션 비밀번호 교체**(설계 §5.8) — Vercel·Neon 문서로 Vercel 관리 통합에서 자격 증명을 바꾸는 정식 방법을 먼저 확인하고 사용자에게 순서를 안내한다(교체 → Vercel 값 갱신 확인 → 프로덕션 재배포 → 접속 확인). 세션은 READY·런타임 오류와 통계 주소로 앱이 DB 에 붙는지 본다.
- [ ] **Step 6: 마무리** — `docs/access-rights.md` 에 Task 6·7 변경을 모두 적었는지 확인(docs PR). `docs/status.md` '다음 할 일' 갱신. 런타임 로그 이슈를 만든다(설계 §7.1). 사용자가 해 볼 것("통계 주소를 `curl` 로 불러 보기")을 #117 에 더한다. #139 를 닫는다.

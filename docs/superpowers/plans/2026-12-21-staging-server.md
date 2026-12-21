# 시험 서버와 dev → main 출시 흐름 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `dev` 에 머지된 코드가 시험 서버(Vercel 사용자 지정 환경 `staging`, 시험 계정 로그인, 같은 Cloud SQL 의 `trip_planner_staging`)에 자동 배포되고, 사용자가 출시 PR(`dev`→`main`)에 `human-approved` 를 붙여야 프로덕션에 나가게 한다. 새 자원은 모두 Terraform 으로.

**Architecture:** 시험 서버 판단은 `src/lib/staging.ts` 의 순수 함수 하나(`isStaging`)가 앱·마이그레이션 스크립트·로그인 플러그인에 함께 쓰인다. 시험 계정 로그인은 시험 서버에서만 등록되는 Better Auth 플러그인 엔드포인트(`/api/auth/staging-login`)라 출처 검사·쿠키 서명을 Better Auth 가 맡는다. 게이트(`human-gate.mjs`)는 PR 기준 브랜치에 따라 판정 대상을 고른다(`main` = 늘·머리 커밋, `dev` = 통제면, 그 밖 = 지금처럼 위험 경로). Terraform 은 루트 셋(`infra/` 한 줄, `infra/staging/`, `infra/github/`).

**Tech Stack:** Next.js 16, Better Auth 1.7, Drizzle(`pg`), Node `node:test`, Terraform 1.17.3(`hashicorp/google ~> 8.11`, `vercel/vercel`, `integrations/github`), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-18-staging-server-design.md` (2026-12-21 승인). 섹션 번호(§)는 이 문서를 가리킨다.

## Global Constraints

- 시험 서버 판정: `VERCEL_ENV === "preview" && VERCEL_TARGET_ENV === "staging"`. 다른 조합은 모두 시험 서버가 아니다.
- 시험 계정 로그인은 **모두** 만족할 때만: `isStaging`, `STAGING_LOGIN_PASSWORD` 길이 ≥ 32, `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝남. 아니면 404(엔드포인트 자체가 등록되지 않음).
- 시험 계정: id `staging-test-a`·`staging-test-b`, 이메일 `staging-a@example.invalid`·`staging-b@example.invalid`, 이름 `시험 A`·`시험 B`.
- 프로덕션 마이그레이션 경로(`VERCEL_ENV=production`)의 동작·문구는 한 글자도 바꾸지 않는다. 기존 `db-target.test.mjs` 는 그대로 통과해야 한다.
- 빌드 로그·오류 문구에 비밀번호·접속 문자열·회원 값을 넣지 않는다. 사용자에게 보이는 문구는 한국어.
- 통제면: 접두어 `.github/`, `.claude/`, 파일 `CLAUDE.md`, `AGENTS.md`, `.mcp.json`.
- 비밀 값은 Terraform 상태·plan·저장소에 남기지 않는다: Vercel 비밀 환경 변수는 `value_wo` + `value_wo_version`, 입력은 `ephemeral = true` 변수. 시험 서버 지도 **서버** 키와 Vercel 보호 우회 값은 Terraform 밖(§6.4).
- `drizzle/**`·`package-lock.json` 은 손대지 않는다(권한 규칙). 새 npm 의존성을 더하지 않는다.
- 커밋 전 `npm run lint`·`npm run typecheck`·`npm test`·`node --test '.github/scripts/*.test.mjs'` 통과.
- 커밋 꼬리: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01RrBS7iTzd1bQS62g4g27mf`. push 는 `claude/bold-bohr-bi3yg4` 에만.

## Review Focus

1. **프로덕션 env 로 로그인 엔드포인트를 부르면** 404 — `VERCEL_ENV=production` 에 `VERCEL_TARGET_ENV=staging`·비밀번호·`_staging` DB 가 모두 있어도. (Task 2 시험)
2. **시험 DB 이름이 아닌 `CLOUD_SQL_DATABASE`(예: `trip_planner`, `trip_planner_staging_x`, 빈 값)로 시험 빌드가 돌면** 마이그레이션 전에 빌드를 멈춘다. (Task 3 시험)
3. **출시 PR 에 라벨을 붙인 뒤 `dev` 에 새 머지가 들어오면**(머리 커밋 바뀜) 승인이 풀린다 — 위험 경로가 하나도 없는 출시 PR 이어도. (Task 5 시험)
4. **봇(`github-actions[bot]` 등)이 라벨을 붙이면** 승인 기록을 남기지 않고 통과하지 않는다. (Task 5 시험)
5. **기본 브랜치를 `dev` 로 바꾼 뒤에도 `main` 이 보호된다** — `main` 규칙 조건이 `refs/heads/main` 이고, plan 에서 규칙 조건 변경이 기본 브랜치 변경보다 먼저다(`depends_on`). (Task 7 확인)

---

### Task 1: 함께 싣는 문서 — 로컬 카카오 지도 확인법

**Files:**
- Modify: `.claude/rules/maps.md` ('카카오' 절)
- Modify: `docs/status.md` ('다음 할 일' 의 "JS 키가 없어 확인하지 못한 것" 줄)

- [ ] **Step 1:** `maps.md` '카카오' 절의 "JS 키가 없어 Playwright `page.route` 로 가짜 SDK…" 문장을 고치고 "로컬에서 진짜 카카오 지도 확인" 소절을 더한다. 담을 것(사용자 요청 그대로): 세션 허용 호스트 `t1.kakaocdn.net`·`mts.kakaocdn.net`; `localhost`(http)에서는 SDK 가 `http://` 로 받으려 하므로 Playwright `page.route("http://t1.kakaocdn.net/**")`·`mts` 를 잡아 같은 경로를 `https://` 로 `fetch` 해 `route.fulfill` 한다; JS 키는 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 로 dev 서버 명령에만 넣는다(파일에 쓰지 않는다). 가짜 SDK 방법은 "JS 키가 없을 때" 로 남긴다.
- [ ] **Step 2:** `status.md` 해당 줄을 "2026-12-18 로컬에서 진짜 SDK 로 확인함(무엇을 봤는지 — #291 PR 기록에서 옮김). 휴대폰 카카오맵 앱 열기는 #117" 로 고친다. 무엇을 확인했는지는 `gh api repos/pdw96/trip-planner/pulls?state=closed` 로 #291 을 닫은 PR 본문을 읽어 옮긴다.
- [ ] **Step 3:** 커밋 `docs: 로컬에서 진짜 카카오 지도 확인하는 법 (#292)`.

### Task 2: 시험 서버 판단과 시험 계정 상수

**Files:**
- Create: `src/lib/staging.ts`
- Test: `src/lib/staging.test.mjs`

**Interfaces:**
- Produces:
  - `type Env = Record<string, string | undefined>`
  - `isStaging(env: Env): boolean`
  - `stagingLoginEnabled(env: Env): boolean` — §8.3 세 조건
  - `STAGING_DB_SUFFIX = "_staging"`
  - `STAGING_ACCOUNTS: readonly { key: "a" | "b"; id: string; email: string; name: string }[]` (Global Constraints 값)
  - `stagingAccount(key: unknown): (typeof STAGING_ACCOUNTS)[number] | null`
- `server-only` 를 import 하지 않는다. 지울 수 없는 TS 문법(enum, namespace, 매개변수 속성) 금지 — `scripts/migrate.mjs` 가 타입 지우기로 import 한다(`db-target.ts` 머리 주석과 같은 이유).

- [ ] **Step 1: 실패하는 시험**

```js
test("isStaging only for preview + staging target", () => {
  assert.equal(isStaging({ VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging" }), true);
  for (const env of [
    { VERCEL_ENV: "production", VERCEL_TARGET_ENV: "staging" },
    { VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview" },
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "development", VERCEL_TARGET_ENV: "staging" },
    { VERCEL_TARGET_ENV: "staging" },
    {},
  ]) assert.equal(isStaging(env), false, JSON.stringify(env));
});

const OK = { VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging",
  STAGING_LOGIN_PASSWORD: "x".repeat(32), CLOUD_SQL_DATABASE: "trip_planner_staging" };

test("stagingLoginEnabled needs all three", () => {
  assert.equal(stagingLoginEnabled(OK), true);
  assert.equal(stagingLoginEnabled({ ...OK, VERCEL_ENV: "production" }), false);
  assert.equal(stagingLoginEnabled({ ...OK, STAGING_LOGIN_PASSWORD: "x".repeat(31) }), false);
  assert.equal(stagingLoginEnabled({ ...OK, STAGING_LOGIN_PASSWORD: undefined }), false);
  for (const db of ["trip_planner", "trip_planner_staging_x", "_staging_", "", undefined])
    assert.equal(stagingLoginEnabled({ ...OK, CLOUD_SQL_DATABASE: db }), false, String(db));
});

test("stagingAccount maps a/b only", () => {
  assert.equal(stagingAccount("a")?.id, "staging-test-a");
  assert.equal(stagingAccount("b")?.email, "staging-b@example.invalid");
  for (const k of ["c", "A", "", null, undefined, 1, "staging-test-a"]) assert.equal(stagingAccount(k), null);
  assert.ok(STAGING_ACCOUNTS.every((a) => a.id.startsWith("staging-test-")));
});
```

- [ ] **Step 2:** `npm test` → `staging.test.mjs` 가 모듈 없음으로 FAIL.
- [ ] **Step 3:** `src/lib/staging.ts` 구현. `CLOUD_SQL_DATABASE` 는 `endsWith("_staging") && length > "_staging".length`.
- [ ] **Step 4:** `npm test` PASS, `npm run typecheck` PASS.
- [ ] **Step 5:** 커밋 `시험 서버 판단(isStaging)과 시험 계정 (#292)`.

### Task 3: 시험 DB 마이그레이션 대상·리셋·시험 계정 넣기

**Files:**
- Modify: `src/lib/db-target.ts`, `src/lib/db-target.test.mjs`
- Create: `scripts/staging-db.mjs` (pg client 를 받는 함수 둘)
- Modify: `scripts/migrate.mjs`

**Interfaces:**
- Consumes: `isStaging`, `STAGING_DB_SUFFIX`, `STAGING_ACCOUNTS` (Task 2)
- Produces:
  - `MigrationTarget` 의 apply 갈래에 `staging?: true` 를 더한다(프로덕션·dev 결과 객체는 그대로 — 기존 `deepEqual` 시험이 깨지지 않게 키를 넣지 않는다).
  - `migrationsDiverged(migrations: readonly {folderMillis:number; hash:string}[], appliedRows: readonly {millis:number; hash:string}[]): boolean` — `planMigrations(...).skipped.length > 0` 이거나, 적용 기록 중 저장소 목록의 해시·시각 어느 것과도 맞지 않는 줄이 있으면 true.
  - `scripts/staging-db.mjs`: `resetSchemas(client): Promise<void>`(db-reset-dev.mjs 와 같은 네 문장), `seedStagingAccounts(client): Promise<void>`(`insert into "user" (id, name, email, email_verified) values … on conflict (id) do nothing`, 두 줄).

- [ ] **Step 1: 실패하는 시험** (`db-target.test.mjs` 에 더함)

```js
const STAGING = { ...CLOUDSQL, VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging",
  CLOUD_SQL_DATABASE: "trip_planner_staging" };

test("deploy on staging targets the staging DB", () => {
  const t = resolveMigrationTarget(STAGING, "deploy");
  assert.equal(t.kind, "apply");
  assert.equal(t.label, "시험 서버");
  assert.equal(t.staging, true);
  assert.equal(t.connection.kind, "cloudsql");
});

test("deploy on staging refuses a non-staging database or url connection", () => {
  for (const db of ["trip_planner", "trip_planner_staging_x", "", undefined])
    assert.throws(() => resolveMigrationTarget({ ...STAGING, CLOUD_SQL_DATABASE: db }, "deploy"), String(db));
  assert.throws(() => resolveMigrationTarget({ ...STAGING, DB_CONNECTION: "url", DATABASE_URL: LOCAL }, "deploy"));
});

test("other preview builds still skip", () => {
  assert.equal(resolveMigrationTarget({ ...CLOUDSQL, VERCEL_ENV: "preview" }, "deploy").kind, "skip");
});

test("production target has no staging flag", () => {
  const t = resolveMigrationTarget({ ...CLOUDSQL, VERCEL_ENV: "production", VERCEL_TARGET_ENV: "staging" }, "deploy");
  assert.equal(t.label, "프로덕션");
  assert.equal("staging" in t, false);
});

test("migrationsDiverged", () => {
  const m = [{ folderMillis: 1, hash: "h1" }, { folderMillis: 2, hash: "h2" }];
  assert.equal(migrationsDiverged(m, []), false);
  assert.equal(migrationsDiverged(m, [{ millis: 1, hash: "h1" }]), false);
  assert.equal(migrationsDiverged(m, [{ millis: 2, hash: "h2" }]), true);          // skipped
  assert.equal(migrationsDiverged(m, [{ millis: 1, hash: "h1" }, { millis: 3, hash: "hx" }]), true); // 저장소에 없는 기록
});
```

- [ ] **Step 2:** `npm test` → 새 시험 FAIL.
- [ ] **Step 3:** `resolveMigrationTarget` deploy 분기에서 지금의 `VERCEL_ENV !== "production"` skip 판정 바로 앞에 `isStaging(env)` 갈래를 둔다(`isStaging` 은 production 에서 늘 false 라 프로덕션 갈래는 그대로). `isStaging(env)` 이면 `DB_CONNECTION === "cloudsql"` 이고 `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝나는지 확인(아니면 `throw new Error("시험 서버 빌드의 DB 가 시험 DB(…_staging)가 아니라 멈춥니다.")`), `resolveDbConnection(env, "deploy")` 로 연결을 받아 `{ kind: "apply", connection, label: "시험 서버", staging: true }`. 프로덕션 분기는 그대로. `migrationsDiverged` 구현.
- [ ] **Step 4:** `migrate.mjs`: 대상이 `staging` 이면 연결 뒤 `applyPending` 전에 `migrationsDiverged(migrations, await appliedRows())` 가 true 일 때 `resetSchemas(client)` 를 부르고 `migrate: 시험 DB 를 비우고 다시 만듦(적용 기록이 저장소와 어긋남)` 출력. 적용이 끝난 뒤 `seedStagingAccounts(client)` 와 `migrate: 시험 계정 A·B 확인`. 리셋·적용·넣기는 같은 `pg_advisory_xact_lock(LOCK_KEY)` 를 잡은 트랜잭션 안에서(리셋은 별도 트랜잭션이어도 같은 잠금을 먼저 잡는다). `db-reset-dev.mjs` 는 `resetSchemas` 를 쓰도록 바꾼다(동작 같음).
- [ ] **Step 5:** `npm test` PASS. 로컬 확인: `pg_ctlcluster 16 main start` → `npm run db:reset:dev` 가 지금처럼 동작. 이어서 `node -e` 로 `scripts/staging-db.mjs` 의 `seedStagingAccounts` 를 로컬 DB 에 두 번 부르고 `select id from "user" where id like 'staging-test-%'` 가 2줄인지 본 뒤 지운다.
- [ ] **Step 6:** 커밋 `시험 서버 빌드: 시험 DB 마이그레이션·리셋·시험 계정 (#292)`.

### Task 4: 시험 계정 로그인·첫 화면 양식·표지

**Files:**
- Create: `src/lib/staging-login-plugin.ts` (`import "server-only"`)
- Modify: `src/lib/auth.ts` (플러그인을 `nextCookies()` **앞**에, `stagingLoginEnabled(process.env)` 일 때만)
- Create: `src/app/staging-sign-in.tsx` (`'use client'` 말단 양식)
- Modify: `src/app/(tabs)/page.tsx` (`SignIn`: 서버에서 `isStaging(process.env)` 이면 Google 버튼 대신 양식)
- Create: `src/app/ui/staging-badge.tsx` (서버 컴포넌트), Modify: `src/app/layout.tsx`
- Modify: `.env.example` (`STAGING_LOGIN_PASSWORD=` 키 이름만, 주석 "시험 서버 전용, 32자 이상")

**Interfaces:**
- Consumes: `stagingLoginEnabled`, `stagingAccount`, `isStaging` (Task 2); `keyMatches` (`src/lib/stats-guard.ts`)
- Produces: `stagingLogin(): BetterAuthPlugin` — id `"staging-login"`, 엔드포인트 `POST /staging-login`(= `/api/auth/staging-login`), 본문 `{ account: "a" | "b", password?: string }`, 머리글 `x-staging-login-key` 가 있으면 그것을 비밀번호로.

- [ ] **Step 1:** 플러그인 구현. `createAuthEndpoint` 로 엔드포인트, 핸들러 안에서 `stagingLoginEnabled(process.env)` 를 다시 확인(아니면 404 — 등록 판단과 호출 시점 두 번), 비밀번호를 `keyMatches(given, process.env.STAGING_LOGIN_PASSWORD)` 로 비교, 틀리면 `APIError("UNAUTHORIZED", { message: "시험 비밀번호가 맞지 않습니다." })`, 계정 키가 틀리면 400 `"시험 계정을 고르세요."`. 맞으면 `ctx.context.internalAdapter.findUserById(account.id)` → 없으면 500 `"시험 계정이 없습니다. 시험 서버 빌드 기록의 migrate: 줄을 확인하세요."`; 있으면 `ctx.context.internalAdapter.createSession(user.id)` 와 `setSessionCookie(ctx, { session, user })`(`better-auth/cookies`). 비밀번호를 로그에 남기지 않는다. 정확한 시그니처는 `node_modules/better-auth/dist/cookies/index.d.mts`·`@better-auth/core/api` 와 Context7 `/better-auth/better-auth` "custom plugin endpoint createSession setSessionCookie" 로 확인. 세션 생성은 기존 `databaseHooks.session.create.before` 를 지나 IP·UA 가 비워져야 한다. Better Auth 의 출처 검사(origin check)가 `Origin` 없는 요청(세션의 `curl`, §10)을 어떻게 다루는지 확인해 README 의 세션 확인 명령에 필요한 머리글을 적는다(검사를 끄지 않는다).
- [ ] **Step 2:** `auth.ts`: `plugins: [...(stagingLoginEnabled(process.env) ? [stagingLogin()] : []), nextCookies()]`. 주석으로 "프로덕션에서는 등록되지 않는다(staging.ts)".
- [ ] **Step 3:** 양식: 비밀번호 칸 하나(`type="password"`, `autoComplete="current-password"`), 버튼 "시험 계정 A 로 들어가기"·"시험 계정 B 로 들어가기", 아래 "이 서버는 시험용입니다. 데이터는 예고 없이 지워질 수 있습니다.". 누르면 `fetch("/api/auth/staging-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account, password }) })`, 성공이면 `location.assign("/")`, 실패면 응답 `message` 또는 "로그인하지 못했습니다." 를 `role="alert"` 로. 모양은 `auth-buttons.tsx` 의 버튼 스타일을 따른다.
- [ ] **Step 4:** 표지: `isStaging(process.env)` 일 때만 화면 위에 작은 띠 "시험 서버 · dev <`VERCEL_GIT_COMMIT_SHA` 앞 7자>"(값이 없으면 "시험 서버"). `layout.tsx` 의 `{children}` 앞.
- [ ] **Step 5: 로컬 브라우저 확인**(`browser-check`·`run` 스킬). 로컬 Postgres 에 시험 계정을 넣고(Task 3 Step 5 방법) `VERCEL_ENV=preview VERCEL_TARGET_ENV=staging CLOUD_SQL_DATABASE=trip_planner_staging STAGING_LOGIN_PASSWORD=<로컬용 32자 무작위> npm run dev`. 확인: 첫 화면에 양식·표지, Google 버튼 없음; 틀린 비밀번호 → "시험 비밀번호가 맞지 않습니다."; 맞으면 A 로 들어가 `/` 에 이름 "시험 A"; DB `session` 의 새 줄 `ip_address`·`user_agent` 가 null. 환경 변수 없이 `npm run dev` → Google 버튼, 표지 없음, `curl -X POST localhost:3000/api/auth/staging-login` 이 404. 끝나면 시험 계정·세션 줄을 지운다.
- [ ] **Step 6:** lint·typecheck·test PASS, 커밋 `시험 계정 로그인·시험 서버 표지 (#292)`.

### Task 5: `human-gate` 기준 브랜치별 판정

**Files:**
- Modify: `.github/scripts/human-gate.mjs`, `.github/scripts/human-gate.test.mjs`

**Interfaces:**
- Produces:
  - `CONTROL_PLANE_FILES = ["CLAUDE.md", "AGENTS.md", ".mcp.json"]`, `CONTROL_PLANE_PREFIXES = [".github/", ".claude/"]`, `isControlPlane(file): boolean`
  - `gatePolicy(baseBranch: string): "release" | "control" | "risky"` — `"main"` → release, `"dev"` → control, 그 밖 → risky
  - `gatedFiles(policy, files: string[]): string[]` — release·risky 는 `isRisky`, control 은 `isControlPlane`
  - `releaseHash(sha: string): string` = sha256(`"head:" + sha`)
  - `isBotActor(sender: { login?: string; type?: string } | null | undefined): boolean` — `type === "Bot"` 또는 login 이 `[bot]` 으로 끝남
  - `decide({ required, risky, hasLabel, labeledNow, approvedHash, currentHash })` — 기존 `risky.length === 0` 판정 자리를 `!required` 로. `required = policy === "release" || gated.length > 0`. release 에서 목록이 비면 목록 자리에 "- (위험 경로 없음)".
  - `RISKY_FILES` 에 `"src/lib/staging.ts"`, `"src/lib/staging-login-plugin.ts"` 를 이유 주석(#292)과 함께 더함.

- [ ] **Step 1: 실패하는 시험**

```js
test("gatePolicy by base branch", () => {
  assert.equal(gatePolicy("main"), "release");
  assert.equal(gatePolicy("dev"), "control");
  assert.equal(gatePolicy("feature/x"), "risky");
});

test("control plane on dev", () => {
  for (const f of [".github/workflows/ci.yml", ".claude/settings.json", "CLAUDE.md", "AGENTS.md", ".mcp.json"])
    assert.equal(isControlPlane(f), true, f);
  for (const f of ["src/lib/auth.ts", "drizzle/0001.sql", "infra/sql.tf", "vercel.json", "package.json", "docs/CLAUDE.md"])
    assert.equal(isControlPlane(f), false, f);
  assert.deepEqual(gatedFiles("control", ["src/lib/auth.ts", "CLAUDE.md"]), ["CLAUDE.md"]);
});

test("release always requires label even with no risky file", () => {
  const r = decide({ required: true, risky: [], hasLabel: false, labeledNow: false, approvedHash: null, currentHash: releaseHash("a") });
  assert.equal(r.pass, false);
});

test("release approval is bound to head commit", () => {
  const r = decide({ required: true, risky: [], hasLabel: true, labeledNow: false,
    approvedHash: releaseHash("a"), currentHash: releaseHash("b") });
  assert.deepEqual(pick(r), { pass: false, removeLabel: true, recordApproval: false });
});

test("dev PR without control plane passes without label", () => {
  assert.equal(decide({ required: false, risky: [], hasLabel: false, labeledNow: false, approvedHash: null, currentHash: "x" }).pass, true);
});

test("bot actors", () => {
  assert.equal(isBotActor({ login: "github-actions[bot]", type: "Bot" }), true);
  assert.equal(isBotActor({ login: "dependabot[bot]" }), true);
  assert.equal(isBotActor({ login: "pdw96", type: "User" }), false);
  assert.equal(isBotActor(undefined), false);
});
```

기존 `decide` 시험은 호출에 `required: risky.length > 0` 을 더해 그대로 통과시킨다.
- [ ] **Step 2:** `node --test '.github/scripts/*.test.mjs'` → FAIL.
- [ ] **Step 3:** 구현. `main()`: `policy = gatePolicy(pr.base.ref)`; `files` = 지금 `riskyFiles` 가 쓰는 diff 목록에서 `gatedFiles(policy, …)`(diff 목록을 돌려주는 `changedFiles(baseRef, sha, cwd)` 로 `riskyFiles` 를 나눔 — `riskyFiles` 는 `changedFiles(...).filter(isRisky)` 로 남겨 CLAUDE.md 명령이 계속 동작); `currentHash = policy === "release" ? releaseHash(sha) : riskyPatchHash(...)`(control 일 때는 통제면 파일만 해시 — `riskyPatchHash` 가 파일 목록을 인자로 받게 나눔); `labeledNow = event.action === "labeled" && event.label?.name === LABEL && !isBotActor(event.sender)`. 머리 주석에 기준 브랜치별 규칙과 "봇 라벨은 승인이 아니다" 를 적는다.
- [ ] **Step 4:** 시험 PASS, lint PASS.
- [ ] **Step 5:** 커밋 `human-gate: 기준 브랜치별 판정(main 늘·머리 커밋, dev 통제면), 봇 라벨 무시 (#292)`.

### Task 6: 파이프라인 파일

**Files:**
- Modify: `.github/workflows/ci.yml`, `.github/dependabot.yml`, `scripts/ignore-build.sh`

- [ ] **Step 1:** `ci.yml`: `push.branches: [main, dev]`; Terraform 단계를 루트 셋에 대해 반복(`fmt -check -recursive -diff infra` 는 그대로 하위 폴더까지 봄; `init -backend=false -lockfile=readonly`·`validate` 를 `infra`, `infra/staging`, `infra/github` 각각). 머리 주석의 "main ruleset" 을 "main·dev ruleset" 으로.
- [ ] **Step 2:** `dependabot.yml`: 모든 `updates` 항목에 `target-branch: dev`.
- [ ] **Step 3:** `ignore-build.sh`: `refs/heads/main` 을 `refs/heads/dev` 로, 주석 "Preview branches in this repository target dev". `sh -n scripts/ignore-build.sh` 통과.
- [ ] **Step 4:** 커밋 `CI·Dependabot·미리보기 빌드 판단을 dev 기준으로 (#292)`. (Terraform 루트가 생기기 전이라 CI 는 Task 7 커밋과 함께 초록이 된다 — 두 커밋을 이어서 push 한다.)

### Task 7: Terraform — 접속기록 필터, `infra/staging/`, `infra/github/`

**Files:**
- Modify: `infra/logging.tf` (§6.1), `infra/README.md`
- Create: `infra/staging/{versions,variables,gcp,vercel,outputs}.tf`, `infra/staging/terraform.tfvars.example`, `infra/staging/backend.hcl.example`, `infra/staging/.terraform.lock.hcl`
- Create: `infra/github/{versions,variables,repository,rulesets}.tf`, `infra/github/terraform.tfvars.example`, `infra/github/backend.hcl.example`, `infra/github/.terraform.lock.hcl`

- [ ] **Step 1: `infra/logging.tf`** — locals 에 `staging_sa_email = "trip-planner-staging@${var.project_id}.iam.gserviceaccount.com"`, `staging_db_user = "trip-planner-staging@${var.project_id}.iam"`. 감사 로그 줄에 `AND NOT protoPayload.authenticationInfo.principalEmail="${local.staging_sa_email}"`, `postgres.log` 줄에 `AND NOT textPayload:"${local.staging_db_user}"`. iamcredentials 줄은 풀 전체를 이미 빼므로 그대로. 다른 칸은 바꾸지 않는다.
- [ ] **Step 2: `infra/staging/`** (§6.2 그대로)
  - versions: `required_version = ">= 1.11"`, `google ~> 8.11`, `vercel/vercel`(값 `value_wo` 를 지원하는 판 — Context7 `/vercel/terraform-provider-vercel` 로 확인해 `~>` 로 고정), backend `gcs {}`(prefix 는 `backend.hcl.example` 에 `staging`). provider `google`(DB 프로젝트), `google` alias `maps`(`var.maps_project_id`), `vercel`(`team = var.vercel_team_id`, 토큰은 `VERCEL_API_TOKEN` 환경 변수).
  - variables: `project_id`, `maps_project_id`, `region`(기본 `asia-northeast3`), `instance_name`, `vercel_team_id`, `vercel_team_slug`, `vercel_project_id`, `vercel_project_name`, `staging_domain`, `kakao_js_key`, `google_maps_map_id`, `secrets_version`(number, 비밀을 바꿀 때 올림); ephemeral·sensitive: `staging_login_password`(validation 길이 ≥ 32), `google_maps_server_key`, `kakao_rest_api_key`, `naver_search_client_id`, `naver_search_client_secret`, `data_go_kr_service_key`.
  - gcp: `google_sql_database` `trip_planner_staging`(인스턴스 `var.instance_name`); `google_service_account` `trip-planner-staging`; `google_project_iam_member` `cloudsql.client`·`cloudsql.instanceUser`; `google_sql_user` 타입 `CLOUD_IAM_SERVICE_ACCOUNT`(이름 = 이메일에서 `.gserviceaccount.com` 뺀 것 — 프로덕션 `infra/sql.tf` 의 `app` 과 같은 모양); `data "google_iam_workload_identity_pool" "vercel"`(`vercel`); `google_iam_workload_identity_pool_provider` `vercel-staging`(조건 `assertion.sub == 'owner:${var.vercel_team_slug}:project:${var.vercel_project_name}:environment:staging'`, issuer·attribute_mapping 은 `infra/iam.tf` 와 같게, audience 는 이 provider 의 주소); `google_service_account_iam_member` `workloadIdentityUser`(그 subject 만); `google_apikeys_key` (provider `google.maps`) 허용 주소 `https://${var.staging_domain}/*`, API `maps-backend.googleapis.com`·`places.googleapis.com`.
  - vercel: `vercel_custom_environment` `staging`(`branch_tracking = { type = "equals", pattern = "dev" }`); `vercel_project_domain` `var.staging_domain`, `custom_environment_id`; 환경 변수는 `for_each` 두 묶음 — 비밀 아님(`value`, `sensitive = false`)과 비밀(`value_wo`, `value_wo_version = var.secrets_version`, `sensitive = true`), 모두 `custom_environment_ids = [vercel_custom_environment.staging.id]`, 목록은 §6.2 그대로. `BETTER_AUTH_SECRET` 은 `ephemeral "random_password"`(길이 48) 로. `BETTER_AUTH_URL = "https://${var.staging_domain}"`.
  - outputs: 시험 주소, WIF provider 이름(비밀 아님만).
- [ ] **Step 3: `infra/github/`** (§6.3 그대로)
  - versions: `integrations/github`(최신 판 `~>`), `owner = "pdw96"`, 토큰은 `GITHUB_TOKEN` 환경 변수. backend prefix `github`.
  - `import` 블록: `github_repository.this` ← `Trip-Planner`; `github_repository_ruleset.main` ← `Trip-Planner:27488852`; `github_issue_label.human_approved` ← `Trip-Planner:human-approved`.
  - `github_repository.this`: 지금 값으로 채우고 `allow_merge_commit = true` 만 바꾼다. 지금 값은 `gh api repos/pdw96/trip-planner` 로 읽어 적는다(설명·공개 여부·병합 설정·`delete_branch_on_merge` 등). `lifecycle { prevent_destroy = true }`.
  - `github_repository_ruleset.main`: `target = "branch"`, 조건 `include = ["refs/heads/main"]`, 규칙: deletion, non_fast_forward, pull_request(`allowed_merge_methods = ["merge"]`), required_status_checks(`check`, `human-gate`), bypass 없음.
  - `github_branch.dev`(`source_branch = "main"`), `github_repository_ruleset.dev`(조건 `refs/heads/dev`, 같은 규칙, 병합 `["squash", "merge"]`), `github_branch_default` = `dev`, `depends_on = [github_repository_ruleset.main, github_repository_ruleset.dev]`.
- [ ] **Step 4: lock 파일** — 루트마다 `terraform -chdir=infra/<root> init -backend=false` 후 `terraform providers lock -platform=linux_amd64 -platform=darwin_arm64`. 레지스트리가 세션 네트워크에서 막히면 멈추고 사용자에게 알린다(CI 의 `-lockfile=readonly` 가 lock 파일을 요구).
- [ ] **Step 5:** `terraform fmt -check -recursive infra`, 루트 셋 `validate` PASS.
- [ ] **Step 6: `infra/README.md`** — 루트 셋의 적용 순서(§9-2: `infra/` → 지도 프로젝트 서버 키(콘솔) → `infra/staging/` → `infra/github/` import 뒤 plan "바뀜 0" 확인 → apply), §6.4 콘솔 표, §7 SQL 전문(바꾸기 전 `\l` 남기기, GRANT 먼저·REVOKE 나중, 되돌리기 문장, 확인 방법), 비상 절차(콘솔에서 `main` 규칙 잠시 끄기), Vercel 보호가 시험 주소를 막는지 확인하는 법(비로그인 브라우저).
- [ ] **Step 7:** `node -e 'import("./.github/scripts/human-gate.mjs")…'` 는 Task 9 에서. 커밋 `Terraform: 시험 서버·GitHub 흐름 루트, 접속기록 필터 (#292)`, Task 6 커밋과 함께 push.

### Task 8: 운영 문서·규칙

**Files:**
- Modify: `CLAUDE.md`, `.claude/skills/dependabot-pr/SKILL.md`, `.claude/rules/migrations.md`, `.claude/rules/privacy-policy.md`, `docs/status.md`, `docs/access-rights.md`, `docs/production-access.md`

- [ ] **Step 1: `CLAUDE.md`** '작업 흐름': PR 은 `dev` 로(세션은 `dev` 에서 가지); 시험 서버 주소와 확인 길(§10); 출시 PR(`dev`→`main`, 늘 하나, 본문에 담긴 것·써 볼 것·위험 경로·마이그레이션·시험 서버 커밋과 그 뒤 빌드 밖 파일 목록, 세션은 자동 머지를 켜도 됨); 배포 확인 댓글은 출시 PR 에; 급한 수정과 되합치기 PR; 세션이 `staging` 브랜치에 push 하지 않는다(시험 서버는 `dev` 를 따라감). '위험 경로' 절: 기준 브랜치별 규칙을 한 줄(목록은 옮기지 않고 `human-gate.mjs` 를 가리킴), 확인 명령의 `origin/main` 을 `origin/<기준 브랜치>` 로. 마이그레이션 PR 머지 뒤 확인은 시험 서버 `migrate:` 줄 + 출시 때 프로덕션 `migrate:` 줄. 롤백 금지선의 기준은 출시 머지 커밋.
- [ ] **Step 2:** `dependabot-pr` 스킬: 기준 `dev`, 출시 PR 로 나감. `migrations.md`: 옛 코드·새 DB 판정은 PR 마다 그대로, 출시 PR 본문에 담긴 마이그레이션 목록, 시험 DB 는 어긋나면 빌드가 비운다. `privacy-policy.md`: 꺼 둔 채 머지하는 기능은 `<이름>_DEV=1` 로 켜고 `infra/staging/` 에 값을 더한다.
- [ ] **Step 3: `docs/status.md`** '다음 할 일': 새 세션은 시작할 때 열린 출시 PR 과 배포 확인이 빠진 출시를 먼저 본다; 이 PR 의 사용자 적용 단계(§9 2–5) 미완; #299·#300. '알아 둘 것' 에 새 함정만(기본 브랜치 `dev`, 출시는 일반 merge).
- [ ] **Step 4: `docs/access-rights.md`** "지금 권한" 표와 "변경 내역"에 §11 의 네 가지(시험 서비스 계정의 인스턴스 접속·`trip_planner` CONNECT 회수·제한, 운영자 명시 GRANT, 접속기록 필터 제외, 적용용 Vercel 팀 토큰), 적용 날짜는 "적용 뒤 채움". `docs/production-access.md` 에 시험 서버 줄.
- [ ] **Step 5:** 커밋 `운영 문서: dev → main 출시 흐름과 시험 서버 (#292)`.

### Task 9: 검증과 넘기기

- [ ] **Step 1:** `npm run lint`, `npm run typecheck`, `npm test`, `node --test '.github/scripts/*.test.mjs'`, `terraform fmt -check -recursive infra` 모두 PASS(출력 확인).
- [ ] **Step 2:** `git fetch origin main` 후 위험 경로 목록 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'` 을 PR 본문 맨 위 "사람 확인 필요" 에 적는다.
- [ ] **Step 3:** `/code-review`, `/security-review`(인증·게이트를 건드림). 막는 지적은 고치고 다시. 화면을 바꾸는 수정이면 Task 4 Step 5 를 다시.
- [ ] **Step 4:** PR 본문에 사용자 할 일(§9 2–3)을 순서대로, 각 단계의 예상 결과(plan 요약에서 볼 동작 수)와 함께. Draft 는 §9-4(기준을 `dev` 로 바꿔 시험 서버에서 확인) 전까지 유지한다 — 이 PR 은 `main` 으로 머지하지 않는다.

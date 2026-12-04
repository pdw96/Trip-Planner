# 만료 세션 정리·IP 저장 중단 Implementation Plan (#194)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 끝난 로그인 세션과 기한 지난 로그인 임시 값을 매시간 지운다. 새 세션에는 IP·브라우저 정보를 저장하지 않고, 정리 기록을 남겨 통계 주소로 보인다. 처리방침을 실제에 맞춘다.

**Architecture:**
- Vercel Cron 이 매시간 `GET /api/internal/purge` 를 `Authorization: Bearer <CRON_SECRET>` 로 부른다.
- 그 주소가 한 트랜잭션에서 세 가지를 한다: 세션·`verification` 삭제, IP 비우기, `purge_runs` 기록.
- Better Auth `databaseHooks.session.create.before` 가 새 세션의 IP·브라우저 정보를 `null` 로 바꾼다.
- 통계 주소는 30일 활동 숫자를 빼고, 정리 기록을 캐시 밖에서 읽어 더한다.

**Tech Stack:** Next.js 16 Route Handler, Better Auth 1.7, Drizzle ORM(node-postgres), Postgres 16(로컬)·Cloud SQL(프로덕션), Vercel Cron, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-expired-session-purge-design.md`

## Global Constraints

- PR 은 셋이고 차례로 머지한다.
  - **PR A:** 첫 판 바로잡기 + 문서. **2026-12-12 전 머지.**
  - **PR B:** 정리 기능. 마이그레이션이 있고 위험 경로라 `human-approved` 가 필요하다.
  - **PR C:** 처리방침 새 판. 시행일 조건은 설계 §5.6.
  - 브랜치는 `claude/compassionate-allen-5fub6a` 하나다. 앞 PR 이 머지되면 최신 `main` 에서 같은 이름으로 다시 시작한다.
- 시간 비교는 `now() AT TIME ZONE 'UTC'` 로 한다. `session`·`verification` 의 `expires_at` 은 시간대 없는 칸(UTC)이다.
- IP 를 비우는 UPDATE 는 `updated_at` 을 바꾸지 않는다. Drizzle `db.update(session)` 을 쓰지 않고 `sql` 로 직접 쓴다.
- 훅은 정확히 `{ data: { ipAddress: null, userAgent: null } }` 를 돌려준다.
- 정리 주소의 열쇠 확인은 핸들러 맨 앞에서 한다. 틀리거나 없으면 404, `OPTIONS` 도 404.
- `purge_runs` 에 회원을 알아볼 값을 넣지 않는다. 응답·로그에도 회원 데이터를 넣지 않는다.
- 세션은 `CRON_SECRET` 값을 받지 않고 프로덕션 정리 주소를 부르지 않는다.
- 사용자에게 보이는 문구는 한국어.
- 커밋 전에 `npm run lint`·`npm run typecheck`·`npm test` 가 모두 통과해야 한다.

## Review Focus

1. **DB 연결 시간대가 UTC 가 아닐 때:** 아직 끝나지 않은 세션이 지워지면 안 된다. → Task 5 Step 4 에서 DB 시간대를 `Asia/Seoul` 로 바꿔 같은 결과인지 본다.
2. **첫 정리 뒤 "최근 7일 활동" 숫자:** 숫자가 바뀌면 안 된다(`updated_at` 보존). → Task 5 Step 4.
3. **실제 Google 로그인으로 만든 새 세션:** `ip_address`·`user_agent` 가 NULL 이어야 한다. 빈 문자열이면 실패다. → Task 6 Step 3.
4. **`CRON_SECRET` 이 없는 배포:** 정리 주소는 늘 404 이고 DB 에 닿지 않아야 한다. → Task 5 Step 4.
5. **통계는 캐시된 날에 다시 부를 때:** 정리 기록의 마지막 실행 시각은 최신이어야 한다. → Task 7 Step 5.

---

## PR A — 첫 판 바로잡기 + 문서 (12-12 전)

### Task 1: 첫 판 "1시간" → "30일", Hobby 전제 문서 바로잡기

**Files:**
- Modify: `src/app/privacy/policy-2026-12-12.tsx` 173행(`<td>1시간</td>`), 316행("요청·오류 기록 1시간")
- Modify: `docs/status.md` 36행(하루 배포 100회), 38행(Logs Hobby 1시간 보관)
- Modify: `docs/production-access.md`(요청 기록의 쓰임 한 줄, 설계 §5.8)

- [ ] **Step 1: 처리방침 두 곳을 고친다.** 173행은 `30일` 로, 316행은 `요청·오류 기록 30일` 로 바꾼다. 다른 글자는 건드리지 않는다. "최대 10분"은 PR C 에서 고친다.
- [ ] **Step 2: status 를 고친다.**
  - 36행: "Vercel Pro 하루 배포 6000회(`docs/limits`)". 미리보기 끄기·빌드 건너뛰기 설정이 있는 이유는 그대로 둔다. 비용과 빌드 시간 때문이라고 덧붙인다.
  - 38행: "Logs(Pro + Observability Plus, 30일 보관. 한 번에 연속 14일까지 봄)".
- [ ] **Step 3: production-access 에 한 줄 더한다:** "요청·오류 기록(Vercel Logs, 30일)은 오류 확인·부정 이용 방지에만 본다. 이용 분석은 통계 주소와 Web Analytics(#137)의 집계만 쓴다(처리방침 '서비스 개선' 목적, #194)."
- [ ] **Step 4: 확인한다.**
  - Run: `npm run lint && npm run typecheck && npm test`
  - Expected: 모두 통과.
  - `grep -n "1시간" src/app/privacy/policy-2026-12-12.tsx` 가 아무것도 내지 않아야 한다.
  - `browser-check` 스킬로 `/privacy` 를 띄워 두 표에 "30일"이 보이는지 본다.
- [ ] **Step 5: 커밋하고 PR 을 연다.**
  - 커밋 메시지: `fix: 처리방침 첫 판 Vercel 기록 보관 1시간 → 30일 (#194)`.
  - PR 본문: 원문(Vercel 문서 표), 시행 전 판이라 고친다는 판단, "Closes" 없음(#194 는 PR C 에서 닫음).
  - `/code-review` 를 돌린 뒤 draft 를 해제한다. Codex 결과를 본 뒤 자동 머지한다.

---

## PR B — 정리 기능 (A 머지 뒤 `main` 에서 다시 시작)

### Task 2: Bearer 열쇠 꺼내기

**Files:**
- Modify: `src/lib/stats-guard.ts`(이미 위험 경로. 내부 주소 열쇠를 지키는 곳으로 머리 주석을 넓힌다)
- Test: `src/lib/stats-guard.test.mjs`

**Interfaces:**
- Produces: `bearerToken(header: string | null): string | null`. 정확히 `"Bearer "` 로 시작하고 뒤가 비어 있지 않을 때만 뒤 문자열을 돌려준다. 그 밖에는 `null`.

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```js
test("bearerToken extracts token", () => {
  assert.equal(bearerToken("Bearer abc"), "abc");
});
test("bearerToken rejects others", () => {
  for (const h of [null, "", "Bearer ", "bearer abc", "Basic abc", "abc"]) {
    assert.equal(bearerToken(h), null);
  }
});
```

- [ ] **Step 2:** `npm test` 를 돌려 FAIL(`bearerToken` 없음)을 본다.
- [ ] **Step 3:** `bearerToken` 을 구현한다. 다른 모듈은 import 하지 않는다.
- [ ] **Step 4:** `npm test` 를 돌려 PASS 를 본다.
- [ ] **Step 5:** 커밋한다.

### Task 3: `purge_runs` 표와 마이그레이션

**Files:**
- Modify: `src/db/schema.ts`(파일 끝, 설명 주석 포함)
- Create: `drizzle/0013_*.sql` 과 meta(`npm run db:generate` 가 만든다. 손으로 고치지 않는다)

**Interfaces:**
- Produces: `purgeRuns` 테이블 `purge_runs`. 칸은 다음과 같다.
  - `id uuid pk defaultRandom`
  - `ranAt timestamptz notNull defaultNow` (`ran_at`)
  - `sessionsDeleted integer notNull` (`sessions_deleted`)
  - `verificationsDeleted integer notNull` (`verifications_deleted`)
  - `sessionsCleared integer notNull` (`sessions_cleared`)
  - 색인 `purge_runs_ran_at_idx` (ran_at)

- [ ] **Step 1:** 스키마를 더하고 `npm run db:generate` 를 돌린다. 생성된 SQL 이 `CREATE TABLE "purge_runs"` 와 `CREATE INDEX` 뿐인지 본다. DROP·ALTER 가 있으면 안 된다.
- [ ] **Step 2:** 로컬에 적용한다.
  - Run: `pg_ctlcluster 16 main start; npm run db:migrate`
  - Expected: `migrate: 적용 0013_…`
- [ ] **Step 3:** 커밋한다.

### Task 4: 정리 쿼리

**Files:**
- Create: `src/db/queries/purge.ts`(`import "server-only"`. 기계용이라 `userId` 없음. 머리 주석에 CLAUDE.md 예외·시간대·`updated_at` 보존 이유를 적는다)
- Modify: `src/lib/stats-shape.ts`(`PurgeSummary` 타입만 더함)

**Interfaces:**
- Consumes: `purgeRuns`(Task 3).
- Produces:
  - `type PurgeResult = { sessionsDeleted: number; verificationsDeleted: number; sessionsCleared: number }`
  - `runPurge(): Promise<PurgeResult>`. 한 `db.transaction` 안에서 차례로 실행한다.
    1. `DELETE FROM session WHERE expires_at < (now() AT TIME ZONE 'UTC')`
    2. `DELETE FROM verification WHERE expires_at < (now() AT TIME ZONE 'UTC')`
    3. `UPDATE session SET ip_address = NULL, user_agent = NULL WHERE ip_address IS NOT NULL OR user_agent IS NOT NULL`
    4. `purge_runs` 에 INSERT.

    1~3 은 `tx.execute(sql\`…\`)` 로 쓰고 `rowCount` 를 센다. `db.update(session)` 금지.
  - `loadPurgeSummary(): Promise<PurgeSummary>`. 타입 `PurgeSummary = { lastRunAt: string | null; daily: { date: string; runs: number; sessionsDeleted: number; verificationsDeleted: number; sessionsCleared: number }[] }` 는 `src/lib/stats-shape.ts` 에 정의하고 여기서 import 한다(순수 모듈 규칙). 마지막 실행 시각은 ISO 문자열이다. 최근 7일(한국 시간 날짜, `ran_at AT TIME ZONE 'Asia/Seoul'`)을 날짜 오름차순으로 합계한다. 실행이 없는 날은 빠져도 된다.

- [ ] **Step 1:** 두 함수를 구현한다.
- [ ] **Step 2:** `npm run typecheck` 가 통과하는지 본다.
- [ ] **Step 3: 로컬 시나리오 SQL 을 scratchpad 에 쓴다**(실행 확인은 Task 5 Step 4 에서 정리 주소로 한다. `runPurge` 는 `server-only`·`@/db` 를 써서 node 로 바로 부르지 못한다). `psql` 로 `trip_planner` 에 아래를 넣는다.
  - 사용자 1명.
  - 세션 4개:
    - (a) `expires_at = now() AT TIME ZONE 'UTC' - interval '1 hour'`
    - (b) `+ interval '2 hours'`, IP `'1.2.3.4'`, UA `'ua'`
    - (c) `+ 3 days`, IP `''`, UA `''`
    - (d) `+ 3 days`, IP NULL, UA NULL
    - 모두 `updated_at = '2026-11-30 00:00'`.
  - `verification` 2개: 1분 전에 끝난 것, 5분 뒤에 끝나는 것.
- [ ] **Step 4: 커밋한다.**

시나리오 기대 결과(Task 5 Step 4 에서 확인):
  - Expected:
    - (a)만 지워져 `sessionsDeleted=1`.
    - `verificationsDeleted=1`.
    - `sessionsCleared=2`((b)(c)).
    - 남은 행의 `ip_address`·`user_agent` 는 모두 NULL 이고 `updated_at` 은 모두 `2026-11-30 00:00`.
    - `purge_runs` 1행.
  - 다시 돌리면 0/0/0 이고 `purge_runs` 2행이다.
  - 시나리오를 다시 넣고 `ALTER DATABASE trip_planner SET timezone TO 'Asia/Seoul'` 뒤 dev 서버를 다시 띄워 같은 결과인지 본다. (b)가 남아야 한다. 끝나면 `RESET` 한다.

### Task 5: 정리 주소, 예약, 게이트

**Files:**
- Create: `src/app/api/internal/purge/route.ts`
- Modify: `vercel.json`(`crons: [{ "path": "/api/internal/purge", "schedule": "17 * * * *" }]`. 주석을 달 수 없으니 UTC·매시간이라는 점은 route 머리 주석에 적는다)
- Modify: `.env.example`(`CRON_SECRET=` 과 한 줄 설명)
- Modify: `.github/scripts/human-gate.mjs`(`RISKY_FILES` 에 `"src/db/queries/purge.ts"` 와 #194 주석)
- Modify: `.github/scripts/*.test.mjs`(게이트 시험에 `isRisky("src/db/queries/purge.ts") === true`)
- Modify: `CLAUDE.md`(통계 예외 문장에 정리 주소를 더한다: `src/app/api/internal/**` 는 통계·정리 주소, 정리는 `Authorization: Bearer` 의 `CRON_SECRET`, 쿼리 `src/db/queries/purge.ts`. "셋 다" → "모두")

**Interfaces:**
- Consumes: `bearerToken`, `keyMatches`(Task 2), `runPurge`(Task 4).
- Produces: `GET` → 200 `PurgeResult` JSON (`Cache-Control: no-store`). 열쇠가 틀리거나 없으면 404(본문 없음). `OPTIONS` → 404.

- [ ] **Step 1: 게이트 시험부터 쓴다.** `node --test '.github/scripts/*.test.mjs'` 를 돌려 FAIL 을 본다.
- [ ] **Step 2:** 게이트를 고치고 route 를 쓴다. 첫 줄이 `keyMatches(bearerToken(request.headers.get("authorization")), process.env.CRON_SECRET)` 확인이다. 통계 route 의 모양을 따른다.
- [ ] **Step 3:** `node --test '.github/scripts/*.test.mjs' && npm test && npm run lint && npm run typecheck` 를 돌려 PASS 를 본다.
- [ ] **Step 4: 로컬 확인.**
  - `CRON_SECRET` 없이 `npm run dev`:
    - `curl -i -H 'Authorization: Bearer x' localhost:3000/api/internal/purge` → 404.
    - `purge_runs` 행 수가 그대로인지 본다.
  - `CRON_SECRET=test-secret npm run dev`:
    - 헤더 없이 → 404.
    - `Bearer wrong` → 404.
    - `Bearer test-secret` → 200 과 JSON.
    - `curl -i -X OPTIONS …` → 404.
    - Task 4 시나리오를 넣고 위 기대 결과(두 번 실행, Asia/Seoul 시간대 포함)를 확인한다.
- [ ] **Step 5: 빌드를 확인한다.** CI 값으로 `DATABASE_URL=postgresql://ci:ci@ci.invalid/ci npm run build` 를 돌린다. 성공하고, 빌드 출력에 `/api/internal/purge` 가 동적(ƒ)이어야 한다.
- [ ] **Step 6:** 커밋한다.

### Task 6: 새 세션에 IP·브라우저 정보 저장 안 함

**Files:**
- Modify: `src/lib/auth.ts`(`databaseHooks` 추가. 주석에 #194, `disableIpTracking` 을 쓰지 않는 이유, 반환 모양이 `{data}` 여야 하는 이유를 적는다)

**Interfaces:**
- Produces: `databaseHooks.session.create.before: async () => ({ data: { ipAddress: null, userAgent: null } })`

- [ ] **Step 1:** 훅을 더한다. `plugins: [nextCookies()]` 는 마지막 그대로 둔다.
- [ ] **Step 2:** `npm run typecheck` 를 돌려 PASS 를 본다.
- [ ] **Step 3:** `browser-check` 스킬의 방법으로 로그인 세션을 만든다.
  - 이 저장소의 시험 로그인 방법을 따른다. Better Auth `createSession` 을 거치는 길이어야 한다.
  - `psql -c "SELECT ip_address IS NULL, user_agent IS NULL FROM session ORDER BY created_at DESC LIMIT 1"` → `t | t`.
  - 그 길이 `createSession` 을 거치지 않으면, 대신 `auth.$context` 의 `internalAdapter.createSession` 을 부르는 일회용 스크립트로 확인한다. 스크립트는 scratchpad 에 둔다.
- [ ] **Step 4:** 로그인·로그아웃 화면이 그대로 동작하는지 브라우저로 본다.
- [ ] **Step 5:** 커밋한다.

### Task 7: 통계 — 30일 숫자 빼기, 정리 기록 더하기

**Files:**
- Modify: `src/db/queries/stats.ts`(`last30Days` SQL 제거. 머리 주석의 "활동한 사람" 줄에 정리로 인한 근삿값 흔들림을 더한다, 설계 §5.5)
- Modify: `src/lib/stats-shape.ts`(`activeUsers: { last7Days: number }`. `StatsResponse` 에 `purge: PurgeSummary` 를 더한다)
- Modify: `src/lib/stats-shape.test.mjs`
- Modify: `src/app/api/internal/stats/route.ts`(캐시된 `getDailyStats` 결과에 캐시 밖에서 부른 `loadPurgeSummary()` 를 합쳐 응답)

**Interfaces:**
- Consumes: `loadPurgeSummary`(Task 4), `PurgeSummary`(`stats-shape.ts`, Task 4).
- Produces: 통계 응답에 `purge: { lastRunAt, daily[] }`. `activeUsers.last30Days` 는 없다.

- [ ] **Step 1:** `stats-shape.test.mjs` 의 입력·기대에서 `last30Days` 를 뺀다. 응답에 `last30Days` 가 없는지 단언하는 시험을 더한다. `npm test` 가 FAIL 하는지 본다.
- [ ] **Step 2:** 타입·SQL·route 를 고친다.
- [ ] **Step 3:** `npm test && npm run typecheck && npm run lint` 를 돌려 PASS 를 본다.
- [ ] **Step 4:** 로컬에서 `STATS_API_KEY=k` 로 `curl -H 'x-stats-key: k' localhost:3000/api/internal/stats` 를 부른다. `purge.lastRunAt` 이 Task 5 의 마지막 실행과 같고 `activeUsers` 에 `last7Days` 만 있는지 본다.
- [ ] **Step 5:** 정리를 한 번 더 부른 뒤 통계를 다시 부른다. `lastRunAt` 이 바뀌어야 한다. 캐시 밖에서 읽는다는 확인이다.
- [ ] **Step 6:** 커밋한다.

### Task 8: PR B 마무리

**Files:**
- Modify: `docs/access-rights.md`(한 줄: 2026-12-?? `CRON_SECRET` — 프로덕션 세션을 지우는 기계 주소의 열쇠. 운영자가 Vercel Production 에 Sensitive 로 넣음, #194)

- [ ] **Step 1:** 위험 경로 목록을 확인한다.
  - `git fetch origin main` 한다.
  - `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'` 의 출력을 PR 본문 "사람 확인 필요"에 옮긴다.
- [ ] **Step 2:** `/code-review` 와 `/security-review` 를 돌린다(인증·내부 주소를 건드렸으므로).
- [ ] **Step 3:** PR 을 연다. 본문에 다음을 넣는다.
  - `Closes` 없음.
  - 마이그레이션 SQL 전문, 파괴적 아님, "옛 코드와 새 DB" 두 경우(설계 §5.3).
  - 운영자 할 일(설계 §5.7 1·3).
  - 시험 결과.
- [ ] **Step 4:** draft 를 해제하고, Codex 결과를 본 뒤 자동 머지한다.
- [ ] **Step 5: 머지 뒤 확인한다.**
  - 빌드 로그의 `migrate: 적용 0013_…` 와 READY.
  - 운영자가 첫 실행을 돌린 뒤 통계 주소의 `purge`. 이어서 다음 시간 실행의 `sessionsCleared=0`.
  - 운영자가 알려 준 런타임 오류 건수.
  - 모두 PR 댓글로 남긴다.
- [ ] **Step 6:** 멈춤 알림 예약 작업을 만든다(`create_trigger`, 새 세션, 하루 한 번, 사용자가 정한 시간대가 없으면 한국 오후).
  - 프롬프트: 통계 주소를 `curl` 로 부른다. `purge.lastRunAt` 이 없거나 3시간보다 오래됐으면, 같은 제목의 열린 이슈가 없을 때만 `bug` 이슈 "만료 세션 정리가 멈춤"을 연다. 그 밖에는 아무것도 하지 않는다. 응답의 숫자 외 내용은 이슈에 넣지 않는다.
  - 만든 것을 `docs/status.md` 에 적는다.

---

## PR C — 처리방침 새 판 (12-12 이후, 운영자 확인 뒤)

### Task 9: 새 판과 규칙

**Files:**
- Create: `src/app/privacy/policy-<시행일>.tsx`, `src/app/privacy/<시행일>/page.tsx`(`2026-12-12/page.tsx` 를 본뜸)
- Modify: `src/app/privacy/bodies.tsx`, `src/lib/privacy-versions.ts`(맨 앞에 새 판, 앞 판 `until`), `src/lib/privacy-versions.test.mjs`
- Modify: `.claude/rules/privacy-policy.md`
  - 안내 방법: "회원에게 불리하지 않은 변경은 개정 즉시, 새 판 '처리방침의 변경' 절의 비교 표로".
  - 예외: "시행 전 판은 시행일 전에 바로잡을 수 있다".
- Modify: `docs/status.md`(롤백 금지선에 PR B 의 머지 커밋·배포. '다음 할 일' 갱신)

- [ ] **Step 1: 첫 판을 복사해 설계 §5.6 의 바뀌는 곳만 고친다.**
  - 로그인 기록 항목에서 IP·브라우저 정보를 뺀다.
  - 로그인 기록 보유 기간을 "매시간 정리".
  - 로그인 중 임시 정보 "10분 뒤 쓸 수 없고 매시간 정리".
  - 보안 조치 절의 "최대 10분".
  - 백업 문장을 일반화한다.
  - 파기 기록을 남기고 확인한다는 문장.
  - "처리방침의 변경" 절에 바뀌기 전/뒤 비교 표.
- [ ] **Step 2:** `privacy-versions.test.mjs` 에 새 판이 현재 판이고 앞 판 `until` 이 새 시행일이라는 단언을 더한다. `npm test` 로 FAIL→PASS 를 본다.
- [ ] **Step 3:** `browser-check` 로 `/privacy`, `/privacy/<시행일>`, `/privacy/2026-12-12` 를 본다.
- [ ] **Step 4:** `/code-review` 뒤 PR 을 연다.
  - 본문에 `Closes #194`, 시행일 조건(설계 §5.6)이 채워졌다는 근거(통계 주소 정리 기록)를 적는다.
  - 머지가 미뤄지면 시행일을 고쳐 다시 올린다.
- [ ] **Step 5:** 배포 확인. 열린 '실제로 써 볼 것' 이슈(#117)에 사용자가 볼 것을 더한다. 처리방침 새 판과 비교 표가 그것이다.

# 회원 탈퇴 (#141) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/account` 에서 회원 탈퇴. 함께하는 사람이 있는 내 여행은 넘기고, 남의 금액은 살리고, 나머지 U 데이터는 SQL 한 문으로 지운다.

**Architecture:** 쓰기·읽기 쿼리는 `src/db/queries/user-deletion.ts` 하나(데이터를 바꾸는 CTE 한 문 + 미리 보기). "하루 안 로그인" 판정은 순수 함수(`src/lib/account-deletion.ts`)와 `session.ts` 의 새 함수. 화면은 `/account`(내 정보)와 `/account/delete`(미리 보기 + 확인), Server Action 하나.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle 0.45(neon-http, `db.execute(sql\`…\`)`), Better Auth, node:test, PGlite(scratchpad, 커밋 안 함), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-account-deletion-design.md`

## Global Constraints

- 스키마·마이그레이션 변경 없음. `src/lib/auth.ts` 를 바꾸지 않는다.
- 바뀌는 위험 경로는 `src/lib/session.ts` 하나 → PR 맨 위 "사람 확인 필요", `human-approved` 필요. Claude 는 라벨을 붙이지 않는다.
- 하루 기준 = `session.createdAt` 에서 86400초(Better Auth `freshAge` 기본값과 같음, 같은 `>=` 이면 만료).
- 새 주인 N = 그 여행 `trip_members` 중 `joined_at`, 그다음 `user_id` 가 가장 앞선 사람. 넘겨받을 자격 조건 자리에 `#104` 주석.
- 넘길 여행 = `trips.user_id = U` 이고 `trip_members` 행이 있는 여행(기록인지 따지지 않음). 그 밖의 U 소유 여행은 cascade 로 지운다.
- 일정 밖으로 살리는 행 = 지워지지 않는 모든 여행에서 `schedule_items.for_user_id = U` 인 일정에 붙은 `budget_items` 중 `owner_user_id IS DISTINCT FROM U` 인 행. 제목 = `LEFT(COALESCE(NULLIF(일정 제목,''), 장소 label, NULLIF(일정 place,''), '지운 일정'), EXTRA_TITLE_MAX)`, 날짜 = 일정 날짜.
- 한 행을 두 CTE 가 쓰지 않는다.
- 화면 문구는 한국어. 이메일·user id 를 미리 보기로 넘기지 않는다(본인 이메일을 `/account` 에 보이는 것만 예외). 로그에 이름·이메일·user id 를 남기지 않는다.
- 비로그인 `/account` 는 `redirect("/")` 대신 그 자리에 `GoogleSignInButton callbackURL="/account"` (CLAUDE.md 규칙의 예외, 이유를 주석에: Play 웹 주소 탈퇴).
- `session.cookieCache` 를 켜면 이 기능을 다시 본다는 주석을 `session.ts` 새 함수 옆에 둔다.
- 커밋 전 `npm run lint`, `npm run typecheck`, `npm test`.

## Review Focus

1. **동시에 다른 사람이 U 의 여행에 참여하거나 나감** — 문이 실패하거나 남의 데이터가 사라지지 않아야 한다(참여가 스냅숏에 없어 "혼자인 여행"으로 지워지는 것만 받아들임). Task 1 주석에 판정을 남긴다.
2. **같은 탈퇴 요청이 두 번 옴(두 탭, 두 번 누름)** — 두 번째는 0행이고 오류 없이 "끝남"으로 처리. Task 1 시나리오 `twice`, Task 4 Action 분기.
3. **하루가 넘은 세션으로 화면 검사를 건너뛰고 Action 을 직접 보냄** — 지우지 않고 다시 로그인 문구. Task 4 Step(브라우저 재전송).
4. **넘겨받는 사람이 U 의 나만 일정에 금액을 둔 경우와 U 가 N 의 나만 일정에 내 돈을 둔 경우** — 앞은 일정 밖으로 남고, 뒤는 U 행이라 지워지며 N 의 일정은 그대로. Task 1 시나리오.
5. **U 가 주인이었던 남의 기록** — 주인 이름 줄이 "null"·빈 괄호로 보이지 않는다. Task 5.

---

## File Structure

- Create `src/lib/account-deletion.ts` — 순수: `FRESH_SIGN_IN_SECONDS`, `isFreshSignIn`. 다른 모듈을 import 하지 않는다(단위 시험 규칙).
- Create `src/lib/account-deletion.test.mjs`
- Modify `src/lib/session.ts` — 같은 `getSession` 결과를 공유하는 `getCurrentAccount()` 추가. **위험 경로.**
- Create `src/db/queries/user-deletion.ts` — `getDeletionPreview`, `deleteUserAccount`.
- Create `src/app/account/page.tsx`, `src/app/account/delete/page.tsx`, `src/app/account/delete/delete-account-form.tsx`(`'use client'`), `src/app/account/actions.ts`, `src/app/account/messages.ts`
- Modify `src/app/(tabs)/page.tsx`(홈 머리 "내 정보" 링크, `?deleted=1` 안내), `src/app/(tabs)/tab-bar.tsx`(위쪽 머리 "내 정보" 링크)
- Modify(필요하면) `src/app/trips/[id]/record-banner` 쪽 — 주인 이름 null 표시(Task 5 에서 확인)
- scratchpad(커밋 안 함): `pglite-141/` 하네스

---

### Task 1: 탈퇴 쓰기 쿼리 `deleteUserAccount` + PGlite 하네스

**Files:**
- Create: `src/db/queries/user-deletion.ts`
- scratchpad: `pglite-141/run.mts`, `pglite-141/db.ts`, `pglite-141/tsconfig.json`

**Interfaces:**
- Produces: `deleteUserAccount(userId: string): Promise<boolean>` — `user` 행을 지웠으면 true, 이미 없으면 false. 그리고 Task 2 가 쓰는 내부 조각 `heirSql(tripAlias: string): SQL`(N 의 user_id 를 고르는 스칼라 부분 질의, 별칭은 `recordWithoutMembersSql` 처럼 정규식 검사).

- [ ] **Step 1: 하네스 만들기** — `docs/status.md` '마이그레이션 SQL 을 적용 전에 확인'의 #122 방법: `npm install --no-save @electric-sql/pglite`, scratchpad tsconfig `paths`(`@/db` → `pglite-141/db.ts`, `@/*` → `src/*`), `TSX_TSCONFIG_PATH=… node --conditions=react-server --import tsx pglite-141/run.mts`. `db.ts` 는 `drizzle/*.sql` 을 journal 순서로 적용한 PGlite 를 `globalThis` 에 하나만 둔다. 시나리오마다 새 PGlite.

- [ ] **Step 2: 실패하는 시나리오 쓰기** (`run.mts`, `node:assert/strict`). 사람 U, A, B, C. 각 시나리오 뒤 `SELECT count(*) FROM "user" WHERE id='U'` = 0 과 아래를 확인:
  - `solo`: U 혼자 여행 T1(장소·일정·예산·내 돈) → T1 과 딸린 행 모두 없음.
  - `transfer-earliest`: U 소유 T2, 멤버 B(joined 10:00), A(joined 09:00) → `trips.user_id = 'A'`, A 의 멤버 행 없음, B 멤버 행 그대로, 장소·모두 일정·기준점·예산 설정·모임 지출 개수 그대로, `invite_token_hash` 그대로.
  - `transfer-tie`: 같은 `joined_at` 의 A·B → `user_id` 순으로 'A'.
  - `transfer-single`: 멤버 A 하나 → 주인 A, 멤버 행 0.
  - `member-trip`: A 소유 T3 에 U 멤버. U 나만 일정 X 에 모임 행 g, A 내 돈 a, U 내 돈 u. U 내 예산 → X 없음, g·a 는 `schedule_item_id IS NULL`, `title` = X 제목, `date` = X 날짜; u 없음; U 내 예산 없음; T3 그대로.
  - `transfer-mine`: T2 에서 U 나만 일정에 A 내 돈 → 일정 밖으로 남음. U 가 A 나만 일정에 둔 U 내 돈 → 지워짐, A 일정 그대로.
  - `title-fallback`: 제목 빈 U 나만 일정 + 장소 있음 → 장소 label, 장소 없음·place 글자 있음 → 그 글자, 둘 다 없음 → "지운 일정", 긴 제목 → `EXTRA_TITLE_MAX` 글자.
  - `left-trip-leftover`: U 가 멤버가 아닌 A 여행 T4 에 `for_user_id = U` 일정(옛 배포 잔여) + B 내 돈 → B 행 일정 밖으로 남음.
  - `record-with-member`: U 소유 기록(`detached_at` 있음) + 멤버 B(롤백 잔여) + B 나만 일정·내 돈 → 기록이 B 에게 넘어감, B 의 행 그대로.
  - `others-records`: B 의 기록 R(U 가 `was_owner`, C 도 동행), U 소유 원래 여행 T5 가 혼자가 되어 지워짐 → R 그대로, R 의 동행은 C 만, `R.detached_from_trip_id IS NULL`.
  - `others-untouched`: U 와 무관한 A·B 여행 행 수가 전후 같음.
  - `twice`: 두 번째 호출 → false, 예외 없음.
  - `order-independence`: 같은 시나리오(`member-trip` + `transfer-mine`)를 바깥 SELECT 가 마지막 CTE 대신 앞 CTE 를 먼저 읽게 바꾼 변형 SQL 로도 돌려 같은 결과(#103 Task 5 방식: 하네스에서 `deleteUserAccount` 의 SQL 을 `db.execute` 가로채기로 꺼내 바깥 SELECT 만 바꿈).

- [ ] **Step 3: 시나리오가 실패하는지 확인** — 함수가 없으니 import 오류. Expected: FAIL.

- [ ] **Step 4: `deleteUserAccount` 구현** — `isUuid` 검사 없음(user id 는 text). 한 문의 CTE:
  - `heirs`: `SELECT t.id AS trip_id, ${heirSql("t")} AS heir_id FROM trips t WHERE t.user_id = U AND EXISTS(멤버)`.
  - `heir_rows`: `DELETE FROM trip_members m USING heirs h WHERE m.trip_id = h.trip_id AND m.user_id = h.heir_id`.
  - `handed`: `UPDATE trips SET user_id = h.heir_id, updated_at = now() FROM heirs h WHERE trips.id = h.trip_id`.
  - `item_info`: U 나만 일정(`for_user_id = U`) 중 `trip_id` 가 "지워질 여행"(U 소유이고 heirs 에 없음)이 아닌 것의 id·제목(위 규칙)·날짜.
  - `kept`: `UPDATE budget_items … FROM item_info WHERE schedule_item_id = ii.id AND owner_user_id IS DISTINCT FROM U`.
  - `gone`: `DELETE FROM "user" WHERE id = U RETURNING id`. 바깥 `SELECT id FROM gone`.
  - 파일 맨 위 주석: 왜 한 문인지, cascade 가 문 끝 RI 트리거로 돌아 `handed`·`kept` 결과를 본다는 근거(`deleteScheduleItem` 주석과 같은 논리), 한 행 한 CTE 표, Review Focus 1 의 동시성 판정. `trip-records.ts` 처럼 여러 테이블을 가로지르는 기능이라 테이블별 파일로 나누지 않는다는 한 줄.

- [ ] **Step 5: 시나리오 통과 확인** — Run: `TSX_TSCONFIG_PATH=<scratchpad>/pglite-141/tsconfig.json node --conditions=react-server --import tsx <scratchpad>/pglite-141/run.mts`. Expected: 모든 시나리오 ok. cascade 순서 때문에 실패하면 멈추고 사용자에게 보고(설계 §5.2).

- [ ] **Step 6: lint·typecheck 후 커밋** — `git add src/db/queries/user-deletion.ts && git commit -m "회원 탈퇴 쿼리: 주인 넘기기·남의 금액 살리기·계정 지우기를 한 문으로 (#141)"`

### Task 2: 미리 보기 쿼리 `getDeletionPreview`

**Files:**
- Modify: `src/db/queries/user-deletion.ts`
- scratchpad: `pglite-141/run.mts`

**Interfaces:**
- Consumes: `heirSql(tripAlias)` (Task 1).
- Produces:
  ```ts
  export type DeletionPreview = {
    deleted: { id: string; title: string; isRecord: boolean }[];
    transferred: { id: string; title: string; newOwnerName: string }[];
    left: { id: string; title: string; ownerName: string }[];
  };
  export async function getDeletionPreview(userId: string): Promise<DeletionPreview>;
  ```
  각 목록은 `start_date` 내림차순, 같으면 제목.

- [ ] **Step 1: 실패하는 시나리오** — `preview`: U 의 혼자 여행·기록·멤버 있는 여행(A 가 가장 이름)·A 여행 멤버를 넣고 `getDeletionPreview('U')` 가 각 목록에 정확히 그 여행을, `newOwnerName = A 이름`, `ownerName = A 이름` 으로 돌려준다. `preview-matches-delete`: 같은 데이터에서 미리 보기의 `transferred` 새 주인과 `deleteUserAccount` 뒤 `trips.user_id` 가 같다. 결과 객체에 `email`·`userId` 키가 없다.
- [ ] **Step 2: 실패 확인** — Expected: FAIL(함수 없음).
- [ ] **Step 3: 구현** — 세 SELECT(또는 한 문). `left` 는 `trip_members.user_id = U` 인 여행과 주인 이름.
- [ ] **Step 4: 통과 확인** — 하네스 전체 ok.
- [ ] **Step 5: 커밋** — `"회원 탈퇴 미리 보기 쿼리 (#141)"`

### Task 3: 하루 안 로그인 판정 + `session.ts`

**Files:**
- Create: `src/lib/account-deletion.ts`, `src/lib/account-deletion.test.mjs`
- Modify: `src/lib/session.ts` (위험 경로)

**Interfaces:**
- Produces:
  - `export const FRESH_SIGN_IN_SECONDS = 86400;`
  - `export function isFreshSignIn(signedInAt: Date, now: Date): boolean` — `now - signedInAt < 86400초`.
  - `session.ts`: `export const getCurrentAccount: () => Promise<{ email: string; signedInAt: Date } | null>` — `getCurrentUser()` 와 같은 `cache` 된 `getSession` 결과를 쓴다(내부 `readSession` 으로 묶고 `getCurrentUser` 는 그 위에서 지금과 같은 모양을 돌려준다). 신원은 계속 `getCurrentUser()` 로 읽는다.

- [ ] **Step 1: 실패하는 시험**
  ```js
  test("isFreshSignIn: 하루 안은 true", () => {
    const at = new Date("2026-12-01T00:00:00Z");
    assert.equal(isFreshSignIn(at, new Date("2026-12-01T23:59:59Z")), true);
  });
  test("isFreshSignIn: 정확히 하루면 false (Better Auth freshAge 와 같은 경계)", () => {
    const at = new Date("2026-12-01T00:00:00Z");
    assert.equal(isFreshSignIn(at, new Date("2026-12-02T00:00:00Z")), false);
  });
  test("isFreshSignIn: 미래 시각(시계 어긋남)은 true", () => {
    const at = new Date("2026-12-02T00:00:10Z");
    assert.equal(isFreshSignIn(at, new Date("2026-12-02T00:00:00Z")), true);
  });
  ```
- [ ] **Step 2: 실패 확인** — `npm test`. Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — 위 두 파일. `session.ts` 새 함수 옆에 `cookieCache` 주석(Global Constraints).
- [ ] **Step 4: 통과 확인** — `npm test`, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: 커밋** — `"하루 안 로그인 판정과 현재 계정 정보 읽기 (#141)"`

### Task 4: `/account`·`/account/delete` 화면과 탈퇴 Action

**Files:**
- Create: `src/app/account/page.tsx`, `src/app/account/delete/page.tsx`, `src/app/account/delete/delete-account-form.tsx`, `src/app/account/actions.ts`, `src/app/account/messages.ts`
- Modify: `src/app/(tabs)/page.tsx`, `src/app/(tabs)/tab-bar.tsx`

**Interfaces:**
- Consumes: `getDeletionPreview`, `deleteUserAccount` (Task 1·2), `getCurrentUser`, `getCurrentAccount`, `isFreshSignIn` (Task 3), `GoogleSignInButton`, `SignOutButton`.
- Produces: `deleteAccountAction(prev: { error: string } | null, formData: FormData): Promise<{ error: string }>` (성공하면 redirect 라 돌아오지 않음).

문구(`messages.ts`, 정확히):
- `ACCOUNT_CONFIRM_REQUIRED = "확인했어요에 체크해 주세요."`
- `ACCOUNT_REAUTH_REQUIRED = "본인 확인을 위해 Google 로 다시 로그인해 주세요."`
- `ACCOUNT_DELETE_FAILED = "탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요."`
- 홈 안내: `"탈퇴했어요. 그동안 이용해 주셔서 고마워요."`
- 확인 화면 남는 것 안내: `"함께 가는 여행에 넣은 장소·모두 일정·모임 지출, 넘어가는 여행의 제목·메모는 남은 사람을 위해 남아요. 내 이름은 붙어 있지 않아요."`
- 맨 위: `"탈퇴하면 되돌릴 수 없어요."`

- [ ] **Step 1: `/account`** — Suspense 안에서 `getCurrentUser()`; 없으면 `AppName`, 설명 한 줄, `<GoogleSignInButton callbackURL="/account" />`(예외 주석). 있으면 이름·이메일(`getCurrentAccount`)·`SignOutButton`·맨 아래 `/account/delete` 링크 "회원 탈퇴".
- [ ] **Step 2: `/account/delete`** — 비로그인 `redirect("/account")`. 하루가 넘었으면 `ACCOUNT_REAUTH_REQUIRED` 와 `GoogleSignInButton callbackURL="/account/delete"` 만. 아니면 설계 §5.5 스케치대로 세 목록(빈 목록은 제목째 생략, 모두 비면 "지워질 여행이 없어요"), 넘어가는 줄에 "{이름} 님이 주인이 돼요 · 내 나만 일정·내 돈·내 예산은 지워져요", 나가는 줄에 "(주인: {이름})", 남는 것 안내, `DeleteAccountForm`.
- [ ] **Step 3: `DeleteAccountForm`** — `useActionState(deleteAccountAction, null)`, 체크박스 `name="confirm" value="yes"`, 버튼 "탈퇴하기"(체크 전 비활성, 진행 중 비활성), "취소" 링크(`/account`), 오류 `role="alert"`. 오류가 `ACCOUNT_REAUTH_REQUIRED` 면 그 아래 `GoogleSignInButton callbackURL="/account/delete"`.
- [ ] **Step 4: `deleteAccountAction`** — 순서: `getCurrentUser()`(없으면 `redirect("/")`) → `formData.get("confirm") === "yes"` 아니면 `ACCOUNT_CONFIRM_REQUIRED` → `getCurrentAccount()` 가 없거나 `!isFreshSignIn(signedInAt, new Date())` 면 `ACCOUNT_REAUTH_REQUIRED` → `deleteUserAccount(user.id)`(예외면 `ACCOUNT_DELETE_FAILED`, false 여도 끝난 것으로 진행) → 쿠키 지우기 → `revalidatePath("/", "layout")` → `redirect("/?deleted=1")`. 쿠키: 먼저 `auth.api.signOut({ headers: await headers() })`(nextCookies 가 Set-Cookie 를 붙임)를 try 로 부르고, 세션 행 없이도 `better-auth.session_token`(운영은 `__Secure-` 접두어) 쿠키가 지워지는지 Step 7 에서 확인. 안 지워지면 `(await cookies()).delete(...)` 로 바꾼다. 로그를 남기지 않는다.
- [ ] **Step 5: 링크·안내** — 홈 머리와 `tab-bar.tsx` 위쪽 머리의 `SignOutButton` 앞에 `<Link href="/account">내 정보</Link>`(`quietButtonClass` 계열). 홈 `SignIn` 은 `searchParams.deleted === "1"` 이면 위 홈 안내 한 줄(Next 16: `searchParams` 는 Promise — `node_modules/next/dist/docs/` 확인).
- [ ] **Step 6: lint·typecheck·test 후 커밋** — `"내 정보 화면과 회원 탈퇴 흐름 (#141)"`
- [ ] **Step 7: 브라우저 확인(dev DB)** — `run` 스킬로 `npm run dev`. `docs/status.md` '로그인한 화면의 브라우저 확인'대로 `e2e-test-` 사용자 U·A·B 와 Task 1 `member-trip`·`transfer-earliest` 모양의 여행을 `resolveMigrationTarget(process.env, "dev")` 를 거친 스크립트로 넣는다. 확인:
  - 비로그인 `/account` → 로그인 버튼(홈으로 가지 않음).
  - U 세션 `created_at = now()`: 미리 보기가 넣은 대로 보이고 체크 전 버튼 비활성, 탈퇴 → `/?deleted=1` 안내, 쿠키 사라짐(`context.cookies()`), DB 에서 U 없음·T2 주인 A·A 금액 일정 밖.
  - U 세션 `created_at = now() - 2 days`: `/account/delete` 가 다시 로그인만 보임. 또 신선한 세션 화면에서 `page.route` 로 잡은 Action 요청에 오래된 세션 쿠키를 붙여 다시 보냄(`docs/status.md` 재전송 방법) → `ACCOUNT_REAUTH_REQUIRED`, DB 그대로.
  - 휴대폰 폭(390px) 사진 한 장, 넓은 화면 위쪽 머리 "내 정보".
  - 끝나면 넣은 `e2e-test-` 행을 지운다.

### Task 5: 주인이 탈퇴한 기록의 표시

**Files:**
- Modify(필요할 때만): `RecordBanner`(`src/app/trips/[id]/page.tsx` 안, `ownerName: string | null` 을 받음), 기록 카드(`src/app/ui/trip-row.tsx` 의 `recordOwnerName` 쓰는 곳)

- [ ] **Step 1: 확인** — `ownerName`/`recordOwnerName` 이 null 일 때 지금 문구를 읽는다. "null", 빈 이름, "님과" 같은 어색한 조각이 나오면 고친다. 주인 표시 줄은 이름이 없으면 생략하고 동행 이름만 보인다.
- [ ] **Step 2: 브라우저 확인** — Task 4 Step 7 데이터에 B 의 기록(U 가 `was_owner`)을 더해 U 탈퇴 뒤 B 로 그 기록과 내 여행 탭을 본다.
- [ ] **Step 3: 커밋(바뀐 게 있으면)** — `"주인이 탈퇴한 기록의 이름 줄 (#141)"`

### Task 6: 리뷰·PR·문서

- [ ] **Step 1:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- [ ] **Step 2:** `/code-review`, `/security-review`(소유권·세션). 막는 지적을 고친다.
- [ ] **Step 3:** PR #151 본문: 맨 위 "사람 확인 필요 — `src/lib/session.ts`(현재 계정 정보·로그인 시각 읽기 추가)", `Closes #141`, 마이그레이션 없음, PGlite 시나리오 목록과 결과, 브라우저 확인 결과, 남은 지적. draft 해제 → Codex 결과 뒤 자동 머지(사람 라벨 뒤).
- [ ] **Step 4:** 이슈 메모(댓글): #104(넘겨받을 자격 조건 자리 `heirSql`, 고칠 수 있는 사람이 없을 때 결정), #142(`/account` 가 탈퇴 방법·바로 파기·남는 함께 쓰는 데이터·백업 보존 기간은 운영자가 Neon 콘솔에서 확인), #117(실제 기기에서 탈퇴·다시 로그인 확인).
- [ ] **Step 5:** 머지·배포 확인 뒤 `docs/status.md` '다음 할 일'(#141 끝 → #142)과 '알아 둘 것'(탈퇴 쿼리 위치, 새 쓰기 쿼리를 더할 때 탈퇴 문의 cascade 영향 확인)을 docs PR 로.

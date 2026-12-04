# 회원 접속기록 3개월 보관 구현 계획 (#164)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 처리방침에서 접속 기록을 알리는 판이 시행된 날부터, 로그인한 회원의 회원 번호·IP·시각(10분에 한 줄)과 탈퇴 회원의 이메일을 서울 Cloud Storage 버킷에 93일 보관한다. 그 판은 7일 전에 처리방침 화면과 탭 화면 공지 한 줄로 미리 알린다.

**Architecture:** 시행 여부는 처리방침 판 목록(`src/lib/privacy-versions.ts`)의 날짜와 판별 표지(`memberAccessLog`)로 정한다. 그래서 코드(PR 1)는 표지가 붙은 판이 없는 동안 아무것도 하지 않고, 처리방침 새 판(PR 2, #194 판 뒤)이 수집을 켠다. 기록은 순수 모듈(이름·내용·IP·10분 묶음)과 GCS 업로드 모듈로 나누고, `getCurrentUser()` 가 `after()` 로, 탈퇴가 지우기 전에 부른다. 인증은 DB 와 같은 Vercel OIDC → Workload Identity 를 공용 함수로 뽑아 쓴다.

**Tech Stack:** Next.js 16 App Router(`cacheComponents`, `after`, `'use cache'`+`cacheLife`), `google-auth-library`(`ExternalAccountClient`, 이미 의존성), `@vercel/oidc`, Cloud Storage JSON API, Terraform(google provider), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-member-access-log-design.md`

## Global Constraints

- 파일 내용: 접속 `{"type":"access","userId","ip","at"}`, 탈퇴 `{"type":"withdrawn","userId","email","at"}`. 다른 칸 없음. `at` 은 ISO 문자열(UTC).
- 파일 이름: `<access|withdrawn>/<UTC YYYY>/<MM>/<DD>/<HH>/<randomUUID>.json`. 이름에 회원 번호·IP·이메일 금지.
- 업로드는 `ifGenerationMatch=0`(있으면 실패). 앱 권한은 이 버킷에만 `roles/storage.objectCreator`.
- 10분 묶음: 같은 (회원, IP) 는 600,000ms 안에 한 번. 메모리 상한 10,000 항목.
- 버킷: 서울(`var.region`), `STANDARD`, 균일 접근, 공개 접근 차단, 보존 정책 93일(잠그지 않음), 수명 주기 `age = 93` 삭제, 소프트 삭제 0, 버전 관리 끔.
- 수집은 `memberAccessLog: true` 판의 시행일(한국 시간 0시) 이후만. 프로덕션(`VERCEL_ENV === "production"`)이 아니면 아무것도 하지 않는다.
- 회원 정보를 `console.*` 에 넣지 않는다. 실패는 `LoggableError` 고정 문구만(`src/lib/log-scrub.ts`).
- 사용자에게 보이는 문구는 한국어. 색은 `globals.css` 토큰만.
- 순수 모듈(`*.test.mjs` 가 import 하는 것)은 다른 앱 모듈을 import 하지 않는다(`docs/status.md`).
- 커밋 전 `npm run lint`, `npm run typecheck`, `npm test`.

## Review Focus

1. `after()` 안에서 Vercel OIDC 토큰을 못 얻는 경우(요청 문맥 밖) → 기록이 조용히 0건이 되면 안 된다. 업로드 모듈이 토큰을 `after` **밖**(요청 중)에서 미리 얻지 않아도 되는지 Vercel `@vercel/oidc` 문서로 확인하고, 안 되면 토큰을 요청 중에 받아 넘긴다. → Task 5 Step 1 의 `getToken` 주입 시험 + Task 6 Step 4.
2. 위조한 `x-forwarded-for` 머리글(예: `"1.2.3.4, 5.6.7.8"`, `"not-an-ip"`) → 유효한 IP 하나만 쓰고, 값이 IP 가 아니면 기록하지 않는다. → Task 4 Step 1.
3. 시행일 하루 전·당일 0시(한국 시간) 경계 → 전날 23:59 KST 는 수집 안 함, 당일 00:00 KST 는 수집. → Task 1 Step 1.
4. 탈퇴 중 업로드 실패, 또는 프로덕션인데 버킷 환경 변수가 없음 → 탈퇴하지 않고 `ACCOUNT_DELETE_FAILED`. 시행 전이면 업로드 없이 탈퇴. → Task 6 Step 1.
5. 업로드가 실패한 (회원, IP) → 다음 요청에서 다시 시도(묶음 표시를 지움). → Task 4 Step 1.

---

## PR 1 (이 브랜치): 꺼진 채로 들어가는 기록 코드, 시행 예정 판 표시, 인프라, 문서

### Task 1: 판 목록에 날짜 판별과 접속기록 표지

**Files:**
- Modify: `src/lib/privacy-versions.ts`
- Test: `src/lib/privacy-versions.test.mjs`

**Interfaces:**
- Produces:
  - 판 항목 타입에 `memberAccessLog?: true` 추가(`PRIVACY_VERSIONS` 의 `satisfies` 타입).
  - `kstDate(now: Date): string` — 한국 시간 날짜 `"YYYY-MM-DD"`.
  - `privacyVersionAt(now: Date): { effective: PrivacyEffective; until: string | null }` — `effective <= kstDate(now)` 인 판 중 맨 앞.
  - `upcomingPrivacyVersion(now: Date): { effective: PrivacyEffective } | null` — `effective > kstDate(now)` 인 판(있으면 맨 앞의 하나).
  - `memberAccessLogActive(now: Date): boolean` — `privacyVersionAt(now).memberAccessLog === true`. 수집하는 동안의 판은 모두 표지를 단다(뒤 판이 표지를 빼면 수집이 멈춘다 — 변호사 답이 "의무 없음"일 때 쓰는 길).
  - `currentPrivacyVersion()` 은 지운다. 쓰는 곳(`src/app/privacy/page.tsx`)은 Task 2 가 고친다.

- [ ] **Step 1: 실패하는 시험을 쓴다** (`privacy-versions.test.mjs`). 판 목록이 지금 하나뿐이므로 판별 함수는 목록을 인자로 받는 내부 함수를 함께 내보내 가짜 목록으로 시험한다: `privacyVersionAtIn(list, now)`, `upcomingPrivacyVersionIn(list, now)`, `memberAccessLogActiveIn(list, now)`.

```js
const LIST = [
  { effective: "2027-01-10", until: null, memberAccessLog: true },
  { effective: "2026-12-20", until: "2027-01-10" },
  { effective: "2026-12-12", until: "2026-12-20" },
];
test("kstDate 는 UTC+9 날짜", () => {
  assert.equal(kstDate(new Date("2027-01-09T14:59:59Z")), "2027-01-09");
  assert.equal(kstDate(new Date("2027-01-09T15:00:00Z")), "2027-01-10");
});
test("시행일 전날 23:59 KST 는 앞 판, 당일 0시 KST 는 새 판", () => {
  assert.equal(privacyVersionAtIn(LIST, new Date("2027-01-09T14:59:59Z")).effective, "2026-12-20");
  assert.equal(privacyVersionAtIn(LIST, new Date("2027-01-09T15:00:00Z")).effective, "2027-01-10");
});
test("시행 예정 판", () => {
  assert.equal(upcomingPrivacyVersionIn(LIST, new Date("2027-01-03T00:00:00Z"))?.effective, "2027-01-10");
  assert.equal(upcomingPrivacyVersionIn(LIST, new Date("2027-01-10T00:00:00Z")), null);
});
test("접속기록 수집은 표지 판 시행일부터", () => {
  assert.equal(memberAccessLogActiveIn(LIST, new Date("2027-01-09T14:59:59Z")), false);
  assert.equal(memberAccessLogActiveIn(LIST, new Date("2027-01-09T15:00:00Z")), true);
});
test("지금 목록에는 표지 판이 없어 수집하지 않는다", () => {
  assert.equal(memberAccessLogActive(new Date("2030-01-01T00:00:00Z")), false);
});
```

  기존 "첫 판은 지금 판이다" 시험은 `privacyVersionAt(new Date("2026-12-12T00:00:00+09:00"))` 로 바꾼다. 목록 규칙 시험(맨 앞만 `until: null`, 이어짐)은 그대로 둔다.

- [ ] **Step 2: 시험이 실패하는지 본다** — `npm test` → `kstDate is not a function` 류로 FAIL.
- [ ] **Step 3: 구현한다.** `kstDate` 는 `new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)`. 날짜 비교는 문자열 비교(형식이 고정).
- [ ] **Step 4: `npm test` → PASS.** (`npm run typecheck` 는 Task 2 뒤에 통과한다.)
- [ ] **Step 5: Task 2 와 함께 커밋.**

### Task 2: `/privacy` 가 날짜로 판을 고르고, 시행 예정 판을 안내

**Files:**
- Modify: `src/app/privacy/page.tsx`, `src/app/privacy/privacy-document.tsx`, `.claude/rules/privacy-policy.md`

**Interfaces:**
- Consumes: Task 1 의 `privacyVersionAt`, `upcomingPrivacyVersion`.
- Produces: `PrivacyDocument` 의 `version` prop 에 `upcoming?: boolean`(시행 예정 판의 정적 페이지가 쓴다).

- [ ] **Step 1: `/privacy` 를 시간 기반 캐시로 바꾼다.** 페이지 본문을 `'use cache'` + `cacheLife('hours')` 인 async 컴포넌트로 감싸고 그 안에서 `new Date()` 로 `privacyVersionAt`·`upcomingPrivacyVersion` 을 고른다(`node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md` 'Random values and timestamps', `04-functions/cacheLife.md`). `ensureStatic = "navigation"` 은 그대로 두고 `npm run build` 가 통과하는지 본다. 빌드가 이 조합을 거절하면 멈추고 보고한다(화면 정적 요구와 날짜 전환이 부딪힘 — 설계 결정 필요).
- [ ] **Step 2: 시행 예정 판이 있으면** 본문 위에 한 줄: `"{시행일}부터 바뀌는 처리방침이 있어요. "` + 링크 `"바뀌는 판 보기"`(`/privacy/<시행일>`). 시행 예정 판의 정적 페이지(PR 2 가 만듦)는 `version.upcoming` 이면 `"이 판은 {시행일}부터 적용됩니다."` + `"지금 판 보기"` 를 보인다. '이전 판' 목록에는 시행 예정 판을 넣지 않는다.
- [ ] **Step 3: 브라우저 확인**(`browser-check` 스킬): `/privacy` 가 지금과 같게 보인다(시행 예정 판이 없으므로 안내 없음). 360px 에서 넘침 없음.
- [ ] **Step 4: `.claude/rules/privacy-policy.md`** 마지막 줄 "안내 방법은 첫 개정 때 정한다" 를 고친다: 불리하지 않은 변경은 시행일 = 배포일(#194), **불리한 변경**은 시행일 = 배포일 + 7일 이상, `/privacy` 시행 예정 안내 + 탭 화면 공지 한 줄(#164). 새 판 항목에 `memberAccessLog` 같은 표지를 바꿀 때는 그 판의 PR 이 수집을 켜고 끈다는 점.
- [ ] **Step 5: `npm run lint && npm run typecheck && npm test && npm run build`, 커밋** — `feat: 처리방침 판을 날짜로 고르고 시행 예정 판을 안내 (#164)`.

### Task 3: 탭 화면 공지 한 줄

**Files:**
- Create: `src/app/ui/privacy-notice.tsx`
- Modify: `src/app/(tabs)/layout.tsx`

**Interfaces:**
- Consumes: Task 1 의 `upcomingPrivacyVersion`; `getCurrentUser()`.

- [ ] **Step 1: `PrivacyNotice` Server Component** — `getCurrentUser()` 가 null 이면 아무것도 그리지 않는다(로그인 화면에는 없음). `getCurrentUser` 가 `connection()` 을 부른 뒤라 `new Date()` 를 쓸 수 있다. `upcomingPrivacyVersion(new Date())` 가 있으면 `"개인정보 처리방침이 {M}월 {D}일부터 바뀌어요."` + 링크 `"바뀌는 내용 보기"`(`/privacy/<시행일>`). 닫기 버튼 없음.
- [ ] **Step 2: `(tabs)/layout.tsx`** 의 위쪽 `TabNav` 앞에 `<Suspense fallback={null}><PrivacyNotice /></Suspense>`. 탭 막대 배치(body 의 바로 아래 자식)를 깨지 않는지 본다.
- [ ] **Step 3: 브라우저 확인** — 판 목록에 미래 판이 없으므로 보이지 않아야 한다. 임시로 목록에 미래 판을 넣지 말고, 컴포넌트에 `now` 를 주입할 수 있게(`now?: Date` prop) 해서 개발 화면에서만 확인한 뒤 되돌린다. 360px·어두운 모드에서 탭 막대와 겹치지 않는지.
- [ ] **Step 4: lint·typecheck·test, 커밋** — `feat: 처리방침 변경을 탭 화면 위에 알림 (#164)`.

### Task 4: 기록의 순수 부분 (이름·내용·IP·10분 묶음)

**Files:**
- Create: `src/lib/member-access-record.ts`
- Test: `src/lib/member-access-record.test.mjs`

**Interfaces:**
- Produces:
  - `pickClientIp(get: (name: string) => string | null): string | null` — `x-real-ip` 먼저, 없으면 `x-forwarded-for` 의 첫 값. `node:net` `isIP` 로 검사, 아니면 null. 어느 머리글을 믿을지는 Vercel 문서(`mcp__Vercel__search_vercel_documentation`, "x-forwarded-for", "x-real-ip")로 확인해 주석에 원문 한 줄과 함께 적는다. 문서가 다른 머리글을 권하면 그것으로 바꾼다.
  - `recordObjectName(type: "access" | "withdrawn", at: Date, id: string): string`.
  - `accessRecordBody(userId: string, ip: string, at: Date): string` / `withdrawnRecordBody(userId: string, email: string, at: Date): string` — `JSON.stringify` 결과.
  - `class AccessDedupe { constructor(windowMs = 600_000, max = 10_000); claim(userId: string, ip: string, nowMs: number): boolean; release(userId: string, ip: string): void }` — `claim` 은 쓸 차례면 표시하고 true. `release` 는 실패 뒤 표시를 지운다. 상한을 넘으면 가장 오래 넣은 것부터 지운다(Map 삽입 순서).

- [ ] **Step 1: 실패하는 시험을 쓴다.**

```js
test("pickClientIp", () => {
  const h = (o) => (n) => o[n] ?? null;
  assert.equal(pickClientIp(h({ "x-real-ip": "203.0.113.7" })), "203.0.113.7");
  assert.equal(pickClientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })), "203.0.113.7");
  assert.equal(pickClientIp(h({ "x-forwarded-for": "2001:db8::1" })), "2001:db8::1");
  assert.equal(pickClientIp(h({ "x-real-ip": "not-an-ip" })), null);
  assert.equal(pickClientIp(h({})), null);
});
test("이름에는 시간 폴더와 id 만", () => {
  assert.equal(
    recordObjectName("access", new Date("2026-12-20T13:05:00Z"), "abc"),
    "access/2026/12/20/13/abc.json",
  );
});
test("내용은 정한 칸만", () => {
  const at = new Date("2026-12-20T13:05:00Z");
  assert.deepEqual(JSON.parse(accessRecordBody("u1", "203.0.113.7", at)),
    { type: "access", userId: "u1", ip: "203.0.113.7", at: "2026-12-20T13:05:00.000Z" });
  assert.deepEqual(JSON.parse(withdrawnRecordBody("u1", "a@example.com", at)),
    { type: "withdrawn", userId: "u1", email: "a@example.com", at: "2026-12-20T13:05:00.000Z" });
});
test("10분 묶음, 실패하면 다시", () => {
  const d = new AccessDedupe(600_000, 3);
  assert.equal(d.claim("u", "1.1.1.1", 0), true);
  assert.equal(d.claim("u", "1.1.1.1", 599_999), false);
  assert.equal(d.claim("u", "1.1.1.1", 600_000), true);
  assert.equal(d.claim("u", "2.2.2.2", 600_001), true);
  d.release("u", "2.2.2.2");
  assert.equal(d.claim("u", "2.2.2.2", 600_002), true);
});
test("상한을 넘으면 오래된 것부터 지운다", () => {
  const d = new AccessDedupe(600_000, 2);
  d.claim("a", "1.1.1.1", 0); d.claim("b", "1.1.1.1", 0); d.claim("c", "1.1.1.1", 0);
  assert.equal(d.claim("a", "1.1.1.1", 1), true);
});
```

- [ ] **Step 2: `npm test` → FAIL.**
- [ ] **Step 3: 구현.** `node:net` 만 import(앱 모듈 import 금지).
- [ ] **Step 4: `npm test` → PASS.**
- [ ] **Step 5: 커밋** — `feat: 접속기록 파일 이름·내용·IP·10분 묶음 (#164)`.

### Task 5: GCP 인증 공용화와 버킷 업로드

**Files:**
- Create: `src/lib/gcp-auth.ts`, `src/lib/member-access-store.ts`
- Modify: `src/lib/db-connect.ts`(`cloudSqlAuth` 가 `gcpAuthClient` 를 쓰게)
- Test: `src/lib/member-access-store.test.mjs`, 기존 `src/lib/db-connect.test.mjs` 는 그대로 통과

**Interfaces:**
- Consumes: Task 4 의 `recordObjectName`, `accessRecordBody`, `withdrawnRecordBody`.
- Produces:
  - `gcpAuthClient(opts: { audience: string; serviceAccount: string; scopes?: string[] }, getToken: (audience: string) => Promise<string>): AuthClient` (`gcp-auth.ts`, `db-connect.ts` 의 `ExternalAccountClient.fromJSON` 블록을 옮긴 것. `server-only` 를 쓰지 않는다 — 스크립트가 import).
  - `memberAccessStoreConfig(env: Record<string, string | undefined>): { bucket: string; audience: string; serviceAccount: string } | null | "misconfigured"` — `VERCEL_ENV !== "production"` 이면 null, 프로덕션인데 `MEMBER_ACCESS_BUCKET`·`GCP_WIF_AUDIENCE`·`GCP_SERVICE_ACCOUNT_EMAIL` 중 하나라도 없으면 `"misconfigured"`.
  - `putRecord(config, objectName: string, body: string, deps: { request: (opts: { url: string; method: "POST"; params: Record<string,string>; data: string; headers: Record<string,string> }) => Promise<unknown> }): Promise<void>` — `POST https://storage.googleapis.com/upload/storage/v1/b/<bucket>/o`, params `{ uploadType: "media", name: objectName, ifGenerationMatch: "0" }`, `Content-Type: application/json`. 실패는 `LoggableError("[member-access] 업로드 실패")` 로 던진다(원래 오류 메시지를 싣지 않는다).
  - 기본 `deps.request` 는 `gcpAuthClient({ ..., scopes: ["https://www.googleapis.com/auth/devstorage.read_write"] }, getVercelOidcToken 래퍼).request`. 클라이언트는 모듈 안에 한 번 만들어 재사용(토큰 캐시).

- [ ] **Step 1: 실패하는 시험** — 가짜 `request` 로 URL·params·헤더·본문을 확인, `request` 가 던지면 `LoggableError` 이고 메시지에 원래 오류 문구가 없음, `memberAccessStoreConfig` 의 세 경우(프리뷰 → null, 프로덕션 빠짐 → `"misconfigured"`, 다 있음 → 객체).
- [ ] **Step 2: `npm test` → FAIL.**
- [ ] **Step 3: 구현.** `db-connect.ts` 는 `gcpAuthClient({ audience, serviceAccount }, deps.getToken)` 를 부르게만 바꾼다(동작 같음). `ifGenerationMatch`·`uploadType=media` 를 Cloud Storage JSON API 문서로 확인(Context7 또는 문서 사이트).
- [ ] **Step 4: `npm test` → PASS(기존 db-connect 시험 포함), typecheck.**
- [ ] **Step 5: 커밋** — `feat: GCP 인증 공용화, 접속기록 버킷 업로드 (#164)`.

### Task 6: 접속·탈퇴에 연결

**Files:**
- Create: `src/lib/member-access.ts`(`import "server-only"`)
- Modify: `src/lib/session.ts`, `src/app/account/actions.ts`
- Test: `src/lib/member-access-record.test.mjs` 에 더할 것 없음. 연결 판정은 `member-access.ts` 에서 순수 함수로 뽑아 시험: `src/lib/member-access-gate.ts` + `.test.mjs`

**Interfaces:**
- Consumes: Task 1 `memberAccessLogActive`, Task 4, Task 5.
- Produces:
  - `withdrawalRecordPlan(active: boolean, config: ReturnType<typeof memberAccessStoreConfig>): "skip" | "write" | "fail"` (`member-access-gate.ts`, 순수): 시행 전 → skip, 프리뷰(null) → skip, `"misconfigured"` → fail, 객체 → write.
  - `scheduleAccessRecord(userId: string, ip: string | null, now: Date): void` — 시행 전·설정 없음·ip null 이면 아무것도 안 함. `AccessDedupe.claim` 이 true 면 `after(() => putRecord(...).catch(...))`, 실패하면 `release` 하고 `console.error(new LoggableError("[member-access] 접속 기록 실패"))`.
  - `recordWithdrawal(userId: string, email: string, now: Date): Promise<void>` — plan 이 fail 이면 `LoggableError` 를 던지고, write 면 업로드를 기다린다.

- [ ] **Step 1: 실패하는 시험** (`member-access-gate.test.mjs`): `withdrawalRecordPlan` 네 경우 — `(false, {…}) → "skip"`, `(true, null) → "skip"`, `(true, "misconfigured") → "fail"`, `(true, {…}) → "write"`.
- [ ] **Step 2: `npm test` → FAIL, 구현, PASS.**
- [ ] **Step 3: `session.ts` 의 `getCurrentUser`** — 세션이 있으면 `const h = await headers()` 로 `pickClientIp(n => h.get(n))`, `scheduleAccessRecord(id, ip, new Date())`. `after` 는 Server Component 에서 `headers()` 를 콜백 안에서 쓸 수 없으므로(`after.md` 'With request APIs') 값은 밖에서 읽어 넘긴다. 주석에 "개인정보 처리방침의 접속 기록(#164)" 을 적는다.
- [ ] **Step 4: OIDC 토큰 확인** — `@vercel/oidc` 의 `getVercelOidcToken` 이 `after` 콜백 안에서도 토큰을 얻는지 문서(node_modules/@vercel/oidc 의 README·소스)로 확인한다. 요청 문맥에서만 된다면 `scheduleAccessRecord` 가 `after` 를 걸기 전에 토큰 공급자를 요청 중에 한 번 부르도록 바꾸고(예: `ExternalAccountClient.getAccessToken()` 을 요청 중 시작한 Promise 로 넘김) 그 근거를 주석에 적는다.
- [ ] **Step 5: `deleteAccountAction`** — 재인증 확인 뒤, `deleteUserAccount` 앞에 `try { await recordWithdrawal(user.id, account.email, new Date()) } catch { return { error: ACCOUNT_DELETE_FAILED } }`. 순서 주석(설계 §5.4).
- [ ] **Step 6: 로컬 확인** — `pg_ctlcluster 16 main start`, `npm run dev`, 로그인 화면·홈·탈퇴가 지금과 같게 동작(시행 전·프리뷰라 아무것도 쓰지 않음). `browser-check` 스킬.
- [ ] **Step 7: lint·typecheck·test, 커밋** — `feat: 접속·탈퇴 때 접속기록을 쓴다(시행 전에는 꺼짐) (#164)`.

### Task 7: 인프라

**Files:**
- Create: `infra/member-access.tf`
- Modify: `infra/project.tf`(API 에 `storage.googleapis.com`, Storage DATA_READ 감사), `infra/logging.tf`(`access_log_filter` 에 이 버킷 읽기), `infra/outputs.tf`(버킷 이름), `infra/README.md`, `.env.example`(`MEMBER_ACCESS_BUCKET` 이름만)

- [ ] **Step 1: `member-access.tf`** — `google_storage_bucket.member_access`: `name = "${var.project_id}-member-access"`, `location = var.region`, `storage_class = "STANDARD"`, `uniform_bucket_level_access = true`, `public_access_prevention = "enforced"`, `retention_policy { retention_period = 93 * 86400, is_locked = false }`, `lifecycle_rule { condition { age = 93 } action { type = "Delete" } }`, `soft_delete_policy { retention_duration_seconds = 0 }`, `versioning { enabled = false }`, `force_destroy = false`. `google_storage_bucket_iam_member.app_member_access`: `role = "roles/storage.objectCreator"`, `member = "serviceAccount:${google_service_account.app.email}"`. 각 속성 이름은 Context7(`hashicorp/terraform-provider-google`)로 확인.
- [ ] **Step 2: `project.tf`** — `storage.googleapis.com` 을 API 목록에, `google_project_iam_audit_config.storage`(`service = "storage.googleapis.com"`, `DATA_READ` 만).
- [ ] **Step 3: `logging.tf`** — `access_log_filter` 에 한 줄: `(protoPayload.serviceName="storage.googleapis.com" AND resource.labels.bucket_name="${google_storage_bucket.member_access.name}" AND logName:"cloudaudit.googleapis.com%2Fdata_access")`, 주석 "운영자의 회원 접속기록 읽기(#164). 앱은 읽기 권한이 없다". 앱 쓰기는 DATA_WRITE 를 켜지 않아 남지 않는다.
- [ ] **Step 4: `terraform fmt -check` 와 `terraform validate`**(`terraform init -backend=false`). 설치돼 있지 않으면 설치 가능 여부를 보고, 안 되면 PR 에 "검증 못 함" 으로 적는다.
- [ ] **Step 5: `infra/README.md`** — 적용 순서: ① PR 머지 전 운영자가 로그 탐색기에서 Step 3 필터를 그대로 넣어 다른 버킷 읽기가 걸리지 않는지 미리 보기(잠금 버킷은 400일 지울 수 없음) ② `terraform apply` ③ 확인: 버킷 설정(보존 93일·잠금 아님, 수명 주기 93일, 소프트 삭제 0, 버전 끔), 버킷 IAM 에 앱 objectCreator 하나, Storage DATA_READ 감사 ④ Vercel Production 에 `MEMBER_ACCESS_BUCKET`(비밀 아님, 그래도 Sensitive 로 넣어도 무방) ⑤ 운영자가 버킷 객체를 한 번 나열해 보고 그 읽기가 `access-log` 버킷에 남는지.
- [ ] **Step 6: 커밋** — `infra: 회원 접속기록 버킷과 운영자 읽기 감사 (#164)`.

### Task 8: 문서와 기록

**Files:**
- Create: `docs/runbooks/member-access-requests.md`
- Modify: `docs/access-rights.md`, `docs/production-access.md`, `docs/access-log-review.md`

- [ ] **Step 1: 운영 문서** (설계 §5.7 그대로): 허가서 종류 구분, 허가 범위만 제공, 인적 사항도 영장·허가서 있을 때만, Cloud Shell 명령(`gcloud storage cp "gs://<버킷>/access/2026/12/20/1[3-5]/*" ./out/` 뒤 `jq` 로 userId·ip 거르기, KST→UTC 변환 표), 탈퇴 이메일 찾기(`withdrawn/`), 제공 대장 양식(빈칸)과 보관 위치(운영자 Google Drive 비공개 폴더, 7년), 반기 보고, 회원 본인의 열람·삭제 요구 처리(제36조① 단서, ④ 통지), 시행 뒤 약 94일 "94일 넘은 파일 0개" 확인 명령.
- [ ] **Step 2: `docs/access-rights.md`** 한 줄(권한 기록 형식 그대로): 앱 서비스 계정에 회원 접속기록 버킷 objectCreator, 버킷 생성(운영자만 읽음), Storage DATA_READ 감사. 적용일은 운영자 적용 뒤 채운다는 표시.
- [ ] **Step 3: `docs/production-access.md`** — 새 버킷, 세션 읽기 전용 계정은 권한 없음. **`docs/access-log-review.md`** — 월간 점검에 이 버킷 읽기 줄을 보는 항목.
- [ ] **Step 4: 커밋** — `docs: 회원 접속기록 운영 문서·권한 기록 (#164)`.
- [ ] **Step 5: PR 1** — draft, 본문 맨 위 "사람 확인 필요"(위험 경로: `human-gate` 의 `riskyFiles` 출력 붙임), `Refs #164`(닫지 않음 — PR 2 가 닫는다), "이 PR 만으로는 아무것도 수집하지 않음" 과 그 근거(판 표지 없음). 운영자 할 일(Task 7 Step 5 순서). #186 에 설계 §5.9 의 질문 (c)~(g) 를 댓글로 더한다. `/code-review`, 인증 코드를 건드렸으므로 `/security-review`.

## PR 2 (#194 처리방침 판이 시행된 뒤): 처리방침 새 판으로 수집 켜기

### Task 9: 접속기록을 알리는 처리방침 판

**Files:**
- Create: `src/app/privacy/policy-<시행일>.tsx`, `src/app/privacy/<시행일>/page.tsx`
- Modify: `src/app/privacy/bodies.tsx`, `src/lib/privacy-versions.ts`, `src/lib/privacy-versions.test.mjs`

- [ ] **Step 1: 시행일을 정한다** — 머지·배포일(한국 시간) + 7일 이상. 그 전에 #194 판이 시행됐고, Task 7 이 적용됐고, 운영자가 Vercel 에 `MEMBER_ACCESS_BUCKET` 을 넣었는지 확인한다. 하나라도 아니면 멈춘다.
- [ ] **Step 2: 본문** — 앞 판을 복사해 설계 §5.8 의 항목을 더한다: 처리 항목 "접속 기록 — 회원 식별번호, IP 주소, 이용 시각 — 3개월(통신비밀보호법 제15조의2, 같은 법 시행령 제41조)", 탈퇴 뒤 남는 정보 "탈퇴 회원의 이메일 주소와 회원 식별번호 — 탈퇴 뒤 3개월", 분리 보관 사실과 위치(Google Cloud 서울 리전), 수탁자 Google Cloud Korea 업무에 이 보관, 권리 절의 삭제 예외(제36조① 단서), 바뀌기 전후 비교 표. 문구 초안은 PR 본문에 붙여 사용자 확인을 받는다.
- [ ] **Step 3: 판 목록** — 맨 앞에 `{ effective: "<시행일>", until: null, memberAccessLog: true }`, 앞 판 `until` 채움. 정적 폴더 페이지는 `version.upcoming` 을 시행일 전이면 true 로(같은 `'use cache'` 방식). 시험: `memberAccessLogActive` 가 시행일 전날 false, 당일 true.
- [ ] **Step 4: 브라우저 확인** — `/privacy` 안내 줄, `/privacy/<시행일>` "적용됩니다" 줄, 탭 화면 공지 한 줄(로그인), 로그인 화면에는 없음.
- [ ] **Step 5: PR 2** — `Closes #164`, 공지일에 머지. 본문에 롤백 판정: 시행일 뒤 PR 1 이전 배포로 되돌리면 기록이 멈춰 처리방침과 어긋나므로, 필요하면 `docs/status.md` 롤백 금지선에 더한다. 머지·배포 확인 뒤 `docs/status.md` 의 '다음 할 일' 을 고친다. 시행일 다음 날·약 94일 뒤 확인을 #117 에 적는다(설계 §5.6). 배포 확인 결과(공지일 파일 0개, 시행 다음 날 개수, 운영자 읽기가 접속기록에 남음)를 PR 댓글로.

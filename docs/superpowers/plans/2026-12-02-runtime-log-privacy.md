# 런타임 로그 개인정보 (#149) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버 로그에 회원 내용(쿼리 값, DB 원문 메시지, 오류에 붙은 입력값)과 초대 비밀값이 남지 않게 한다.

**Architecture:** `src/instrumentation.ts` 가 서버 시작 때 `console.*` 를 감싸고, 넘어온 오류를 "정한 칸만 남긴" 글자로 바꾼다(`src/lib/log-scrub.ts`, 순수 함수). 초대 링크는 `/invite#<비밀값>` 으로 옮겨 비밀값이 요청 경로에 실리지 않게 하고, 미리보기는 Server Action 본문으로 받는다. 초대 부분과 거르개는 커밋을 나눠 초대 부분만 되돌릴 수 있게 한다.

**Tech Stack:** Next 16.4.6 App Router(cacheComponents), React 19, TypeScript, `node --test`(`.test.mjs` 가 `.ts` 를 직접 import), Biome, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-runtime-log-privacy-design.md`

## Global Constraints

- 위험 경로(`CLAUDE.md` 목록)를 건드리지 않는다. 특히 `src/db/index.ts`, `src/lib/auth.ts`, `src/lib/db-target.ts`, `package.json`, `next.config.ts`. 그래서 `src/db/index.ts` 의 `throw new Error(MISSING)` 은 바꾸지 않는다(빌드 단계에서 멈추는 오류라 런타임 로그와 무관, 설계 §5.1 의 "빌더가 고른다").
- 메시지는 기본으로 버린다. 남기는 것: 이름(`^[A-Za-z][A-Za-z0-9_.]{0,60}$` 아니면 `Error`), `code`(`^[A-Z0-9_]{2,40}$`), `digest`(숫자만이면 그대로, 아니면 첫 `;` 앞), stack 의 `^\s+at ` 줄, Drizzle 오류의 `query`(1000자 상한), Neon 오류의 `code`·`constraint`·`table`·`column`·`schema`·`dataType`(각 `^[A-Za-z0-9_.$-]{1,100}$`), `LoggableError` 의 메시지. `cause`·`AggregateError.errors` 는 깊이 5 까지 재귀. 객체·배열 안의 오류는 깊이 3.
- Drizzle 오류는 이름으로 판별하지 않는다(0.45.4 는 `name` 이 `Error`). 문자열 `query` 와 배열 `params` 칸이 함께 있으면 Drizzle 오류로 본다. Neon 오류는 `name === "NeonDbError"`.
- Better Auth 줄(`[Better Auth]:` 가 든 글자 인자)은 태그 뒤에서 첫 `: ` 뒤와 큰따옴표 안을 지운다. 지운 자리는 `…(지움)`.
- 거르개가 예외를 내면 원래 인자를 찍지 않고 `[log-scrub] 거르기 실패` 한 줄만 찍는다.
- 초대 비밀값 형식: `^[A-Za-z0-9_-]{43}$`(지금 `isInviteToken` 과 같음).
- 사용자에게 보이는 문구는 한국어, 기존 상수(`INVITE_INVALID` 등 `src/app/trips/messages.ts`) 재사용. 불러오는 동안 "불러오는 중…".
- 커밋 전 `npm run lint`·`npm run typecheck`·`npm test` 통과.

## Review Focus

1. **순환·자기 참조 오류**(`e.cause = e`, 객체가 자기를 가리킴): 거르개가 무한 반복 없이 끝나야 한다 → Task 1 시험 `circular`.
2. **형식 문자열과 오류를 함께 넘김**(`console.error("%s 실패", err)`, Better Auth 의 `console.error(formattedMessage, e)`): 형식 문자열은 그대로, 오류만 바뀌어야 한다 → Task 1 시험 `format string`.
3. **메신저가 비밀값 뒤에 무언가를 붙이거나 공백을 남김**(`#<43자>%20`, `#<43자>&utm=x`, 빈 `#`): 형식이 틀리면 무효 화면, 오류·무한 로딩 없음 → Task 3 시험 `parseInviteHash`.
4. **로그인한 사람이 `#` 없는 `/invite` 를 엶**(카톡이 `#` 를 지웠을 때): "불러오는 중…" 에 멈추지 않고 `INVITE_INVALID` 를 보여야 한다 → Task 5 Playwright 단계.
5. **같은 탭에서 다른 초대 링크로 `#` 만 바꿔 이동**: 화면이 새 비밀값으로 다시 읽어야 한다(`hashchange`) → Task 4 구현 요구, Task 5 Playwright 단계.

---

### Task 1: 오류 거르개 순수 함수 (`src/lib/log-scrub.ts`)

**Files:**
- Create: `src/lib/log-scrub.ts`
- Test: `src/lib/log-scrub.test.mjs`

**Interfaces:**
- Produces:
  - `export class LoggableError extends Error` — 메시지가 로그에 남는 유일한 오류. 생성자 `(message: string)`, `name = "LoggableError"`.
  - `export function scrubError(error: unknown): string` — 오류 하나를 Global Constraints 규칙의 여러 줄 글자로.
  - `export function scrubArg(arg: unknown): unknown` — `console` 인자 하나를 바꾼다(오류 → `scrubError`, 객체·배열 → 안의 오류만 바꾼 사본, Better Auth 글자 → `scrubBetterAuthText`, 나머지 그대로).
  - `export function scrubBetterAuthText(text: string): string`
  - `export function installLogScrub(target: Pick<Console, "error" | "warn" | "log" | "info" | "debug">): void` — 다섯 메서드를 감싼다. 같은 대상에 두 번 불러도 한 번만 감싼다(대상에 심볼 표시).
- 이 파일은 앱 모듈·`drizzle-orm` 을 import 하지 않는다(`node --test` 로 직접 시험). `node:util` 의 `types.isNativeError` 만 쓴다.

- [ ] **Step 1: 실패하는 시험 작성** — `src/lib/log-scrub.test.mjs` 에 아래 시험. 값 문자열은 `SECRET` 을 포함해 "출력에 없음"을 `assert.ok(!out.includes("SECRET"))` 로 본다.
  - `drizzle error`: `Object.assign(new Error("Failed query: insert into t values ($1)\nparams: SECRET"), { query: "insert into t values ($1)", params: ["SECRET"], cause: neon })` 를 `scrubError` → `insert into t values ($1)` 포함, `SECRET` 없음, `code=22P02` 포함.
  - `neon cause`: `neon = Object.assign(new Error('invalid input syntax for type uuid: "SECRET"'), { name: "NeonDbError", code: "22P02", table: "trips", column: "title", detail: "Key (x)=(SECRET)", where: "SECRET" })` → `table=trips`, `column=title` 포함, `SECRET` 없음.
  - `url input`: `new URL("SECRET")` 에서 잡은 오류 → `TypeError`, `ERR_INVALID_URL` 포함, `SECRET` 없음.
  - `aggregate`: `new AggregateError([new Error("SECRET")], "SECRET")` → `AggregateError` 와 안쪽 `Error` 이름 포함, `SECRET` 없음.
  - `circular`: `const e = new Error("SECRET"); e.cause = e;` → 끝나고 `SECRET` 없음. `const o = { e: new Error("SECRET") }; o.self = o;` 를 `scrubArg` → 끝나고 결과를 `util.inspect` 해도 `SECRET` 없음.
  - `nested object`: `scrubArg({ error: new Error("SECRET"), tripId: "t1" })` → `tripId` 는 `"t1"` 그대로, `error` 는 글자이고 `SECRET` 없음.
  - `loggable`: `scrubError(new LoggableError("DB 연결 없음"))` 에 `DB 연결 없음` 포함.
  - `digest`: `Object.assign(new Error("x"), { digest: "2903418908" })` → `digest=2903418908`; `{ digest: "NEXT_REDIRECT;replace;/invite#SECRET;307;" }` → `digest=NEXT_REDIRECT`, `SECRET` 없음.
  - `bad name`: `Object.assign(new Error("x"), { name: "SECRET value!" })` → 이름이 `Error`.
  - `better auth`: `scrubBetterAuthText('2026-12-02T00:00:00Z ERROR [Better Auth]: Invalid callbackURL: /invite#SECRET')` 에 `Invalid callbackURL` 포함, `SECRET` 없음; `'… [Better Auth]: Provider "SECRET" skipped'` → `SECRET` 없음; `'… [Better Auth]: Failed to create user'` 는 그대로.
  - `format string`: 가짜 대상 `{ error: (...a) => calls.push(a), warn, log, info, debug }` 에 `installLogScrub` 후 `target.error("%s 실패", err)` → `calls[0][0] === "%s 실패"`, `calls[0][1]` 은 글자이고 `SECRET` 없음.
  - `install once`: 같은 대상에 두 번 설치해도 `target.error(x)` 가 원래 함수를 한 번만 부른다.
  - `scrub failure`: 오류 칸 읽기가 던지는 객체(`Object.defineProperty(new Error(), "stack", { get() { throw new Error("SECRET") } })`)를 넘기면 원래 함수가 `["[log-scrub] 거르기 실패"]` 로 한 번 불린다.

- [ ] **Step 2: 시험이 실패하는지 확인**
  Run: `npm test 2>&1 | grep -A3 log-scrub`
  Expected: FAIL (모듈 없음)

- [ ] **Step 3: `src/lib/log-scrub.ts` 구현** — 위 Interfaces 대로. 출력 모양은 설계 §5.1 예시(첫 줄 `이름 code=… digest=…`, 다음 줄들 `  query: …`, `  table=… column=…`, `    at …`, `  cause: …` 를 들여 써서 재귀). 순환은 `WeakSet` 으로 끊는다. 맨 위에 "왜 필요한지" 한 줄 주석(`CLAUDE.md` 정리 원칙).

- [ ] **Step 4: 시험 통과 확인**
  Run: `npm test 2>&1 | tail -5`
  Expected: 모든 시험 pass

- [ ] **Step 5: 커밋**
  ```bash
  git add src/lib/log-scrub.ts src/lib/log-scrub.test.mjs
  git commit -m "로그 거르개: 오류는 정한 칸만 남기고 메시지·값을 버림 (#149)"
  ```

### Task 2: 서버 시작 때 거르개 설치와 프로덕션 출력 확인

**Files:**
- Create: `src/instrumentation.ts`

**Interfaces:**
- Consumes: `installLogScrub(console)` (Task 1)
- Produces: `export function register(): void` — `process.env.NEXT_RUNTIME === "nodejs"` 일 때만 `installLogScrub(console)`. `src/lib/log-scrub.ts` 는 정적 import 해도 된다(앱 모듈 없음). edge 런타임 코드는 없다.

- [ ] **Step 1: `src/instrumentation.ts` 작성** — Next 문서 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md` 의 `register` 꼴. 맨 위 한 줄 주석(왜: 설계 문서 경로).

- [ ] **Step 2: 프로덕션 빌드에서 출력 확인(커밋하지 않는 임시 경로)** — 설계 §2.1 실험과 같은 방식. 임시로 `src/app/zz-probe/` 에 (1) `route/route.ts`: `await connection()` 뒤 `params`·`cause` 를 붙인 오류를 던짐, (2) `page/page.tsx`: `<Suspense>` 안에서 같은 오류(반환형 때문에 `if (Date.now() > 0) throw e; return null;`), (3) `db/route.ts`: `await connection()` 뒤 `db.execute(sql\`select ${"SECRET-DB"}::uuid\`)`(`@/db`, `DATABASE_URL` = `dev`), (4) `reject/route.ts`: `Promise.reject(Object.assign(new Error("SECRET-REJECT"), { input: "SECRET-REJECT" }))` 를 기다리지 않고 200 응답, (5) `url/route.ts`: `new URL("SECRET-URL")`. `cacheComponents` 라 `export const dynamic` 은 쓰지 못한다.
  Run: `npm run build && (npx next start -p 3123 > /tmp/start.log 2>&1 &)`, 다섯 경로를 `curl`, 서버 종료.
  Expected: `grep -c SECRET /tmp/start.log` 가 `0`. `grep "query: select" /tmp/start.log` 로 SQL 문, `22P02` 가 보임. Better Auth 경고 줄이 그대로 보임.

- [ ] **Step 3: 빌드 단계 확인** — 임시 경로 하나를 일부러 정적으로(`connection()` 없이 던지게) 바꿔 `npm run build` 를 돌리고 빌드 출력에 `SECRET` 이 나오는지 본다. 나오면 `register()` 가 빌드의 미리 그리기에서 돌지 않는다는 뜻이니 설계 §7 의 해당 줄을 "확인됨: 빌드 로그에는 남는다"로, 나오지 않으면 "확인됨: 빌드에서도 거른다"로 고친다(설계 문서만 수정).

- [ ] **Step 4: 임시 파일 지우고 확인**
  Run: `rm -rf src/app/zz-probe .next && git status --short`
  Expected: `src/instrumentation.ts` 와 (고쳤다면) 설계 문서만 보임

- [ ] **Step 5: lint·typecheck·test 후 커밋**
  ```bash
  npm run lint && npm run typecheck && npm test
  git add src/instrumentation.ts docs/superpowers/specs/2026-12-02-runtime-log-privacy-design.md
  git commit -m "서버 시작 때 로그 거르개 설치 (#149)"
  ```

### Task 3: 초대 비밀값 형식 검사를 클라이언트에서도 쓰게 나누기

**Files:**
- Create: `src/lib/invite-token-format.ts`
- Modify: `src/lib/invite-token.ts`(형식 검사를 새 파일에서 가져와 다시 내보냄)
- Test: `src/lib/invite-token.test.mjs`(기존 시험 유지, 아래 추가)

**Interfaces:**
- Produces:
  - `export function isInviteToken(value: string): boolean` (`invite-token-format.ts` 로 옮김, `invite-token.ts` 가 다시 내보내 기존 import 는 그대로)
  - `export function parseInviteHash(hash: string): string | null` — `location.hash` 값(`"#…"` 또는 `""`)에서 앞 `#` 를 떼고 형식이 맞으면 비밀값, 아니면 `null`. 자르거나 고치지 않는다(뒤에 붙은 것이 있으면 무효).
  - `export function inviteLinkPath(token: string): string` — `` `/invite#${token}` ``
- `invite-token-format.ts` 는 `node:crypto` 를 import 하지 않는다(클라이언트 번들).

- [ ] **Step 1: 실패하는 시험 추가** — `parseInviteHash`: `"#"+T43` → `T43`; `""` → `null`; `"#"` → `null`; `"#"+T43+"%20"` → `null`; `"#"+T43+"&utm=x"` → `null`; `T43`(앞 `#` 없음) → `null`. `inviteLinkPath(T43) === "/invite#"+T43`. 여기서 `T43 = "a".repeat(43)`.
- [ ] **Step 2: 실패 확인** — Run: `npm test 2>&1 | grep -B2 -A3 parseInviteHash` / Expected: FAIL
- [ ] **Step 3: 구현** — 위 Interfaces 대로.
- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: pass
- [ ] **Step 5: 커밋** — `git commit -m "초대 비밀값 형식 검사를 클라이언트용으로 나누기 (#149)"`

### Task 4: `/invite#<비밀값>` 화면, 미리보기 Server Action, 옛 경로 이동, 링크 만들기

**Files:**
- Create: `src/app/invite/page.tsx`(서버 껍데기), `src/app/invite/invite-from-hash.tsx`(`'use client'` 말단)
- Move: `src/app/invite/[token]/join-button.tsx` → `src/app/invite/join-button.tsx`
- Modify: `src/app/invite/actions.ts`(미리보기 Action 추가), `src/app/invite/[token]/page.tsx`(이동만), `src/app/trips/[id]/invite-link-panel.tsx:40`, `src/app/auth-buttons.tsx:10`(주석)

**Interfaces:**
- Consumes: `parseInviteHash`, `inviteLinkPath`, `isInviteToken` (Task 3); 기존 `findInvite(hash)`, `getTrip(userId, tripId)`, `getReattachPreview(userId, tripId)`, `hashInviteToken(token)`, `getCurrentUser()`, `joinTripAction(token)`.
- Produces:
  - `export type InvitePreviewResult = { kind: "invalid" } | { kind: "member"; tripId: string } | { kind: "preview"; ownerName: string; title: string; startDate: string; endDate: string; notice: string | null }`
  - `export async function getInvitePreviewAction(token: string): Promise<InvitePreviewResult>` (`src/app/invite/actions.ts`). 순서: `getCurrentUser()`(없으면 `redirect("/")`) → `typeof token === "string" && isInviteToken(token)` 아니면 `invalid` → `findInvite(hashInviteToken(token))` 없으면 `invalid` → `getTrip(user.id, invite.tripId)` 있으면 `member` → `getReattachPreview` 로 `notice`(지금 `[token]/page.tsx` 의 `reattachNotice` 를 actions 옆으로 옮겨 그대로 씀) → `preview`. DB 오류는 잡지 않는다(거르개가 로그를 거르고, 클라이언트는 `SAVE_FAILED` 를 보여 준다).

- [ ] **Step 1: 서버 껍데기 `src/app/invite/page.tsx`** — 지금 `[token]/page.tsx` 의 `metadata`(`title: "여행 초대"`, `referrer: "no-referrer"`)와 `<main>`·제목 틀을 그대로. `<Suspense fallback="불러오는 중…">` 안 서버 컴포넌트가 `getCurrentUser()` 로 `signedIn` 을 정해 `<InviteFromHash signedIn={…} />` 를 그린다. 비로그인일 때 `<InAppBrowserNotice />` 도 함께(지금과 같은 자리).
- [ ] **Step 2: 클라이언트 `invite-from-hash.tsx`** — 마운트 때와 `hashchange` 때 `parseInviteHash(location.hash)`.
  - 비밀값 없음 → `INVITE_INVALID` 와 "홈으로"/"처음으로" 링크(지금 `InvalidInvite` 와 같은 모양).
  - 비로그인 → 안내 문구 + `<GoogleSignInButton callbackURL={inviteLinkPath(token)} />`.
  - 로그인 → `getInvitePreviewAction(token)` 을 `useTransition` 으로 부르고, `member` 면 `router.replace(`/trips/${tripId}`)`, `preview` 면 지금 화면 문구 그대로(주인 이름·제목·`formatLongRange`·notice·"함께할까요?"·`<JoinButton token={token} />`), `invalid` 면 무효 화면, 던지면 `SAVE_FAILED`.
  - 대기 중 "불러오는 중…".
- [ ] **Step 3: 옛 경로 `src/app/invite/[token]/page.tsx`** — 내용을 이동만으로: `const { token } = await params; redirect(isInviteToken(token) ? inviteLinkPath(token) : "/invite");` (`<Suspense>` 가 필요하면 지금처럼 감쌈). `join-button.tsx` 는 `git mv` 로 옮기고 import 경로 고침.
- [ ] **Step 4: 링크 만들기·주석** — `invite-link-panel.tsx:40` 을 `` `${window.location.origin}${inviteLinkPath(result.token)}` `` 로. `auth-buttons.tsx:10` 주석의 `/invite/<비밀값>` 을 `/invite#<비밀값>` 으로.
- [ ] **Step 5: lint·typecheck·test**
  Run: `npm run lint && npm run typecheck && npm test`
  Expected: 모두 통과
- [ ] **Step 6: 커밋**(거르개와 따로, 초대 부분만 revert 할 수 있게)
  ```bash
  git add src/app/invite src/app/trips/[id]/invite-link-panel.tsx src/app/auth-buttons.tsx
  git commit -m "초대 링크를 /invite#<비밀값> 으로: 비밀값이 요청 경로에 남지 않게 (#149)"
  ```

### Task 5: 초대 흐름 브라우저 확인

**Files:** 없음(확인만). 결과는 PR 본문에.

- [ ] **Step 1: dev 서버** — `run` 스킬로 `npm run dev` 를 띄운다.
- [ ] **Step 2: Playwright(비로그인)** — `/invite#`+`"a".repeat(43)` 에서 Google 로그인 버튼이 보이는지, 버튼을 누를 때 `/api/auth/sign-in/social` 요청 본문의 `callbackURL` 이 `/invite#aaa…` 인지(네트워크 요청 본문으로). `/invite`(빈 `#`)와 `/invite#짧음` 은 `INVITE_INVALID`. `/invite/`+`"a".repeat(43)` 은 `/invite#aaa…` 로 바뀌는지(주소창). 같은 탭에서 `location.hash` 를 다른 43자로 바꾸면 버튼의 `callbackURL` 이 새 값을 따르는지(Review Focus 5).
- [ ] **Step 3: 로그인한 흐름** — `dev` 에 시험 계정·초대 링크를 넣을 수 있으면 미리보기·참여·이미 함께함 이동·`#` 없는 `/invite` 의 `INVITE_INVALID`(Review Focus 4)를 본다. auto 모드 검사기가 시험 계정 넣기를 막으면(`docs/status.md` '알아 둘 것' #97) 막혔다고 PR 본문에 적고, #117 에 실제 기기 확인으로 남긴다(Task 6).
- [ ] **Step 4: 서버 종료, `git status` 깨끗한지 확인**

### Task 6: 문서와 이슈 기록

**Files:**
- Modify: `docs/status.md`('알아 둘 것')

- [ ] **Step 1: `docs/status.md` '알아 둘 것' 에 두 줄** — (1) 로그 거르개: 서버 `console` 로 넘긴 오류는 메시지가 지워지고 종류·코드·위치·digest·SQL 문만 남는다. 로그에 남겨야 할 고정 문구는 `LoggableError`. 위치는 빌드된 묶음 파일 기준. Drizzle 오류는 이름이 `Error`. (2) 비밀값은 경로·쿼리에 두지 않는다(초대는 `/invite#…`, Server Action 본문).
- [ ] **Step 2: 커밋** — `git commit -m "docs: #149 status 에 로그 거르개와 비밀값 규칙"`
- [ ] **Step 3: 머지·배포 확인 뒤(이 계획 밖 작업 흐름)** — #117 에 "머지 직후 새 초대 링크를 카카오톡으로 열어 `#` 가 지켜지는지(앱 안 브라우저, 바깥 브라우저로 열기, 로그인 뒤 돌아오기)" 체크 항목. #142 에 로그에 남는 것·남지 않는 것·남는 위험 댓글. #147 에 로그 `region` 칸(`sfo1`·`cle1`, 확인 필요) 한 줄. 배포 뒤 `get_runtime_errors`·`get_runtime_logs` 로 오류 줄이 새 모양인지 PR 댓글.

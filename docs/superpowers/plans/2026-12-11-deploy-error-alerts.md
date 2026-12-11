# 배포 뒤 오류 알림 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버 `console.error` 마다 Vercel 사용자 지정 지표 `app.server_error` 에 1을 남기고, 배포 확인 문장을 "알림이 없으면 0건"으로 바꾼다.

**Architecture:** 로그 거르개 `installLogScrub` 가 선택 콜백 `onError` 를 받아 `error` 출력 뒤 부른다. `instrumentation.ts` 가 `@vercel/functions` 의 `metric` 을 그 콜백으로 넘긴다. 모니터는 운영자가 Vercel 화면에서 건다(코드 밖).

**Tech Stack:** Next.js 16 instrumentation, `@vercel/functions` 3.12.0 `metric()`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md`

## Global Constraints

- 지표 이름 `app.server_error`, 값 1, 속성(attributes) 없음.
- `src/lib/log-scrub.ts` 는 다른 모듈을 import 하지 않는다(단위 시험 대상 순수 모듈).
- `error` 메서드에서만 콜백. `warn`·`log`·`info`·`debug`·`assert` 에서는 부르지 않는다.
- 콜백이 던져도 로그 출력은 그대로, 예외는 밖으로 나가지 않는다.
- 사용자에게 보이는 문구·문서는 한국어.

## Review Focus

1. `onError` 가 던질 때(예: `metric` 의 `RangeError`) — 로그는 찍히고 호출한 코드는 계속된다. → Task 1 시험 `onError throws`.
2. 거르기 자체가 실패한 `error` 호출(`SCRUB_FAILED` 경로) — 그래도 오류이므로 1번 센다. → Task 1 시험 `scrub failure counts`.
3. 두 번 설치(`INSTALLED`) — 한 번의 `error` 에 콜백 한 번. → Task 1 시험 `install once counts once`.
4. `warn` 으로 찍는 정상 DB 재연결 경고 — 세지 않는다. → Task 1 시험 `warn not counted`.
5. 콜백 없이 설치(기존 호출) — 이전과 똑같이 동작. → 기존 시험이 그대로 통과.

---

### Task 1: 로그 거르개가 오류마다 지표를 남긴다

**Files:**
- Modify: `src/lib/log-scrub.ts` (`installLogScrub`, 210행 근처)
- Modify: `src/instrumentation.ts`
- Test: `src/lib/log-scrub.test.mjs`

**Interfaces:**
- Produces: `installLogScrub(target, options?: { onError?: () => void }): void`

- [ ] **Step 1: 실패하는 시험 쓰기** — 기존 `fakeTarget(calls)` 를 쓴다.

```js
test("onError: error 한 번에 한 번", () => {
  const calls = []; let n = 0;
  const target = fakeTarget(calls);
  installLogScrub(target, { onError: () => { n++; } });
  target.error("x");
  assert.equal(n, 1);
  assert.equal(calls.length, 1);
});
test("warn not counted: warn·log·info·debug·assert 는 세지 않는다", () => { /* 각각 부르고 n === 0 */ });
test("onError throws: 던져도 로그는 찍히고 예외는 새지 않는다", () => {
  /* onError: () => { throw new RangeError("x") } → assert.doesNotThrow(() => target.error("y")); calls.length === 1 */
});
test("scrub failure counts: 거르기 실패도 한 번 센다", () => { /* 기존 'scrub failure' 의 bad 오류로 n === 1 */ });
test("install once counts once: 두 번 설치해도 한 번", () => {
  /* installLogScrub(target, {onError}) 두 번 → target.error("x") → n === 1 */
});
```

`fakeTarget` 이 `warn`·`log`·`info`·`debug`·`assert` 를 갖지 않으면 시험 안에서 더한다.

- [ ] **Step 2: 실패 확인** — Run: `npm test 2>&1 | grep -E "^not ok|fail "` / Expected: 새 시험이 `not ok`.

- [ ] **Step 3: 구현** — `installLogScrub` 에 두 번째 인자 `options: { onError?: () => void } = {}`. `method === "error"` 일 때 `original.apply` 뒤 `try { options.onError?.() } catch {}`. 위 주석에 #263 과 "속성을 붙이지 않는다(오류 글자의 값은 회원 데이터일 수 있다)"를 적는다.

- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: 모두 `ok`, 종료 코드 0.

- [ ] **Step 5: instrumentation 연결** — `src/instrumentation.ts` 에서 `@vercel/functions` 의 `metric` 을 동적 import 하고 `installLogScrub(console, { onError: () => metric("app.server_error", 1) })`. 주석: 지표 이름·운영자 모니터는 설계 문서, Vercel 밖에서는 `metric` 이 아무것도 하지 않는다.

- [ ] **Step 6: 잡히지 않은 오류가 `console.error` 를 지나는지 로컬 확인** — `pg_ctlcluster 16 main start` 후 `npm run dev`. 임시로(커밋하지 않음) `src/instrumentation.ts` 의 `onError` 에 `process.stdout.write("[metric]\n")` 를 더하고, 임시 페이지 `src/app/tmp-throw/page.tsx`(`export const dynamic = "force-dynamic"`, 렌더에서 `throw new Error("t")`)를 연다. Expected: 서버 출력에 `[metric]` 이 찍힌다. 결과(찍힘/안 찍힘)를 PR 본문에 적는다 — 안 찍혀도 5xx 모니터가 받치므로 막지 않는다. 임시 파일과 줄은 지운다(`git status` 가 깨끗).

- [ ] **Step 7: 검사·커밋**

```bash
npm run lint > /tmp/claude-0/s/865799275747/scratchpad/lint.txt 2>&1; echo $?
npm run typecheck
git add src/lib/log-scrub.ts src/lib/log-scrub.test.mjs src/instrumentation.ts
git commit -m "feat: 서버 오류마다 app.server_error 지표 남기기 (#263)"
```

Expected: lint 종료 코드 0, typecheck 오류 없음.

### Task 2: 배포 확인 문서를 알림 기준으로 바꾼다

**Files:**
- Modify: `CLAUDE.md`(62·67·73행), `.claude/rules/migrations.md`(18행), `docs/status.md`('배포' 항목 런타임 오류 문장, '다음 할 일'), `docs/access-log-review.md`(주기·방법 근처에 월간 확인 한 줄), `docs/production-access.md`(23행 근처 한 줄)

- [ ] **Step 1: 문장 바꾸기** — 고정 문구:
  - 배포 확인: "배포 뒤 1시간 안에 Vercel 오류 알림(모니터 '서버 오류(5xx)'·'앱 오류', #263)이 운영자에게 오지 않으면 0건으로 본다. 오면 운영자가 Logs 에서 건수·종류를 알려 준다. 세션은 기다리지 않고 배포 확인 댓글에 '오류: 알림 없음(0건)'처럼 적고, 알림이 오면 운영자가 알려 준 대로 그 댓글을 고친다."
  - `CLAUDE.md` 67행·73행과 `migrations.md` 18행의 "운영자에게 배포 1시간 안에 … Logs … 받아" 를 위 기준으로. 62행 괄호는 "운영자가 나중에 알려 준 오류 건수" 그대로 둔다(알림이 왔을 때 쓰임).
  - `docs/access-log-review.md` 월간: "Vercel 팀 Settings → Alerts 에 두 모니터('서버 오류(5xx)'·'앱 오류')가 켜져 있고 Observability Plus 가 켜져 있다(#263). 꺼져 있으면 '알림 없음 = 0건'이 성립하지 않으니 켜고, 그동안의 배포는 Logs 로 본다."
  - `docs/production-access.md`: "오류 알림 지표 `app.server_error` 는 개수만 남기고 회원 데이터·속성이 없다(#263)."
  - `docs/status.md` '배포': 런타임 오류 문장을 위 기준으로, 'Observability Plus 를 끄거나 모니터를 지우면 이 기준을 다시 본다' 를 더한다. '다음 할 일': 운영자 남은 일(모니터 두 개, 알림 시험, Gmail 전달 필터)을 #263 이 닫히기 전 한 줄로.
- [ ] **Step 2: 확인** — Run: `grep -rn "1시간 안에" CLAUDE.md .claude/rules docs/status.md` / Expected: 모두 알림 기준 문장.
- [ ] **Step 3: 커밋** — `git commit -m "docs: 배포 오류 확인을 Vercel 알림 기준으로 (#263)"`

### PR 본문에 넣을 것 (구현 뒤)

- 맨 위 "사람 확인 필요": `src/lib/log-scrub.ts`·`src/instrumentation.ts`·`.claude/rules/migrations.md` (riskyFiles 출력으로 확인).
- 운영자 할 일 순서: ① 임시 모니터 "요청 1건이라도"(`vercel.request.count`, count, gt 0, 5m)로 알림 시험 → 메일의 보낸 사람으로 개인 Gmail 전달 필터(→ 운영자 Gmail) → 임시 모니터 삭제 ② '서버 오류(5xx)' 모니터 ③ 머지 배포 뒤 '앱 오류' 모니터. 화면에 지표가 없으면 아래 JSON 으로 `vercel monitors add --project trip-planner --body <파일>`.
- JSON 두 개(설계 문서 표 그대로): 5xx = `vercel.request.count`/`count`/`httpStatus >= 500`/`gt 0`/`5m`, 앱 오류 = `app.server_error`/`sum`/`gt 0`/`5m`. `type: "custom"`, `trigger.type: "threshold"`.
- Step 6 의 결과.

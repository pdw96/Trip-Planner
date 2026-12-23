# 외부 호출 횟수 제한 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 외부 서비스를 부르기 직전에 Vercel 방화벽에 회원별 횟수를 묻고, 넘었을 때만 막는다.

**Architecture:** 순수 규칙(`external-call-rule.ts`)과 서버 전용 부르는 곳(`external-call-limit.ts`)을 나눈다. 검색·넣기·후보·이동 시간의 외부 호출 바로 앞에서 `allowExternalCall` 을 한 번 부른다.

**Tech Stack:** `@vercel/firewall` ^2.0.2, Next.js 16.5.2, node:test

**Spec:** `docs/superpowers/specs/2026-12-23-external-call-limit-design.md`

## Global Constraints

- 규칙 id 는 `external-search`, `external-route`. 시간 제한 1000ms.
- 429 만 막는다. 시간 초과는 `console.warn`, `blocked`·`not-found`·그 밖의 예외는 `logServerError` 뒤 통과.
- 보내는 머리글은 `host`(시험 서버만 `_vercel_jwt` 쿠키도). 키는 회원 번호의 SHA-256. 로그에 회원 번호·바꾼 값을 쓰지 않는다.
- 새 사용자 문구 없음. lock 은 `npx -y npm@11 install` 로만 쓴다.

## Review Focus

- 방화벽이 답하지 않음 → 1초 뒤 통과(Task 1 시험).
- 규칙이 없음 → 통과하고 알림(Task 1 시험).
- 쿠키에 로그인 세션이 함께 있음 → `_vercel_jwt` 만 나감(Task 1 시험).
- 이미 있는 장소를 다시 고름 → 세지 않음(Task 2 브라우저·코드 확인).
- 이동 시간이 막힘 → 일정 화면은 그대로이고 그 줄만 실패(Task 2 브라우저 확인).

### Task 1: 규칙과 묻는 함수

**Files:** Create `src/lib/external-call-rule.ts`, `src/lib/external-call-rule.test.mjs`, `src/lib/external-call-limit.ts` · Modify `package.json`, `package-lock.json`

**Produces:**
- `EXTERNAL_CALL_IDS: { search: "external-search"; route: "external-route" }`, `type ExternalCallKind`
- `limitDecision(answer: { rateLimited: boolean; error?: string } | { thrown: unknown }): { allow: boolean; log: "none" | "warn" | "error"; note: string }`
- `limitHeaders(baseUrl: string | undefined, cookie: string | null): { host: string; cookie?: string } | null`
- `allowExternalCall(kind: ExternalCallKind, userId: string): Promise<boolean>`

- [ ] 시험을 먼저 쓴다: 통과/제한/`blocked`/`not-found`/`TimeoutError`/다른 예외의 `allow`·`log`, 머리글의 호스트·쿠키 고르기·주소 없음 `null`
- [ ] `node --test src/lib/external-call-rule.test.mjs` 가 모듈 없음으로 실패하는지 본다
- [ ] 구현하고 다시 돌려 통과를 본다. 커밋

### Task 2: 부르는 곳에 끼우기

**Files:** Modify `src/app/trips/[id]/kakao-places/route.ts`, `src/app/trips/[id]/naver-places/route.ts`, `src/app/trips/[id]/day-route/route.ts`, `src/app/trips/day-route-loader.ts`, `src/app/trips/place-actions.ts`, `src/app/trips/schedule-actions.ts`

- [ ] 두 검색 주소: 외부 호출 직전, 막히면 429 `{ ok: false }`
- [ ] `loadDayRoute` 의 결과에 `"limited"` 를 더하고 외부에 물을 구간이 있을 때만 `route` 로 센다. Route Handler 는 429
- [ ] 장소 넣기·일정의 새 장소(Google·카카오·잔뼈): 막히면 `SAVE_FAILED`. 지역 미리 보기: `null`
- [ ] lint·typecheck·test·build. 막힌 답을 흉내 낸 로컬 프로덕션 빌드로 화면을 본다. 커밋

### Task 3: 문서

**Files:** Modify `infra/README.md`, `docs/status.md`

- [ ] README '외부 호출 횟수 제한': 규칙 둘 만드는 법, 상한 바꾸기, Google 하루 상한
- [ ] status '다음 할 일'·'배포' 에 한 줄씩. 커밋

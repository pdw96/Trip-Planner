# 개인정보 처리방침 화면 구현 계획 (#142)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/privacy`(지금 판)와 `/privacy/<시행일>`(그 판)에 처리방침 첫 판을 정적 화면으로 공개하고, 첫 화면·오류 화면·내 정보에서 바로 가는 링크를 둔다.

**Architecture:** 판 목록은 JSX 없는 `src/lib/privacy-versions.ts` 하나(단위 시험 가능). 판마다 본문 컴포넌트 파일 하나(`src/app/privacy/policy-<시행일>.tsx`), 판 목록의 시행일 → 본문 컴포넌트 표는 타입으로 빠짐없음을 강제한다. 두 주소 모두 같은 틀(`PrivacyDocument`)로 그리고 `ensureStatic = 'navigation'` 으로 빌드가 정적을 강제한다.

**Tech Stack:** Next.js 16 App Router(`cacheComponents`, `partialPrefetching`), React 19 Server Components, Tailwind 4 토큰(`globals.css`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-privacy-policy-design.md` (§5 화면, §7 본문 전문, §8 개정, §11 빌더 메모)

## Global Constraints

- 본문은 설계 §7 의 글을 **그대로** 옮긴다. 글을 바꿔야 하면 멈추고 사용자에게 묻는다. `[시행일]` 만 시행일로 채운다.
- 시행일은 머지·배포하는 날, **2026-12-12 이후**(설계 §5.4). 계획에서는 `2026-12-12` 로 쓰고, 머지가 늦어지면 파일 이름·목록·본문 날짜를 그날로 함께 고친다. 자동 머지는 시행일 당일 이후에만 켠다.
- `/privacy` 와 `/privacy/<시행일>` 은 세션·쿠키·DB·`searchParams` 를 쓰지 않는다. `export const ensureStatic = "navigation"`.
- `metadata.title`: `"개인정보 처리방침 · Trip Planner"`.
- 링크 문구는 정확히 `개인정보 처리방침`. 굵게, 본문색(`text-foreground`) + 밑줄로 주변 안내(`text-sub`)와 구분한다. 앱에 따로 강조색 토큰이 없고 노선 색은 글자에 쓰지 않는다(`.claude/rules/ui.md`).
- 색은 `globals.css` 토큰만. `dark:`·`zinc-*` 금지. 기본은 Server Component.
- 사용자에게 보이는 문구는 한국어.

## Review Focus

1. 없는 날짜·형식이 틀린 주소(`/privacy/2026-12-11`, `/privacy/abc`) → "찾을 수 없는 페이지예요." 404. 500 이나 빈 화면이 아니어야 한다. → Task 2 Step 5.
2. DB 가 멈췄을 때 `/` → 링크가 보인다(불러오는 중 화면과 오류 화면 모두). → Task 3 Step 4.
3. 360px 폭 → 표가 화면 밖으로 넘치지 않는다(`document.documentElement.scrollWidth <= innerWidth`). → Task 2 Step 5.
4. 로그인한 홈(탭 막대 있음)에서 맨 아래까지 내리면 링크가 탭 막대에 가리지 않는다. → Task 3 Step 4.
5. 목차 링크가 각 항목으로 이동하고, `/privacy` 와 `/privacy/2026-12-12` 의 본문이 같다. → Task 2 Step 5.

---

### Task 1: 판 목록

**Files:**
- Create: `src/lib/privacy-versions.ts`
- Test: `src/lib/privacy-versions.test.mjs`

**Interfaces:**
- Produces:
  - `PRIVACY_VERSIONS: readonly { effective: string; until: string | null }[]` — 새 판이 앞. `as const satisfies …` 로 선언해 시행일이 리터럴 타입으로 남게 한다.
  - `type PrivacyEffective = (typeof PRIVACY_VERSIONS)[number]["effective"]`
  - `currentPrivacyVersion(): { effective: PrivacyEffective; until: null }`
  - `findPrivacyVersion(date: string): { effective: PrivacyEffective; until: string | null } | null`

- [ ] **Step 1: 실패하는 시험 쓰기** — `privacy-versions.test.mjs`:

```js
test("첫 판은 2026-12-12 이고 지금 판이다", () => {
  assert.deepEqual(currentPrivacyVersion(), { effective: "2026-12-12", until: null });
});
test("목록에 없는 날짜·형식이 틀린 값은 null", () => {
  for (const v of ["2026-12-11", "abc", "", "2026-12-12/", "../2026-12-12"]) {
    assert.equal(findPrivacyVersion(v), null);
  }
});
test("목록 규칙: 날짜 형식, 지금 판은 맨 앞 하나, 앞 판의 끝난 날 = 다음 판의 시행일", () => {
  // 모든 effective·until 이 /^\d{4}-\d{2}-\d{2}$/ (until 은 null 허용)
  // until === null 인 판은 정확히 1개이고 index 0
  // i>0 이면 PRIVACY_VERSIONS[i].until === PRIVACY_VERSIONS[i-1].effective
  // effective 는 앞으로 갈수록 엄격히 커진다
});
```

- [ ] **Step 2: 실패 확인** — `npm test` → `privacy-versions.ts` 를 찾지 못해 실패.
- [ ] **Step 3: 구현** — 목록에 `{ effective: "2026-12-12", until: null }` 하나. `findPrivacyVersion` 은 `effective` 와 정확히 같은 항목만 찾는다(정규식·파싱 없이 비교).
- [ ] **Step 4: 통과 확인** — `npm test` 전부 통과.
- [ ] **Step 5: 커밋** — `feat(privacy): 처리방침 판 목록 (#142)`

### Task 2: 처리방침 화면과 두 주소

**Files:**
- Create: `src/app/privacy/policy-2026-12-12.tsx` — 첫 판 본문(Server Component, `export function Policy20261212()`)
- Create: `src/app/privacy/bodies.tsx` — `PRIVACY_BODIES: Record<PrivacyEffective, () => ReactNode>`
- Create: `src/app/privacy/privacy-document.tsx` — 공통 틀
- Create: `src/app/privacy/page.tsx`, `src/app/privacy/[date]/page.tsx`

**Interfaces:**
- Consumes: Task 1 의 `PRIVACY_VERSIONS`, `PrivacyEffective`, `currentPrivacyVersion`, `findPrivacyVersion`.
- Produces: 주소 `/privacy`, `/privacy/<시행일>`. 목차 앵커 id 는 `privacy-1` … `privacy-16`(항목 번호).

- [ ] **Step 1: 본문 옮기기** — 설계 §7 의 `**Trip Planner 개인정보 처리방침**` 부터 16번 끝까지를 JSX 로. 제목 `<h1>`, 항목 제목 `<h2 id="privacy-N">`, 목차는 `<nav aria-label="목차">` 안 `<ol>` 의 `<a href="#privacy-N">`. 표는 `<table className="w-full table-fixed text-sm">` + `break-words`(가로 스크롤 상자 없이 줄바꿈). `[시행일]` → `2026년 12월 12일`. 다른 글자는 바꾸지 않는다.
- [ ] **Step 2: 틀 `PrivacyDocument({ version, children })`** — 위에서부터: `<Link href="/"><AppName /></Link>`, 지난 판이면 한 줄 `이 판은 {시행일}부터 {끝난 날}까지 적용됐습니다.` + `<Link href="/privacy">지금 판 보기</Link>`, `children`(본문), 마지막에 `<h2>이전 판</h2>` 와 `PRIVACY_VERSIONS` 의 각 판 링크(`/privacy/<시행일>`, 문구 `{시행일}부터 적용` 과 지금 판이면 ` (지금 판)`). 날짜 표시는 `YYYY년 M월 D일`. 폭 `mx-auto w-full max-w-2xl px-4 py-10 sm:px-6`(내 정보 화면과 같음).
- [ ] **Step 3: 두 주소** — 둘 다 `export const ensureStatic = "navigation"` 와 `metadata = { title: "개인정보 처리방침 · Trip Planner" }`.
  - `page.tsx`: `currentPrivacyVersion()` 의 본문을 `PRIVACY_BODIES` 에서 꺼내 그린다.
  - `[date]/page.tsx`: `generateStaticParams()` 는 `PRIVACY_VERSIONS.map(v => ({ date: v.effective }))`. `findPrivacyVersion(date)` 가 `null` 이면 `notFound()`. (`dynamicParams` 는 `cacheComponents` 에서 쓸 수 없다 — Next 문서.)
- [ ] **Step 4: 빌드 확인** — `npm run build`. 기대: 오류 없음, 경로 표에 `/privacy` 와 `/privacy/2026-12-12` 가 정적(○ 또는 ●)으로, `◐`(부분)·`ƒ`(동적)가 아님. 실패하면 `next build --debug-prerender` 로 원인을 본다.
- [ ] **Step 5: 브라우저 확인**(`browser-check`·`run` 스킬, 로그인 없이) — Review Focus 1·3·5:
  - `/privacy/2026-12-11`, `/privacy/abc` → 상태 404, "찾을 수 없는 페이지예요." 보임.
  - 360×740 에서 `/privacy`: `document.documentElement.scrollWidth <= window.innerWidth`.
  - 목차의 "7. 개인정보의 국외 이전" 클릭 → `location.hash === "#privacy-7"` 이고 그 제목이 화면 안.
  - `/privacy` 와 `/privacy/2026-12-12` 의 `main` 본문 텍스트(이전 판 줄 제외)가 같다.
- [ ] **Step 6: `npm run lint`·`npm run typecheck` 통과 뒤 커밋** — `feat(privacy): 처리방침 화면 /privacy (#142)`

### Task 3: 링크 세 곳

**Files:**
- Modify: `src/app/ui/styles.ts` — `export const privacyLinkClass = "text-sm font-bold text-foreground underline underline-offset-4"`
- Create: `src/app/ui/privacy-link.tsx` — `export function PrivacyLink()` → `<Link href="/privacy" className={privacyLinkClass}>개인정보 처리방침</Link>`
- Modify: `src/app/(tabs)/page.tsx` — Suspense **밖**, 뒤에 `<footer className="flex justify-center px-4 pb-6"><PrivacyLink /></footer>` (fragment 로 돌려준다 — 레이아웃이 감싸는 요소 없이 받는다)
- Modify: `src/app/error.tsx` — "다시 시도" 버튼 아래 `<PrivacyLink />`
- Modify: `src/app/account/page.tsx` — "계정" 칸, "회원 탈퇴" 위에 `<PrivacyLink />`

**Interfaces:**
- Consumes: Task 2 의 `/privacy`.

- [ ] **Step 1: 구현** — 위 다섯 파일. 홈 화면의 다른 구조(Suspense, `HomeOrSignIn`)는 바꾸지 않는다.
- [ ] **Step 2: `npm run lint`·`npm run typecheck`·`npm run build`** — 기대: 통과, `/` 의 렌더링 표시는 전과 같다.
- [ ] **Step 3: 커밋** — `feat(privacy): 첫 화면·오류 화면·내 정보에 처리방침 링크 (#142)`
- [ ] **Step 4: 브라우저 확인** — Review Focus 2·4:
  - 로그인 안 한 `/`: 링크 보임, 누르면 `/privacy`.
  - 로그인한 `/`(탭 막대 있음, 390×844): 맨 아래로 내린 뒤 링크의 `getBoundingClientRect().bottom` ≤ 탭 막대의 `top`.
  - DB 를 멈춘 상태(`pg_ctlcluster 16 main stop`)에서 `/`: 불러오는 중이든 오류 화면이든 링크가 보인다. 확인 뒤 다시 켠다.
  - `/account`(로그인): "계정" 칸에 링크.
  - 라이트·다크 모두 링크가 본문색 굵은 밑줄로 보인다(스크린샷).

### Task 4: 개정 알림 경로 규칙

설계 §8: 처리방침과 실제를 어긋나게 하는 변경을 하면 같은 PR 이나 바로 뒤에 개정한다.

**Files:**
- Create: `.claude/rules/privacy-policy.md` — `paths`: `src/db/schema.ts`, `src/lib/auth.ts`, `src/lib/google-maps-server.ts`, `src/lib/log-scrub.ts`, `src/app/privacy/**`, `infra/**`. 본문 세 줄: (1) 새 칸·새 외부 서비스·쿠키·로그 보관·수탁자·국외 이전을 바꾸면 처리방침 새 판을 같은 PR 이나 바로 뒤 PR 로 낸다, (2) 새 판은 파일 하나 더하고 `src/lib/privacy-versions.ts` 맨 앞에 넣고 앞 판 `until` 을 채운다, 옛 판 파일은 고치지 않는다, (3) 중대한 변경은 비교표로 따로 알린다(작성지침 84쪽) — 설계 §8.

- [ ] **Step 1: 파일 쓰기**, **Step 2: 커밋** — `docs(privacy): 처리방침 개정 경로 규칙 (#142)`.
- `.claude/` 는 위험 경로다. 커밋 뒤 `human-gate` 가 `human-approved` 를 뗀다. PR 에 무엇이 바뀌었는지 적고 사용자에게 다시 확인을 요청한다(Claude 는 라벨을 붙이지 않는다).

### Task 5: 마무리

- [ ] `/code-review`(위험 경로 포함). 인증·소유권 코드는 건드리지 않으므로 `/security-review` 는 하지 않는다.
- [ ] #186 질문서에 설계 §9 의 9개 질문을 댓글로 더한다.
- [ ] `docs/status.md` '다음 할 일' 에서 #142 를 내린다.
- [ ] draft 해제 → Codex 결과 → 시행일 당일 이후 자동 머지. 배포 뒤 READY 와 `/privacy` 응답(200, 제목)을 확인하고, 운영자에게 Vercel Logs 런타임 오류 건수를 받아 PR 댓글로 남긴다. 쿠키 이름·기간을 프로덕션 응답 머리글로 다시 확인한다(설계 §11).
- [ ] #117 에 사용자가 해 볼 확인: 휴대폰에서 첫 화면 → 처리방침, 내 정보 → 처리방침.

---
name: browser-check
description: '이 앱을 띄워 로그인한 화면을 Playwright 로 확인할 때(UI 변경의 브라우저 확인, 소유권·Server Action 재전송 시험, run 스킬로 앱 띄우기) 테스트 계정·쿠키·Playwright 함정.'
---

<!-- 브라우저 확인 때만 필요한 절차라 docs/status.md '알아 둘 것' 에서 옮겼다(공식 권고: 여러 단계 절차는 스킬로). -->

# 로그인한 화면 브라우저 확인

## 띄우기

- 로컬 개발 DB 를 켠다: `pg_ctlcluster 16 main start` → `npm run db:migrate`.
- `NODE_USE_ENV_PROXY=1 npm run dev`(Google 서버 키는 프록시가 넣는다. 빠뜨리면 Google 이 403/400).
- 다시 띄울 때는 이전 `next-server` 가 포트를 쥐고 있지 않은지 먼저 본다(고치기 전 빌드를 다시 시험할 뻔했다, #21).
- 고친 직후 사진이 옛 모양이면 요소 크기를 `getBoundingClientRect` 로 재 보고 다시 찍는다. `git stash` 처럼 파일을 빠르게 바꿨다 되돌리면 Turbopack 이 옛 CSS 를 계속 낼 수 있다 → `.next/dev` 를 지우고 다시 띄운다.

## 테스트 계정

세션에는 Google 로그인용 키가 없다. 로컬 개발 DB 에 임시 `user`·`session` 행을 넣고 끝나면 지운다.

- id 접두어 `e2e-test-`, 이메일 `@example.invalid`. `session.updated_at` 은 DB 기본값이 없어 `now()` 를 함께 넣는다.
- 넣는 스크립트는 붙기 전에 `resolveMigrationTarget(process.env, "dev")`(`src/lib/db-target.ts`)로 로컬 DB 가 아니면 멈추고, 연결은 `createPool(target.connection, …)`(`src/lib/db-connect.ts`)로 한다. `pg` 를 찾아야 하니 저장소 루트에서 `node --import tsx --input-type=module -e '…'` 로 돌린다(scratchpad 의 파일은 `node_modules` 를 못 찾는다).
- 쿠키 — `npm run dev`: 이름 `better-auth.session_token`, 값 `encodeURIComponent(token + "." + base64(HMAC-SHA256("better-auth-secret-12345678901234567890", token)))`. production 빌드(`next build` + `next start`, 로컬 전용 `BETTER_AUTH_SECRET`): 이름 앞에 `__Secure-`, 그 시크릿으로 서명.
- 일정 테스트 데이터: 장소가 이어진 일정은 `place_id` 와 함께 `place`(장소 글자)도 넣는다. 장소의 Google id·좌표는 프록시로 Places Text Search(`places.googleapis.com/v1/places:searchText`)에서 얻는다.
- 계정 넣기를 자동 권한 검사기가 막을 수 있다. 그때는 사용자가 승인 창에서 허용하거나, 클라이언트 컴포넌트를 커밋하지 않는 임시 라우트(예: `src/app/e2e-sheet/`)에 가짜 데이터로 그려 본다(실제 페이지처럼 `main w-full max-w-2xl` 로 감싼다. 지운 뒤 `.next/dev/types` 를 지워야 typecheck 가 옛 경로를 찾지 않는다).

## 소유권 확인(#12)

A 화면에서 나가는 Server Action 요청(머리글 `next-action`)을 `page.route` 로 잡아 abort → 같은 머리글·본문에 B 의 쿠키를 붙이거나 본문 속 id 를 B 의 것으로 바꿔 `fetch` 로 보낸다. 실패 반응(`notFound()` 는 404)과 DB 에서 B 의 행이 그대로인지 본다. 잡은 뒤에는 화면이 오류 상태가 되므로 다시 연다.

## Playwright 함정

- scratchpad 의 ESM 스크립트에서는 `import "playwright"` 대신 `createRequire(import.meta.url)("playwright")`.
- Next 16 Activity 가 지나온 화면을 `display:none` 으로 남기므로 `main:visible` 만 읽는다. 이동 직후에는 스트리밍이 덜 끝났을 수 있어 마지막 요소(예: 마지막 날 칸)를 `waitFor` 한다.
- Google 지도 타일 요청이 끊이지 않아 `networkidle` 은 끝나지 않는다 → `domcontentloaded`. 헤드리스의 "Vector Map … Falling back to Raster" 콘솔 오류는 WebGL 탓이다. 장소 검색은 `gmp-place-autocomplete` 를 누르고 글자를 친 뒤 ArrowDown·Enter. 휴대폰 너비에서는 Google 이 전체 화면 고르기로 연다.
- 끌기: 손잡이를 `scrollIntoViewIfNeeded` → `mouse.down` → 몇 px 이동(PointerSensor 4px) → 대상으로 `steps` 이동 → `mouse.up`. 터치는 CDP `Input.dispatchTouchEvent`.
- 양식: `sr-only` 라디오는 감싼 `label` 을 누른다. DOM 에서 바꾼 입력값은 React 가 되돌리므로 재전송 시험은 `page.route` 로 요청 본문을 바꾼다. 일정 줄의 장소 글자는 링크라 고치기를 열려면 제목을 누른다. 일정 추가 양식은 저장 뒤에도 열려 있으니 줄 수로 저장 완료를 기다린다.
- Next 개발 표시가 왼쪽 아래를 덮어 그 자리 tap 이 막히면 `position` 을 준다.
- 임시 스크립트를 지우는 `rm` 은 변수 없이 경로를 그대로 쓴다(안전 검사가 막음).

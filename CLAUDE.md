# Trip-Planner

@AGENTS.md

## 스택
- Next.js 16 (App Router, `src/`), React 19, Tailwind CSS 4, TypeScript
- DB: Postgres + Drizzle ORM(`drizzle-orm/node-postgres`, `pg`). 연결은 `src/lib/db-connect.ts` 가 `DB_CONNECTION`(`url` = 접속 문자열, `cloudsql` = Cloud SQL 커넥터 + Vercel OIDC)으로 고른다. 프로덕션 DB 는 GCP 서울 Cloud SQL(2026-12-04 Neon 에서 전환, Neon 은 같은 날 삭제, #146). 자원은 `infra/`(Terraform), 운영 절차는 `infra/README.md`
- 인증: Better Auth + Google 로그인 (`src/lib/auth.ts`, Drizzle 어댑터)
- 배포: Vercel (`main` → 프로덕션, PR → 프리뷰)
- 포맷/린트: Biome (`npm run lint`, `npm run format`)

## 환경
- **개발 DB 는 세션 컨테이너 안 로컬 Postgres 16 이다**(#146). 클라우드 환경 설정 스크립트가 클러스터·`trip_planner` DB·비밀번호를 준비하고 서버는 꺼 둔다. DB 가 필요하면 먼저 `pg_ctlcluster 16 main start`. 회원 데이터가 없고, 시험 데이터는 여기에만 넣는다. 세션은 프로덕션 DB 에 닿는 네트워크도 접속 정보도 없다.
- 클라우드 세션에는 `.env.local` 이 없다. `DATABASE_URL`(= 로컬 `127.0.0.1`) 등은 클라우드 환경 변수로 주입되므로 `process.env` 에서 바로 쓸 수 있다. **프로덕션 접속 정보는 Vercel Production 에만 있다.** 세션 환경에 프로덕션 접속 정보가 보이면 쓰지 말고 사용자에게 알린다. 연결 대상을 확인할 때는 비밀번호를 빼고 호스트만 출력한다:
  `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`

## 명령
- `npm run dev` / `npm run build`
- `npm run lint` · `npm run typecheck` — 커밋 전 둘 다 통과 (CI 의 `check` 가 다시 확인)
- `npm test` — `src/**/*.test.mjs` 단위 시험과 `scripts/**/*.test.mjs`(지역 표·경계 표 스크립트) 시험 (CI `check` 에서도 돈다)
- `node --test '.github/scripts/*.test.mjs'` — 사람 승인 게이트(`human-gate`) 스크립트 테스트
- `npm run db:generate` — schema.ts 변경 후 마이그레이션 생성
- `npm run db:migrate` — 로컬 개발 DB 에 마이그레이션 적용. `DATABASE_URL` 호스트가 `127.0.0.1`·`localhost`·`::1` 이 아니면 붙기 전에 멈춘다(`src/lib/db-target.ts`)
- `npm run db:reset:dev` — 로컬 개발 DB 의 `drizzle`·`public` 스키마를 비우고 처음부터 적용(같은 검사)
- `vercel-build` — Vercel 이 쓰는 빌드 명령. 프로덕션 빌드(`VERCEL_ENV=production`)에서만 마이그레이션을 적용한 뒤 `next build`. 직접 돌리지 않는다. Vercel 프로젝트 설정의 Build Command 를 덮어쓰면 이 단계가 빠지니 덮어쓰지 않는다(빌드 로그에 `migrate:` 줄이 없으면 의심)
- 통계 보기: `curl -s https://trip-planner-beta-pink.vercel.app/api/internal/stats`(프로덕션 도메인. `*-pdw96s-projects.vercel.app` 는 Vercel 로그인 보호가 걸릴 수 있다) — 열쇠 머리글(`x-stats-key`)은 클라우드 환경의 네트워크 시크릿이 넣는다. 운영자는 같은 열쇠를 `-H 'x-stats-key: …'` 로 준다

## 규칙
- 기본은 Server Component. `'use client'` 는 상호작용이 필요한 말단 컴포넌트에만.
- 데이터 변경은 Server Action, DB 접근은 `src/db/` 를 통해서만. 예외: 마이그레이션 도구(`scripts/migrate.mjs`·`scripts/db-reset-dev.mjs`)와 개발 DB 시험 데이터 스크립트는 `src/lib/db-connect.ts`(`pg`)로 직접 붙되, 붙기 전에 `resolveMigrationTarget`(`src/lib/db-target.ts`)으로 대상을 판정한다.
- 서버에서 현재 사용자는 `src/lib/session.ts` 의 `getCurrentUser()` 로만 읽는다. Server Action 과 Route Handler 는 DB 를 건드리기 전에 이를 확인하고, 사용자 소유 데이터 쿼리는 항상 `userId` 로 범위를 좁힌다.
  - 예외: 기계가 부르는 Route Handler(`src/app/api/internal/**`, 지금은 통계 주소와 만료 세션 정리 주소)는 `getCurrentUser()` 대신 열쇠 머리글(통계 `x-stats-key`, 정리는 Vercel Cron 의 `Authorization: Bearer <CRON_SECRET>`)을 상수 시간으로 비교하고, 틀리거나 열쇠가 설정되지 않았으면 404. 통계는 집계만 돌려주고, 정리는 지운 개수만 돌려준다. 쿼리(`src/db/queries/stats.ts`·`purge.ts`)는 `userId` 를 받지 않는다. 열쇠 비교는 `src/lib/stats-guard.ts`. 모두 위험 경로다.
  - 예외: 운영자 화면(`/operator`, #144)은 `getCurrentUser()` 뒤 `src/lib/operator.ts` 의 `getOperator()`(로그인한 이메일 = `OPERATOR_EMAIL`)로 확인하고, 아니면 404. 운영자 쿼리(`src/db/queries/inquiries.ts` 의 `…ForOperator`·`…AsOperator`)는 `userId` 를 받지 않고 문의·보낸 사람 이름·여행 이름만 다룬다. 위험 경로다.
- Better Auth 테이블(`user` · `session` · `account` · `verification`)은 이름과 타입을 바꾸지 않는다.
- 스키마는 `src/db/schema.ts` 만 고치고, `drizzle/` 아래 생성된 마이그레이션은 손으로 고치지 않는다 (권한 규칙이 막음).
- 시크릿은 `.env.local` 에만. `.env.example` 에 키 이름만 적는다. 셸(`cat` 등)로도 시크릿 파일을 읽지 않는다.
- 파괴적 마이그레이션(DROP, 타입 변경, NOT NULL 추가)은 PR 을 열기 전에 멈추고 보고한다.

## 구현 규칙
- 사용자 데이터를 읽는 쿼리는 `src/db/queries/<테이블>.ts` 에 두고 `import "server-only"`. 첫 인자로 `userId` 를 받는다.
- 남의 것과 없는 것은 똑같이 "찾을 수 없음"(`notFound()`). uuid 형식이 틀린 id 는 쿼리 전에 걸러 `null`.
- Server Action 순서: `getCurrentUser()` → 필드별 입력 검증(`FormData` 를 통째로 넘기지 않음) → `userId` 로 범위를 좁힌 쿼리 → 무효화.
- 로그인 화면은 홈(`/`)이다. 비로그인 사용자는 `redirect("/")`.
- 사용자에게 보이는 오류 문구는 한국어.
- 서버 코드의 오류 로그는 `console.error` 대신 `logServerError`(`src/lib/server-error.ts`)로 남긴다. 그래야 오류 알림 지표에 잡힌다(#263).

## 프로덕션 접근 (#139)
세션에는 프로덕션 원본으로 가는 상시 접근이 없고, 평소에는 통계 주소의 집계만 본다. 막는 장치와 남는 것(처리방침 #142 에 옮길 내용)은 `docs/production-access.md`.
- `.claude/settings.json` 의 deny(Neon — 계정 커넥터가 다른 프로젝트용으로 남아 있음, `GCP SQL` 쓰기·SQL 실행, Vercel 런타임 로그·관측 조회 — 요청 주소·브라우저 정보가 Anthropic(미국)으로 넘어가지 않게, #142)는 세션 안 장치라 세션이 고치면 풀린다. 세션은 이 deny 를 지우거나 우회하지 않고, 차단된 커넥터 도구를 다시 허용해 달라고 하지 않는다. 꼭 필요하면 이유와 함께 사용자에게 묻는다. 사용자에게도 넓히지 말기를 권한다.
- 비밀 값을 Vercel 에 새로 넣을 때는 반드시 Sensitive 로 넣는다.
- 문의·장애로 원본이 필요하면 운영자가 콘솔에서 보고, 내용을 뺀 모양(어느 칸이 비었는지, 개수, 날짜)이나 필요한 만큼만 세션에 알려 준다(#144 문의 기능 전까지).
- 데이터 수정은 Claude 가 SQL 과 쉬운 말 설명을 준비하고 운영자가 콘솔에서 실행한다. 바꾸기 전 값을 함께 남긴다.
- **권한 기록**: 프로덕션 회원 데이터와 그것을 다루는 프로덕션 시스템(DB·백업·로그·접속기록, Vercel Production 환경 변수·배포, 통계 주소)에 닿는 권한을 주거나 바꾸거나 거두는 일(그 접속 정보·열쇠, 역할·비밀번호, 그것을 읽거나 바꾸는 계정·커넥터 도구, 세션이 그곳에 닿는 네트워크, 통합 설정)을 하거나 안내하면 같은 PR 이나 바로 뒤의 docs PR 로 `docs/access-rights.md` 에 한 줄을 더한다(고시 제5조③, 3년 보관). 회원 데이터에 닿지 않는 변경(문서 사이트를 잠시 여는 허용 호스트, 법령 조회 같은 커넥터)은 적지 않는다. 사용자가 혼자 바꾼 것은 다음 세션이 듣고 적는다. 이 파일은 위험 경로가 아니다(기록이 막히면 안 된다). 지우는 변경은 리뷰에서 본다.

## 작업 흐름
설계: `docs/superpowers/specs/2026-11-17-ai-native-workflow-design.md`. 역할은 2026-12-03 회고에서 실제에 맞게 고쳤다.
- **사용자**: 무엇을 왜 만들지 고르고(이슈), 기능 설계와 위험 경로 PR 을 승인하고, 결과를 직접 써 보고 판단한다(#117). 세션이 닿지 못하는 곳(콘솔, Cloud Shell, 저장소·커넥터 설정)의 실행도 사용자가 한다. 최종 책임은 사용자에게 있다. 사용자는 코드를 읽지 않는다.
- **Claude**: 그 밖을 끝까지 진행한다. 사용자가 판단할 수 있게 직접 해 볼 수 있는 확인과 그 예상 결과를 함께 내고, 원문(공식 문서·법령)이 말하는 것과 Claude 의 해석을 나눠 적는다. 되돌릴 수 없거나 비용이 계속 드는 일은 그 점을 먼저 알린다.
- 리뷰(`/code-review`, Codex)는 AI 리뷰다. 사람의 코드 리뷰는 없다.

**요청 → 이슈.** 사용자가 할 일을 말하면 GitHub 이슈로 정리한다. 라벨은 `bug` 또는 `enhancement`(판단 근거를 본문에), 버그면 재현 방법과 코드에서 찾은 원인 후보를 적는다. 무엇을 진행할지는 사용자가 고른다.

**이슈·PR 글.** 결정·정리·상태를 더할 때는 댓글을 늘리지 않고 이슈·PR 본문을 고친다(사용자 요청 2026-12-11). 댓글은 그때의 기록이어야 하는 것에만 쓴다: 리뷰 스레드 답글, `@codex review`, 배포 확인 결과(운영자가 나중에 알려 준 오류 건수는 새 댓글 대신 그 댓글을 고쳐 채운다).

**이슈 → PR.** 사용자가 고른 이슈 하나는 세션 하나가 끝까지 맡는다: 설계, 구현, PR, 리뷰, 배포 확인, 그 배포에서 나온 버그 수정까지.
- 다음 이슈는 사용자가 앱에서 새 세션으로 연다. Projects 스레드는 쓰지 않는다: 스레드는 `.claude/settings.json` 을 읽지 않아 위 '프로덕션 접근' 의 deny 가 걸리지 않는다(공식 문서). 공식 출시 뒤 다시 본다(사용자 결정 2026-12-11, #230). Claude 가 `create_session` 으로 띄운 세션에는 계정 플러그인(superpowers)이 따라오지 않으므로 쓰지 않는다.
- 새 세션은 이 파일, `docs/status.md`, 고른 이슈를 읽고 시작한다.
- 이슈를 끝내는 PR 안에서 `docs/status.md` 의 '다음 할 일' 을 함께 고치고(상태 문서만 고치는 PR 은 따로 열지 않는다 — 머지 뒤에 알게 된 것은 다음 PR 에 싣고, 코드 변경 없이 닫는 이슈처럼 실을 PR 이 없을 때만 따로 연다, 2026-12-11 회고), 새로 알게 된 함정·도구 팁만 더한다(특정 파일에만 필요한 것은 `.claude/rules/` 의 경로 규칙에, 어느 파일에나 필요한 것만 '알아 둘 것' 에). 끝난 일은 적지 않는다(PR 과 git 이 기록한다). 배포 확인 결과(머지 커밋, READY, 런타임 오류)는 PR 댓글로 남긴다. 런타임 오류는 세션이 읽지 않는다(#142). 배포 뒤 1시간 안에 Vercel 오류 알림(모니터 '서버 오류(5xx)'·'앱 오류', #263)이 운영자에게 오지 않으면 0건으로 본다(모니터를 건 뒤부터 — `docs/status.md` '배포'. 그 전에는 운영자가 Logs 에서 본다). 세션은 기다리지 않고 댓글에 '오류: 알림 없음(0건)'처럼 적고, 알림이 오면 운영자가 Logs 에서 본 건수·종류를 알려 준 대로 그 댓글을 고친다. 사용자가 실제로 해 볼 확인은 열린 '실제로 써 볼 것' 이슈(지금 #117, 없으면 만든다)에, 사용자 결정이 필요한 것은 새 이슈로 남긴다. 그리고 사용자에게 새 세션을 권한다. 이유는 집중과 비용이다(긴 대화는 매번 다시 읽힌다). 이미 정한 것을 다시 묻거나 같은 실수가 되풀이될 때도 권한다.
- `enhancement`: superpowers 브레인스토밍으로 설계 문서를 만들고 사람이 승인한 뒤 진행.
- `bug`: 바로 진행. 동작이나 화면을 바꾸는 결정이 필요하면 먼저 묻는다.
- PR 전: `npm run lint`, `npm run typecheck`, UI 변경은 `run` 스킬과 Playwright·next-devtools MCP 로 브라우저 확인(리뷰 지적을 고친 커밋이 화면 동작을 바꾸면 다시 확인한다, #250), `/code-review`. 인증·소유권 코드를 건드렸으면 `/security-review` 도.
- PR 본문에 `Closes #N`. 위험 경로를 건드렸으면 맨 위에 "사람 확인 필요" 와 이유.
- `/code-review` 가 끝나면 draft 를 해제한다(Codex 리뷰가 자동으로 돈다). **Codex 결과가 나온 뒤에** 자동 머지(squash)를 켠다. 자동 머지는 필수 검사만 기다려 Codex 가 끝나기 전에 머지될 수 있다(#57·#58). `subscribe_pr_activity` 로 PR 을 지켜보며 CI 실패와 코멘트를 처리한다.
- 마이그레이션 PR 은 본문에 SQL 전문, 파괴적 여부, "옛 코드와 새 DB" 판정을 적고, 머지 뒤 프로덕션 빌드 로그의 `migrate:` 줄·READY·런타임 오류(알림 기준, 위)를 PR 댓글로 남긴다. 자세한 절차는 `.claude/rules/migrations.md`(마이그레이션·적용 도구 파일을 열면 불러와진다).
- `docs/status.md` 의 "롤백 금지선" 보다 이전 배포로 되돌리지(Instant Rollback) 않는다. 옛 배포로 되돌리면 보안·데이터 손상이 생기는 마이그레이션을 머지하면 그 줄을 더한다. 마이그레이션 PR 의 머지 커밋은 revert 하지 않는다(되돌릴 것은 새 마이그레이션으로).
- Dependabot PR 은 `dependabot-pr` 스킬(`.claude/skills/dependabot-pr/SKILL.md`)을 따른다.

**리뷰 종료 기준.** 횟수가 아니라 결과로 멈춘다.
- 막는 지적은 리뷰어의 등급표가 아니라 효과로 정한다. 그대로 머지하면 잘못된 머지·보안 우회·데이터 손상이 생기면 막는 지적이다. 막는 쪽으로 틀리는 것(불필요한 재승인 등)·불편·스타일은 막지 않는다. 판단 근거를 리뷰 스레드 답글에 적는다.
- 직전 리뷰 라운드(`/code-review`, Codex 등)에서 막는 지적이 0건이면 끝낸다. 막는 지적이 있으면 고치고 다시 리뷰받는다. 횟수 상한은 없다.
- 같은 파일·기능에서 막는 지적이 3 라운드 연속 나오면 혼자 계속하지 않고 사용자에게 넘긴다. 리뷰를 더 돌릴 문제가 아니라 설계를 다시 볼 신호다.
- 막지 않는 지적은 맞으면 고친다. 고치지 않은 것은 PR 본문 "남은 지적"에 적고, 열린 '남은 지적 모음' 이슈(지금 #120, 없으면 만든다)에 PR 링크와 한 줄로 더한다.
- Codex 지적을 고쳐 커밋을 올렸으면 막든 막지 않든 PR 에 `@codex review` 로 마지막 커밋 기준 재리뷰를 요청하고, 그 결과를 본 뒤 자동 머지를 켠다(사용자 요청, 2026-11-21). 끝낼지는 위 기준(막는 지적 0건)으로 정한다.

**위험 경로.** 위험 경로를 바꾼 PR 은 `human-approved` 라벨이 있어야 `human-gate` 검사가 통과한다. 기준은 `.github/scripts/human-gate.mjs` 의 `isRisky`(`RISKY_FILES`·`RISKY_PREFIXES`·루트 `vercel.*`) 하나뿐이고, 이 파일에는 목록을 옮기지 않는다. 커밋한 뒤 `git fetch origin main` 하고, 브랜치가 건드린 위험 경로를 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'` 로 본다(커밋하지 않은 변경은 세지 않는다). 승인 뒤 위험 경로를 다시 바꾸면 게이트가 라벨을 떼므로, PR 에 무엇이 바뀌었는지 적고 사람에게 다시 확인을 요청한다.

**Claude 가 하지 않는 것.** `human-approved` 라벨을 붙이거나 떼지 않는다. `main` 에 직접 push 하지 않는다. `human-gate` 가 실패하면 게이트 스크립트·워크플로를 고쳐 통과시키지 않고 사용자에게 알린다.

## 정리 원칙
- 이 파일에는 모든 세션에 필요하고, 코드에서 알아낼 수 없고, 어기면 사고가 나는 것만 둔다. 여러 단계 절차는 스킬(`.claude/skills/`), 특정 파일에만 필요한 규칙은 경로 규칙(`.claude/rules/`), 설명과 이유는 `docs/` 에 둔다(공식 권고: https://code.claude.com/docs/en/memory). 스킬·경로 규칙·훅도 Claude Code 의 공식 기능이다. 직접 자동화(외부 스크립트·Action)를 더하기 전에 공식 기능(Claude Code, 공식 플러그인, GitHub·Vercel)으로 되는지 먼저 본다.
- 무언가를 더할 때는 왜 필요한지(이슈·PR) 남긴다.
- 회고 세션에서 이 파일, `.claude/rules/`, `.claude/skills/` 를 다시 보고 낡거나 서로 부딪히는 지시를 고치거나 덜어낸다. 더하기만 하지 않는다.

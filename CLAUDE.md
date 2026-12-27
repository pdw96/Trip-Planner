# Trip-Planner

@AGENTS.md

## 스택
- Next.js 16 (App Router, `src/`), React 19, Tailwind CSS 4, TypeScript
- DB: Postgres + Drizzle ORM(`drizzle-orm/node-postgres`, `pg`). 연결은 `src/lib/db-connect.ts` 가 `DB_CONNECTION`(`url` = 접속 문자열, `cloudsql` = Cloud SQL 커넥터 + Vercel OIDC)으로 고른다. 프로덕션 DB 는 GCP 서울 Cloud SQL(2026-12-04 Neon 에서 전환, Neon 은 같은 날 삭제, #146). 자원은 `infra/`(Terraform), 운영 절차는 `infra/README.md`
- 인증: Better Auth + Google 로그인 (`src/lib/auth.ts`, Drizzle 어댑터)
- 배포: Vercel (`main` → 프로덕션, `dev` → 시험 서버 = 사용자 지정 환경 `staging`, #292). 기본 브랜치는 `dev`
- 포맷/린트: Biome (`npm run lint`, `npm run format`)

## 환경
- **개발 DB 는 세션 컨테이너 안 로컬 Postgres 16 이다**(#146). 클라우드 환경 설정 스크립트가 클러스터·`trip_planner` DB·비밀번호를 준비하고 서버는 꺼 둔다. DB 가 필요하면 먼저 `pg_ctlcluster 16 main start`. 회원 데이터가 없고, 시험 데이터는 여기에만 넣는다. 세션은 프로덕션 DB 에 닿는 네트워크도 접속 정보도 없다.
- 클라우드 세션에는 `.env.local` 이 없다. `DATABASE_URL`(= 로컬 `127.0.0.1`) 등은 클라우드 환경 변수로 주입되므로 `process.env` 에서 바로 쓸 수 있다. **프로덕션 접속 정보는 Vercel Production 에만 있다.** 세션 환경에 프로덕션 접속 정보가 보이면 쓰지 말고 사용자에게 알린다. 연결 대상을 확인할 때는 비밀번호를 빼고 호스트만 출력한다:
  `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`

## 명령
- `npm run dev` / `npm run build` — Next CLI 가 보안 올림을 알리며 멈추면 직접 올리지 말고 사용자에게 알린 뒤 같은 명령을 다시 돌린다(`AGENTS.md` 의 upgrade reminders 블록은 `next dev` 가 넣는다). 올릴 때는 `dependabot-pr` 스킬을 따른다
- `npm run lint` · `npm run typecheck` — 커밋 전 둘 다 통과 (CI 의 `check` 가 다시 확인)
- `npm test` — `src/**/*.test.mjs` 단위 시험과 `scripts/**/*.test.mjs`(지역 표·경계 표 스크립트) 시험 (CI `check` 에서도 돈다)
- `node --test '.github/scripts/*.test.mjs'` — 사람 승인 게이트(`human-gate`) 스크립트 테스트
- `npm run db:generate` — schema.ts 변경 후 마이그레이션 생성
- `npm run db:migrate` — 로컬 개발 DB 에 마이그레이션 적용. `DATABASE_URL` 호스트가 `127.0.0.1`·`localhost`·`::1` 이 아니면 붙기 전에 멈춘다(`src/lib/db-target.ts`)
- `npm run db:reset:dev` — 로컬 개발 DB 의 `drizzle`·`public` 스키마를 비우고 처음부터 적용(같은 검사)
- `vercel-build` — Vercel 이 쓰는 빌드 명령. 프로덕션 빌드(`VERCEL_ENV=production`)는 프로덕션 DB 에, 시험 서버 빌드는 시험 DB(`trip_planner_staging`, 적용 기록이 저장소와 어긋날 때만 비우고 다시 만든다. 시험 계정 A·B 는 빌드마다 없으면 넣는다)에 마이그레이션을 적용한 뒤 `next build`. 그 밖의 프리뷰는 건너뛴다. 직접 돌리지 않는다. Vercel 프로젝트 설정의 Build Command 를 덮어쓰면 이 단계가 빠지니 덮어쓰지 않는다(빌드 로그에 `migrate:` 줄이 없으면 의심)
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
세션에는 프로덕션 원본으로 가는 상시 접근이 없고, 평소에는 통계 주소의 집계만 본다. 막는 장치와 남는 것은 `docs/production-access.md`.
- `.claude/settings.json` 의 deny(Neon — 계정 커넥터가 다른 프로젝트용으로 남아 있음, `GCP SQL` 쓰기·SQL 실행, Vercel 런타임 로그·관측 조회 — 요청 주소·브라우저 정보가 Anthropic(미국)으로 넘어가지 않게, #142)는 세션 안 장치라 세션이 고치면 풀린다. 세션은 이 deny 를 지우거나 우회하지 않고, 차단된 커넥터 도구를 다시 허용해 달라고 하지 않는다. 꼭 필요하면 이유와 함께 사용자에게 묻는다. 사용자에게도 넓히지 말기를 권한다.
- 비밀 값을 Vercel 에 새로 넣을 때는 반드시 Sensitive 로 넣는다.
- 문의·장애로 원본이 필요하면 운영자가 콘솔에서 보고, 내용을 뺀 모양(어느 칸이 비었는지, 개수, 날짜)이나 필요한 만큼만 세션에 알려 준다.
- 데이터 수정은 Claude 가 SQL 과 쉬운 말 설명을 준비하고 운영자가 콘솔에서 실행한다. 바꾸기 전 값을 함께 남긴다.
- **권한 기록**: 프로덕션 회원 데이터와 그것을 다루는 프로덕션 시스템(DB·백업·로그·접속기록, Vercel Production 환경 변수·배포, 통계 주소)에 닿는 권한을 주거나 바꾸거나 거두는 일(그 접속 정보·열쇠, 역할·비밀번호, 그것을 읽거나 바꾸는 계정·커넥터 도구, 세션이 그곳에 닿는 네트워크, 통합 설정)을 하거나 안내하면 같은 PR 이나 바로 뒤의 docs PR 로 `docs/access-rights.md` 에 한 줄을 더한다(고시 제5조③, 3년 보관). 회원 데이터에 닿지 않는 변경(문서 사이트를 잠시 여는 허용 호스트, 법령 조회 같은 커넥터)은 적지 않는다. 사용자가 혼자 바꾼 것은 다음 세션이 듣고 적는다. 이 파일은 위험 경로가 아니다(기록이 막히면 안 된다). 지우는 변경은 리뷰에서 본다.

## 작업 흐름
설계: `docs/superpowers/specs/2026-11-17-ai-native-workflow-design.md`.
- **사용자**: 무엇을 왜 만들지 고르고(이슈), 기능 설계와 사람 확인이 필요한 PR(아래 '사람 확인': 출시 PR, `dev` 로 가는 통제면 PR)을 승인하고, 결과를 시험 서버에서 직접 써 보고 판단한다(#117, #292). 세션이 닿지 못하는 곳(콘솔, Cloud Shell, 저장소·커넥터 설정)의 실행도 사용자가 한다. 최종 책임은 사용자에게 있다. 사용자는 코드를 읽지 않는다.
- **Claude**: 그 밖을 끝까지 진행한다. 사용자가 판단할 수 있게 직접 해 볼 수 있는 확인과 그 예상 결과를 함께 내고, 원문(공식 문서·법령)이 말하는 것과 Claude 의 해석을 나눠 적는다. 되돌릴 수 없거나 비용이 계속 드는 일은 그 점을 먼저 알린다.
- 리뷰(`/code-review`, Codex)는 AI 리뷰다. 사람의 코드 리뷰는 없다.

**요청 → 이슈.** 사용자가 할 일을 말하면 GitHub 이슈로 정리한다. 라벨은 `bug` 또는 `enhancement`(판단 근거를 본문에), 버그면 재현 방법과 코드에서 찾은 원인 후보를 적는다. 무엇을 진행할지는 사용자가 고른다.

**이슈·PR 글.** 결정·정리·상태를 더할 때는 댓글을 늘리지 않고 이슈·PR 본문을 고친다(사용자 요청 2026-12-11). 댓글은 그때의 기록이어야 하는 것에만 쓴다: 리뷰 스레드 답글, `@codex review`, 배포 확인 결과(운영자가 나중에 알려 준 오류 건수는 새 댓글 대신 그 댓글을 고쳐 채운다).

**이슈 → PR.** 사용자가 고른 이슈 하나는 세션 하나가 끝까지 맡는다: 설계, 구현, PR, 리뷰, 시험 서버 배포 확인과 출시 PR 갱신, 그 배포에서 나온 버그 수정까지(아래 '브랜치와 출시').
- 다음 이슈는 사용자가 앱에서 새 세션으로 연다. Projects 스레드는 쓰지 않는다: 스레드는 `.claude/settings.json` 을 읽지 않아 위 '프로덕션 접근' 의 deny 가 걸리지 않는다(공식 문서). 공식 출시 뒤 다시 본다(사용자 결정 2026-12-11, #230). Claude 가 `create_session` 으로 띄운 세션에는 계정 플러그인(superpowers)이 따라오지 않으므로 쓰지 않는다.
- 새 세션은 이 파일, `docs/status.md`, 고른 이슈를 읽고 시작한다. 시작할 때 열린 출시 PR 과 배포 확인 댓글이 빠진 출시를 먼저 본다.
- 이슈를 끝내는 PR 안에서 `docs/status.md` 의 '다음 할 일' 을 함께 고친다. 상태 문서만 고치는 PR 은 따로 열지 않는다 — 머지 뒤에 알게 된 것은 다음 PR 에 싣고, 코드 변경 없이 닫는 이슈처럼 실을 PR 이 없을 때만 따로 연다(2026-12-11 회고). 끝난 일은 적지 않는다(PR 과 git 이 기록한다).
- 새로 알게 된 함정·도구 팁은 특정 파일에만 필요하면 `.claude/rules/` 의 경로 규칙에, 어느 파일에나 필요하면 `docs/status.md` '알아 둘 것' 에 더한다. 경로 규칙은 통제면이라 사용자 승인이 필요하다. 급하지 않으면 '남은 지적 모음' 이슈(지금 #120)에 "회고 때" 로 적어 모은다.
- 프로덕션 배포 확인 결과(머지 커밋, READY, 런타임 오류)는 출시 PR 댓글로 남긴다. 런타임 오류는 세션이 읽지 않는다(#142). 배포 뒤 1시간 안에 Vercel 오류 알림(모니터 '서버 오류(5xx)'·'앱 오류', #263)이 운영자에게 오지 않으면 0건으로 본다. 세션은 기다리지 않고 댓글에 '오류: 알림 없음(0건)'처럼 적고, 알림이 오면 운영자가 Logs 에서 본 건수·종류를 알려 준 대로 그 댓글을 고친다.
- 사용자가 시험 서버에서 해 볼 확인은 출시 PR 본문 '써 볼 것' 에, 프로덕션에서만 볼 수 있는 확인은 열린 '실제로 써 볼 것' 이슈(지금 #117, 없으면 만든다)에, 사용자 결정이 필요한 것은 새 이슈로 남긴다.
- 이슈가 끝나면 사용자에게 새 세션을 권한다. 이유는 집중과 비용이다(긴 대화는 매번 다시 읽힌다). 이미 정한 것을 다시 묻거나 같은 실수가 되풀이될 때도 권한다.
- `enhancement`: superpowers 브레인스토밍으로 설계 문서를 만들고 사람이 승인하면 바로 구현한다. 구현 계획 문서(`writing-plans`)는 만들지 않는다(#357, 스킬이 다음 단계로 부르라고 해도). PR 을 나누거나 마이그레이션·운영자 단계가 섞여 순서가 중요하면 그 순서를 설계 문서에 적는다.
- `bug`: 바로 진행. 동작이나 화면을 바꾸는 결정이 필요하면 먼저 묻는다.
- PR 전: `npm run lint`, `npm run typecheck`, UI 변경은 `run` 스킬과 Playwright·next-devtools MCP 로 브라우저 확인(리뷰 지적을 고친 커밋이 화면 동작을 바꾸면 다시 확인한다, #250), `/code-review`. 인증·소유권 코드를 건드렸으면 `/security-review` 도.
- PR 본문에 `Closes #N`. 사람 승인이 필요하면(통제면) 맨 위에 "사람 확인 필요" 와 이유, 위험 경로를 건드렸으면 그 목록과 이유(출시 PR 본문에 옮긴다).
- `/code-review` 가 끝나면 draft 를 해제한다(Codex 리뷰가 자동으로 돈다). 기능 PR 은 **Codex 결과가 나온 뒤에** 자동 머지(squash)를 켠다(출시 PR 은 merge, 아래 '브랜치와 출시'). 자동 머지는 필수 검사만 기다려 Codex 가 끝나기 전에 머지될 수 있다(#57·#58). `dev` 로 가는 PR 은 `dev` 의 최신을 담아야 머지된다(#203, 뒤처지면 판정한 변경과 머지 결과가 다를 수 있다). 그사이 다른 PR 이 머지됐으면 `git merge origin/dev` 해서 다시 올린다. `subscribe_pr_activity` 로 PR 을 지켜보며 CI 실패와 코멘트를 처리한다.
- 마이그레이션 PR 과 그것을 담은 출시는 `.claude/rules/migrations.md` 를 먼저 읽고 따른다(본문에 적을 판정, 시험 서버·프로덕션 적용 확인 댓글).
- `docs/status.md` 의 "롤백 금지선" 보다 이전 배포로 되돌리지(Instant Rollback) 않는다. 옛 배포로 되돌리면 보안·데이터 손상이 생기는 마이그레이션을 출시하면 그 줄을 더한다(기준은 그 출시의 머지 커밋·배포). 마이그레이션 PR 과 그것을 담은 출시의 머지 커밋은 revert 하지 않는다(되돌릴 것은 새 마이그레이션으로).
- Dependabot PR 은 `dependabot-pr` 스킬(`.claude/skills/dependabot-pr/SKILL.md`)을 따른다.

**브랜치와 출시(#292).** 설계 `docs/superpowers/specs/2026-12-18-staging-server-design.md` §4·§5, 적용·확인 절차 `infra/README.md` '시험 서버·GitHub 흐름'.
- 세션은 `dev`(기본 브랜치)에서 가지를 내고 PR 을 `dev` 로 연다(squash). `dev` 머지는 시험 서버(Vercel 사용자 지정 환경 `staging`, `dev` 를 따라감)에 배포되고, 프로덕션(`main`)에는 출시 PR 로만 나간다.
- `dev` 머지 뒤: Vercel MCP 로 시험 서버 배포의 READY 와 빌드 로그 `migrate:` 줄을 본다. 세션은 시험 서버 화면을 열지 않는다(사용자 결정 2026-12-21, Vercel 로그인이 막는다). 화면은 PR 전에 로컬에서 본다. 그다음 열린 출시 PR(`dev`→`main`, 늘 하나, 없으면 만든다)의 본문을 고치고, 사용자에게 시험 서버 주소와 눌러 볼 것을 알린다.
- 출시 PR 본문: 담긴 것(PR 목록), 써 볼 것, 위험 경로, 마이그레이션(이름·파괴적 여부·옛 코드와 새 DB 판정), 시험 서버에 올라간 커밋과 그 뒤 바뀐 빌드 밖 파일 목록(문서·`.github`·`.claude`·`infra`·`*.test.mjs` 만 바뀐 머지는 시험 서버를 다시 빌드하지 않는다. 그 뒤 빌드에 들어가는 파일이 바뀌었으면 다시 배포될 때까지 확인을 기다리라고 적는다).
- 출시 PR 은 사용자가 시험 서버를 써 본 뒤 승인 버튼을 눌러야 통과하므로(아래 '사람 확인') 세션이 자동 머지를 켜도 된다. 병합 방식은 일반 merge 다(squash 아님). 프로덕션 배포 확인 댓글은 출시 PR 에, 그때 열린 세션이(없으면 다음 세션이 시작할 때) 남긴다.
- `infra/staging/`·`infra/vercel/` 의 설정을 고친 PR 은 본문에 plan 예상(자원 주소와 바뀌는 칸)을 적는다. 머지 뒤 Actions `terraform` 이 사용자 승인 두 번을 받아 적용한다(#300, `infra/README.md` 'Actions 로 적용하기'). 세션은 승인할 때와 볼 것을 알리고, 요약이 예상과 같은지 읽어 알려 준다.
- 급한 수정: `dev` 에 확인 안 된 것이 쌓여 출시할 수 없을 때만 `main` 에서 가지를 내 `main` 으로 PR 을 연다(사람 승인 필요). 머지 뒤 되합치는 PR(일반 merge)을 연다: `dev` 에서 낸 가지에 `main` 을 합쳐 `dev` 로(`main` 을 바로 `dev` 로 여는 PR 은 `dev` 의 최신을 담지 않아 머지되지 않는다).

**리뷰 종료 기준.** 횟수가 아니라 결과로 멈춘다.
- 막는 지적은 리뷰어의 등급표가 아니라 효과로 정한다. 그대로 머지하면 잘못된 머지·보안 우회·데이터 손상이 생기면 막는 지적이다. 막는 쪽으로 틀리는 것(불필요한 재승인 등)·불편·스타일은 막지 않는다. 판단 근거를 리뷰 스레드 답글에 적는다.
- 직전 리뷰 라운드(`/code-review`, Codex 등)에서 막는 지적이 0건이면 끝낸다. 막는 지적이 있으면 고치고 다시 리뷰받는다. 횟수 상한은 없다.
- 같은 파일·기능에서 막는 지적이 3 라운드 연속 나오면 혼자 계속하지 않고 사용자에게 넘긴다. 리뷰를 더 돌릴 문제가 아니라 설계를 다시 볼 신호다.
- 막지 않는 지적은 맞으면 고친다. 고치지 않은 것은 PR 본문 "남은 지적"에 적고, 열린 '남은 지적 모음' 이슈(지금 #120, 없으면 만든다)에 PR 링크와 한 줄로 더한다.
- Codex 의 막는 지적을 고쳐 커밋을 올렸으면 PR 에 `@codex review` 로 마지막 커밋 기준 재리뷰를 요청하고, 그 결과를 본 뒤 자동 머지를 켠다. 막지 않는 지적만 고쳤으면 재리뷰 없이 검사(lint·typecheck·시험)만 다시 돌리고 켠다(사용자 결정 2026-12-27, #357).

**사람 확인.** PR 의 기준 브랜치에 따라 사용자가 승인 버튼을 눌러야 필수 검사 `human-gate/main`·`human-gate/dev` 가 통과한다(#203): `main`(출시·급한 수정)은 늘(승인은 PR 머리 커밋에 묶여, `dev` 에 새 머지가 들어오면 다시 묻는다), `dev` 는 통제면을 건드렸을 때만(승인받은 통제면 내용이 그대로면 다시 묻지 않는다). 버튼은 그 검사의 Details → `human-gate` 실행 화면 → Review deployments → `human-approval` → Approve and deploy 이고, 세션은 그 실행 주소를 사용자에게 준다. 통과는 전용 GitHub 앱이 보낸 신호만 인정된다. 위험 경로·통제면의 기준은 `.github/scripts/human-gate.mjs`(`isRisky`·`isControlPlane`) 하나뿐이고, 이 파일에는 목록을 옮기지 않는다. 커밋한 뒤 `git fetch origin <기준 브랜치>` 하고 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>{const b=process.argv[1],f=m.changedFiles("origin/"+b,"HEAD",".");console.log(m.gatePolicy(b),"판정 대상:",m.gatedFiles(m.gatePolicy(b),f),"위험 경로:",f.filter(m.isRisky))})' <기준 브랜치>` 로 본다(`release` 는 늘 승인, `control` 은 판정 대상이 있을 때. 커밋하지 않은 변경은 세지 않는다). 승인 뒤 판정 대상이 바뀌면 게이트가 다시 물으므로, PR 에 무엇이 바뀌었는지 적고 사람에게 다시 확인을 요청한다.

**Claude 가 하지 않는 것.** GitHub Environment 의 승인(`human-approval`, Terraform 실행)을 누르지 않는다 — API 로도, 브라우저 조작으로도. 전용 앱의 열쇠·`human-gate-app` Environment·브랜치 규칙과 스위치 `TERRAFORM_ACTIONS` 를 건드리지 않고, `human-gate/…` 이름의 상태나 검사를 만들지 않는다. `main`·`dev` 에 직접 push 하지 않고, `staging` 브랜치에 push 하지 않는다(시험 서버는 `dev` 를 따라간다). `human-gate` 가 실패하면 게이트 스크립트·워크플로를 고쳐 통과시키지 않고 사용자에게 알린다.

## 정리 원칙
- 이 파일에는 모든 세션에 필요하고, 코드에서 알아낼 수 없고, 어기면 사고가 나는 것만 둔다. 여러 단계 절차는 스킬(`.claude/skills/`), 특정 파일에만 필요한 규칙은 경로 규칙(`.claude/rules/`), 설명과 이유는 `docs/` 에 둔다(공식 권고: https://code.claude.com/docs/en/memory). 스킬·경로 규칙·훅도 Claude Code 의 공식 기능이다. 직접 자동화(외부 스크립트·Action)를 더하기 전에 공식 기능(Claude Code, 공식 플러그인, GitHub·Vercel)으로 되는지 먼저 본다.
- 무언가를 더할 때는 왜 필요한지(이슈·PR) 남긴다.
- 회고 세션에서 이 파일, `.claude/rules/`, `.claude/skills/` 를 다시 보고 낡거나 서로 부딪히는 지시를 고치거나 덜어낸다. 더하기만 하지 않는다.

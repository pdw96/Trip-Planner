# 지금 상태

2026-12-03 기준. 새 세션은 이 파일부터 읽는다. 무엇을 적고 무엇을 적지 않는지는 `CLAUDE.md` '작업 흐름'(끝난 기록은 PR·git 이 맡는다, #108).

## 다음 할 일

사용자가 열린 이슈에서 고른다.

- **공개 일정(2026-12-03 회고, #186)**: 2027년 상반기 외부 공개가 목표다. 순서(제안, 사용자가 정한다): 2026-12 #146 전환 끝 → 2027-01 #142 처리방침 첫 판(법률 답을 기다리지 않음 — 없는 것 자체가 과태료 대상)·법률 질문서 보내기·보안 점검자 견적 → 02 법률 답 반영·점검 준비(전체 `/security-review`) → 03 사람 보안 점검(그동안 위험 경로·인가 코드를 크게 바꾸지 않는다) → 04 지적 고치고 재점검 → 05~06 공개. 공개 때 넣을 인가 기능(#104·#144·#121)과 자기 도메인(#165)은 점검 **전에** 머지해야 점검 범위에 든다 — 무엇을 넣을지 사용자가 3월 전에 정한다. 점검 범위와 법률 질문(Q1 접속기록 적용 여부, Q2 처리방침 분류, Q3 국외 이전, Q4 백업·접속기록 속 회원 정보와 파기, Q5 통신비밀보호법·부가통신 신고)은 #186.
- **진행 중 #146**(운영자 DB 접속기록 + DB 서울 이전, #147 의 DB 부분): Task 1~6 끝(#163·#166·#167·#168), 운영자의 GCP 준비·`infra/` 적용·DB 초기 설정·접속기록 버킷 잠금 끝(2026-12-03, 고침 #171·#172). Task 7(읽기 전용 커넥터 `GCP SQL`·`GCP Logging`, #174) 끝. 다음은 새 세션이 계획 `docs/superpowers/plans/2026-12-02-access-log-seoul-db.md` 의 Task 8(전환 런북 — Task 8 의 '첫 적용에서 알게 된 것': 앱 가장에 임시 Token Creator 필요, 접속지 칸 정하기)·9(Neon 정리)를 맡는다. 진행 기록은 #146 댓글. 그 전까지 프로덕션은 Neon(`DB_CONNECTION` 없음, `pg` 드라이버), 함수는 `icn1`. Cloud SQL 은 돌고 있어 비용이 난다(크레딧에서 차감).
- **개인정보 먼저(2026-12-01 사용자와 정함)**: 운영자·Claude 가 회원 내용을 그대로 볼 수 있고 처리방침이 없다(없으면 과태료 대상). 순서: #139 운영자 접근 줄이기(끝) → #141 회원 탈퇴(끝) → **#142 처리방침 화면**(실제로 하는 조치만 적을 수 있어 #139·#141 뒤. #137 Web Analytics 를 넣는다면 그 전에). 작성지침 대조와 "봐도 되는 정보" 구분은 #139 댓글. 사용자 결정이 필요한 것: 보호책임자 이름·연락처, 14세 미만 가입, 가명 분석(#139). #142 에 적을 탈퇴 내용(방법·바로 파기·남는 함께 쓰는 데이터·백업 보존 기간은 운영자가 Neon 콘솔에서 확인)은 #142 댓글
  - #139 에서 나눈 것: **#146** 운영자의 DB 접속기록 1년 보관(고시 제8조①, #142 전에 정함), **#147** GCP 서울 리전 이전(국외 이전·위탁 정리), #149 런타임 로그(끝, #142 에 적을 '로그에 남는 것'은 #142 댓글). 통계가 배포마다 다시 계산돼 그날 바뀔 수 있는 점은 사용자 결정 대기(#120)
- #23·#24 는 노선도 틀(#53)에 맞춰 넣는다.
- #104 함께하는 사람 권한 나누기(보기만 / 고치기). 권한 칸을 더하면 옛 배포로 되돌릴 때 "보기만" 이 풀리므로 롤백 금지선 후보(#107 규칙으로 판정). #103 이 만든 `editableTrips`(모두의 것 쓰기)·기록의 "내 것만" 조건과 같은 자리에 권한 조건을 건다. 보기만인 사람도 "내 것"(나만 일정, 내 돈)은 쓸 수 있어야 하는지 정한다. 탈퇴할 때 넘겨받는 사람(`user-deletion.ts` 의 `heirSql`)에 "고칠 수 있는 사람" 조건을 더하고, 고칠 수 있는 사람이 없을 때를 정한다(#104 댓글)
- #126 을 나눈 순서(2026-11-30): #133 장소 지역 저장(끝) → **#134 새 여행 양식·나라·지역 한 줄** → #126 다녀온 곳 지도 → #135 나라·지역으로 고르기. 지역은 장소의 Google 지역 Place ID 와 우리 표로 읽는다('알아 둘 것' 지역). #134 를 시작하기 전에 운영 장소의 지역이 채워졌는지 DB 로 본다(여행을 열어야 채워진다, #117). 그다음 #127 추억의 내가 쓴 돈. #128 홈만의 기능(피드·자랑하기 등)은 무엇을 누구에게 보일지부터 정한다. 홈은 칸을 쌓는 구조(`src/app/(tabs)/page.tsx` 의 `HomeScreen`)라 칸 하나로 더한다
- #121 따로 만든 여행을 함께 가는 여행에 합치기
- 기능: #109 네이버 길찾기 바로 열기 — #36 을 부산 여행에서 써 본 뒤 한 번 더 누르는 게 불편하면 한다
- 개선: #23 달력 키보드 이동, #24 자잘한 개선 모음, #120 남은 지적 모음(PR 리뷰에서 고치지 않은 것)
- 사용자 결정 대기: #118 밤 숙소 장소를 지우면 앞 숙소가 이어지는 것을 그대로 둘지, #119 여행 기간 상한
- 사용자 확인: #117 실제로 써 볼 것(실제 기기·실제 지인으로 할 확인 체크리스트)
- Dependabot PR 이 오면 `dependabot-pr` 스킬(`.claude/skills/dependabot-pr/SKILL.md`)대로 처리한다(세션이 확인할 PR 은 사용자가 새 세션에 맡긴다). 첫 실행 PR 6개는 모두 끝났다.

## 찾는 곳

- 끝난 이슈의 내용·이유: 그 이슈를 닫은 PR 본문(`git log` 의 `(#PR)`). 고치지 않은 지적은 PR 본문 "남은 지적"과 #120.
- 설계: `docs/superpowers/specs/`(날짜-주제 이름), 구현 계획: `docs/superpowers/plans/`.
- 사용자가 실제로 해 볼 확인: #117. 사용자 결정 대기: 열린 이슈.

## 알아 둘 것

- **쿼리 구조**:
  - 여행 접근 조건은 `src/db/queries/trips.ts` 의 `accessibleTrips(userId)`(주인 또는 함께하는 사람) 하나, 주인만 하는 일은 `ownedTrips(userId)`. 하위 데이터 쿼리는 `schedule-items.ts`·`places.ts`·`budget.ts` 처럼 이 조건을 같은 SQL 문 안에 넣는다(하위 id 와 여행 id 를 함께 묶어 섞어 보내기를 막는다). `accessibleTrips` 는 `trips` 를 별칭 없이 FROM 에 둔 쿼리에서만 쓴다(안의 EXISTS 가 바깥 `trips.id` 를 가리킨다). 여러 테이블을 함께 쓰려면 neon-http 에 트랜잭션이 없으므로 데이터를 바꾸는 CTE 한 문으로 한다(`updatePlace`, `createScheduleItemWithNewPlace`).
  - 지출 행(`budget_items`)은 여행 접근 조건에 더해 `budget.ts` 의 `visibleToUser`/`visibleToUserSql`(모임 행 또는 본인 행, #89)을 같은 문에 건다. 보이는 행 = 쓸 수 있는 행이고 주인도 예외가 없다. 예외는 통화 잠금 검사(모든 행)와 `deleteScheduleItem`·`removeMember`·`leaveTrip` 의 시스템 동작뿐이다. `owner_user_id` 는 입력으로 받지 않고 `side`(모임/내 돈)로 서버가 정한다. 화면 데이터(`budget-data.ts`)는 `splitByOwner` 로 한 번 더 거른다.
  - 탭 화면(#122)의 목록은 `src/app/(tabs)/trip-lists.ts` 의 `loadTripLists`(= `listTrips` + `listTripCompanions` + `groupTrips`) 하나. 함께한 사람의 user id 는 그 안의 집계(`countCompanions`)에서만 쓰고 화면에는 이름·횟수만 보낸다. `listTripCompanions` 는 `unionAll` 세 가지(주인·멤버·기록 동행)이고, 집합 연산의 `orderBy` 는 테이블 이름 없는 결과 칸 이름으로 써야 한다(PGlite 로 확인).
  - 떼어 낸 기록(#103): 기록 여행 = `trips.detached_at IS NOT NULL`(주인 = 나간 사람). 떼기(나가기·내보내기·여행 지우기)와 붙이기(다시 참여)는 `src/db/queries/trip-records.ts` 의 CTE 한 문(`detachMembersCtes`·`reattachRecordCtes`). 모두의 것을 쓰는 쿼리는 `editableTrips(userId)`(= 접근 가능 + 기록 아님), 내 몫을 쓰는 쿼리는 기록이면 "그 행이 내 것"(`isRecordTripSql`, `forUserAllowed`·`writableItemCondition`·`sideWritable`)을 같은 문에 건다. 새 쓰기 쿼리를 더할 때 이 둘 중 하나를 꼭 건다. SQL 검증은 PGlite 하네스로 했다(scratchpad, 커밋 안 함 — '마이그레이션 SQL 을 적용 전에 확인').

  - 회원 탈퇴(#141): `src/db/queries/user-deletion.ts` 의 `deleteUserAccount` 한 문(넘기기 → 남의 금액 일정 밖으로 → `user` 삭제, 나머지는 FK cascade). `user` 를 참조하는 칸이나 `for_user_id`·`owner_user_id` 같은 "누구 것" 칸을 새로 더하면 탈퇴 때 cascade 로 무엇이 지워지는지(남의 데이터가 함께 지워지지 않는지) 이 문에서 다시 본다. 로그인 시각은 `session.ts` 의 `getCurrentAccount()`(세션 `createdAt`). `session.cookieCache` 를 켜면 지운 세션이 캐시 동안 살아 보이니 탈퇴 흐름을 다시 본다.

- **로그 거르개(#149)**:
  - 서버 `console.*` 출력은 `src/instrumentation.ts` 가 거는 `src/lib/log-scrub.ts` 를 지난다. 오류는 메시지가 지워지고 이름·`code`·digest(숫자 또는 `NEXT_*`)·스택 `at` 줄(끝에서 이어진 줄 중 위치 `파일:줄:칸` 모양만)·Drizzle `query` SQL 문·Neon `code`/`constraint`/`table`/`column`/`schema`/`dataType` 만 남는다. 스택 위치는 원본 줄이 아니라 빌드된 묶음 파일(`.next/server/chunks/…`) 기준이다. 로그에 남기려는 고정 문구는 `LoggableError` 로 던진다. Drizzle 0.45.4 오류의 `name` 은 `DrizzleQueryError` 가 아니라 `Error` 이고, Neon cause 메시지에는 값이 들어 있다(그래서 거른다). Better Auth 줄은 첫 `: ` 뒤와 큰따옴표 안이 지워진다. 평범한 객체·배열·Map·Set 이 아닌 인스턴스는 `<클래스이름>` 으로 찍힌다(Map·Set 은 안을 거른다). 평범한 글자는 그대로 지나가니 회원 데이터를 로그 글자에 끼우지 않는다.
  - 빌드 로그는 거르지 않는다. 미리 그리기(prerender) 중에는 `register()` 가 돌지 않아, 그때 난 오류는 메시지와 props 가 Vercel 빌드 로그에 그대로 찍힌다. `next dev` 는 Server Function 인자를 로그에 찍는다(개발 서버만).
  - 비밀값은 URL 경로·쿼리에 두지 않는다. 초대 링크는 `/invite#<토큰>` 이라 `#` 뒤가 서버에 가지 않고(Vercel CDN 요청 로그는 경로를 모두 적는다), 토큰은 Server Action 본문으로만 서버에 간다. 옛 `/invite/<토큰>` 링크는 리다이렉트로 열리지만 그 경로는 기록된다.

- **Dependabot(#65)**:
  - 걸어 둔 ignore: 없음(`@dependabot ignore …` 를 쓰면 여기 적는다. 확인은 `@dependabot show <패키지> ignore conditions`).
  - 묶음: `auth-db`(better-auth·drizzle-orm·drizzle-kit·`@neondatabase/serverless`, 모든 업데이트), 짝 묶음 `react`·`tailwind`·`dnd-kit`(major 만), `npm-minor-and-patch`(그 밖 minor·patch, Biome 제외), `actions`(minor·patch). 묶음에 안 맞는 업데이트(그 밖 npm major, Actions major, Biome)는 패키지마다 PR. 한 패키지가 여러 묶음 패턴에 맞아도 `update-types` 가 겹치지 않으면 함께 받는다(dependabot-core `dependency_group_engine.rb`).
  - 액션은 40자리 커밋 SHA + `# vX.Y.Z` 주석으로 고정한다(#80). 새 액션을 넣을 때도 `git ls-remote --tags` 로 확인한 SHA 를 쓴다. Dependabot 은 SHA 와 주석을 함께 올린다고 알려져 있다(이 저장소에서는 아직 못 봄, '남은 확인').
  - 저장소 설정 Actions → General 의 "full-length commit SHA 고정 요구"가 켜져 있다(2026-11-23). 태그로 쓴 액션이 있는 워크플로는 실패하니 새 액션은 SHA 로 넣는다. CodeQL 기본 설정(동적 워크플로)은 이 정책에 막히지 않는다.
  - **공개 저장소의 `pull_request_target` 은 2026-12-02 부터 GitHub 기본 정책이 막는다.** `human-gate` 는 저장소 Settings → Actions → **Policies** 의 이벤트 정책(대상 `.github/workflows/human-gate.yml` 하나, `pull_request_target` 허용)으로 돈다(#168 에서 사용자가 만듦). 정책이 없으면 실행이 작업 0개의 `startup_failure` 로 끝나고 재실행도 안 된다(실행 화면 Annotations 에 이유가 나옴). 이벤트 규칙은 허용 목록이라 정책 대상을 저장소 전체로 넓히면 CI(`pull_request`·`push`)가 막힌다. 새 `pull_request_target` 워크플로를 더하면 정책 대상에도 더해야 한다.
  - `actions/checkout` v7 은 `pull_request_target` 에서 포크 PR 체크아웃을 거절하지만, `human-gate.yml` 은 `ref`·`repository` 없이 기준 브랜치만 받아 그 검사를 건너뛴다(`isDefaultCheckout`, v7.0.1). PR head 는 뒤의 `git fetch` 로 받는다(#67·#68).
  - `@types/node` 는 `>=27` 을 무시한다. Node 런타임(Vercel `nodeVersion`, CI·`human-gate.yml` 의 `node-version`)을 올릴 때 이 줄도 함께 올린다.
  - Biome 2.6(#76) 은 Markdown·YAML·SVG 도 기본으로 검사한다(Markdown·YAML 은 2.6.2 부터). Markdown 서식은 꺼 두었다(표 칸 채우기가 행 하나만 길어져도 표 전체를 다시 써 `docs/status.md` diff 가 커짐). YAML(`.github/*.yml`)은 서식 검사가 켜져 있으니 고친 뒤 `npm run lint`. `public/` 에 SVG 를 넣으면 `<title>` 이 있어야 한다(`noSvgWithoutTitle`). Biome 을 올릴 때마다 `npx biome migrate --write` 로 `$schema` 를 맞춘다(안 맞으면 info 진단, lint 는 통과해 CI 가 잡지 않는다). Dependabot Biome PR 은 migrate 를 하지 않으므로, 맡은 세션이 올림과 migrate 결과를 세션 브랜치에 함께 담는다(#78 은 그대로 머지돼 #84 로 따로 맞춤).
  - Dependabot 브랜치(`dependabot/**`)는 Vercel 미리보기가 없다. Neon 통합이 Preview 에 연결돼 있으면 Vercel 미리보기가 Neon 에 `preview/<브랜치>` DB 브랜치(프로덕션 복사본)를 만들고 저절로 지우지 않는다. #139 에서 Preview 연결을 끈다.
  - 같은 워크플로 파일의 붙은 줄을 바꾸는 Actions PR 두 개(#67·#68)는 하나를 머지하면 다른 쪽이 충돌해 Dependabot 이 리베이스한다. 주변 줄이 달라져 `human-gate` 가 라벨을 떼므로, 하나를 머지하고 리베이스된 뒤 다시 라벨을 붙인다.
  - lock 의 `"dev": true`·`libc` 는 npm 버전마다 다르게 쓰인다(#76 에서 확인). npm 10(클라우드 컨테이너 Node 22)은 drizzle-kit 아래 esbuild 플랫폼 패키지 75곳에 `"dev": true` 를 붙이고 `libc` 12곳을 지운다. npm 11(CI·`human-gate` 의 Node 26, Dependabot)은 그 반대다. #74 는 npm 10, #69·#76 은 npm 11 결과다. 지금 main 은 npm 11 결과로, CI 와 같다(CI·Vercel 동작 영향 없음). 세션에서 lock 을 다시 쓸 때는 `npx -y npm@11 install` 을 쓴다.
  - 제안(사용자가 고르지 않음): `human-gate.yml` setup-node 에 `package-manager-cache: false`. 지금은 `packageManager` 필드가 없어 캐시가 켜지지 않지만, 필드를 넣으면 `pull_request_target` 에서 저절로 켜진다(setup-node README 권고).
  - #72 처럼 코드를 고쳐야 하는 Dependabot PR 은 세션 브랜치에 Dependabot 커밋을 cherry-pick 하고 수정을 더해 새 PR(#74·#76)을 연다. 사용자가 세션에 머지를 맡기면 세션이 squash 머지한다(#74).
  - 설정 검증: `.github/dependabot.yml` 은 schemastore 의 `dependabot-2.0.json` 스키마로 확인했다(Biome 2.6 의 YAML 검사는 서식만 보고 스키마는 보지 않는다).
  - `human-gate` 는 Dependabot PR 마다 3번 돈다(열기 + Dependabot 이 붙이는 라벨 2개의 `labeled`). 실패 사유는 모두 "라벨 필요". 그대로 둔다(다른 라벨 이벤트를 건너뛰면 건너뛴 검사가 통과로 쳐져 게이트가 뚫린다). 사람이 라벨을 붙이면 `github-actions[bot]` 승인 기록 댓글이 남는다.

- **code scanning(CodeQL 기본 설정, 2026-11-21 부터)**:
  - 저장소 설정의 기본 설정(동적 워크플로 `dynamic/github-code-scanning/codeql`)이 PR·main push 마다 Actions 워크플로와 JS/TS 를 검사한다. 경고 목록은 세션 도구(GitHub MCP)로 읽을 수 없다. 사용자에게 제목·링크를 받고, 규칙 원문은 같은 버전 CodeQL 번들(`github/codeql-action` 릴리스 `codeql-bundle-v<버전>`, 버전은 분석 로그에 있음)의 `qlpacks/codeql/actions-*` 에서 읽는다. 세션에서 CodeQL 분석을 돌리는 것은 자동 권한 검사기가 막았다.
  - 경고 #1 `actions/untrusted-checkout/high`(`human-gate.yml` 의 `git fetch … refs/pull/<번호>/head`)은 **오탐**이다. 규칙은 `pull_request_target` 안에서 PR 번호·head ref·head SHA 가 들어간 `git fetch|pull` 을 모두 체크아웃으로 본다(`UntrustedCheckoutQuery.qll` 의 `GitMutableRefCheckout`). PR head 는 git 객체(`refs/remotes/pr/head`)로만 받고 작업 트리는 main 이며, 실행되는 것은 main 의 `human-gate.mjs` 뿐이다. 이 스크립트는 PR 쪽에 `git merge-base`·`git diff` 만 쓴다(`.gitattributes` 도 작업 트리 = main 에서 읽음). 받는 방법을 바꿔도 같은 규칙에 걸리므로 고치지 않고 dismiss(False positive)한다(사용자가 GitHub 화면에서).
  - 뒤에 PR 코드를 실행하는 단계(`npm install`, `node <경로>.js|.ts` 등)가 붙으면 같은 규칙이 Critical 로 올라간다. `human-gate.yml` 에 단계를 더할 때는 PR 쪽 파일을 실행하지 않는지 본다(`node .github/scripts/human-gate.mjs` 는 확장자가 `.mjs` 라 실행 단계로 세지 않지만, main 의 파일이라 실제로도 안전하다).
  - 액션은 SHA 로 고정돼 있다(#80, 위 'Dependabot' 항목).

- **TypeScript 7(#74)**:
  - 전역 타입(import 없이 쓰는 `google.maps` 등)은 `tsconfig.json` `types` 에 적어야 들어온다(TS 6 부터 기본으로 `@types/*` 를 모두 넣지 않음). 새 전역 타입 패키지를 쓰면 여기에 더하고 devDependency 로도 넣는다.
  - TS 7 패키지에는 예전 JS 컴파일러 API·`tsserver` 가 없다(`require("typescript")` 는 `version` 만). Next 는 `tsc` CLI 로 검사하므로 `next.config.ts` 의 `experimental.useTypeScriptCli` 를 false 로 두지 않는다. 편집기는 내장 버전이나 TS 7 네이티브 확장을 쓴다(tsconfig `plugins` 의 `next` 플러그인은 쓰이지 않음).
  - 증분 캐시: TS 7 이 만든 tsbuildinfo 는 `types` 에 항목을 **더하는** 변경을 무효화하지 않는다(옛 오류가 그대로 나옴. 빼는 변경은 무효화함). `types` 에 항목을 더하면 로컬 `tsconfig.tsbuildinfo` 를 지우고, Vercel 빌드에서 옛 오류가 나면 캐시 없이 다시 배포한다(`next build` 는 `.next/cache/.tsbuildinfo` 를 쓰고 Vercel 은 `.next/cache` 를 이어 쓴다). CI 는 매번 새로 받아 영향 없음.

- **디자인 토큰(#53)**:
  - 색은 `src/app/globals.css` 의 CSS 변수 + `@theme inline` 하나(`bg-surface`, `text-sub`, `border-rule`, `bg-field`·`border-field-line`, `text-danger`, `text-ok`, `text-warn`·`bg-warn-surface`, `text-on-ink`, 날짜 색 `line-1…8`). 다크 모드는 변수만 바꾼다. 컴포넌트에 `dark:` 클래스·`zinc-*`·`black/[.08]` 같은 값을 쓰지 않는다.
  - 공용 클래스는 `src/app/ui/styles.ts`: `buttonClass(look, size)`(+ `primary/secondary/danger/quietButtonClass`), `fieldClass`(**폭 없음** — 쓰는 쪽이 `w-full`·`w-32`·`flex-1` 을 붙인다, #52), `fieldAreaClass`(textarea), `cardClass`, `errorTextClass`, `emptyStateClass`.
  - 날짜 색은 `src/lib/day-line.ts` 의 `lineClass(dayNumber, "bg"|"text"|"border")` — Tailwind 가 찾도록 클래스 이름을 표로 적어 두었다(문자열 조립 금지). 8색을 돌려 쓴다.
  - 글꼴 IBM Plex Sans KR(`next/font/google`, 가변 글꼴이 아니라 굵기 400–700 을 적음, 한글 조각은 빌드 때 받는다).
  - 짧은 노선 `src/app/ui/mini-line.tsx`(목록·홈). 남은 날 `tripCountdown`, 날 수 `tripDayCount`(`src/lib/trip-dates.ts`) — 여행 기간 상한이 없으니 날을 펼치는 `tripDays` 를 목록에서 쓰지 않는다.
  - 여행 화면의 고른 날은 `src/app/trips/[id]/selected-day.tsx` 하나(`useSelectedDay()` → `selected`·`select`·`reselectCount`·`onBeforeSelect`, 기간에서 사라진 날은 `resolveSelection` 이 "all" 로). 날짜 줄(`trip-day-bar.tsx`)·지도 칸·일정·예산 칸·아래 예산 줄이 같이 읽는다. `onBeforeSelect` 는 고른 날이 **바뀌기 직전**에만 불린다(같은 날 다시 고르기는 안 부름) — 예산 칸(`budget-area.tsx`)이 바뀌기 전 위치를 재고 바뀐 뒤 `useLayoutEffect` 에서 `scrollBy` 로 제자리를 지킨다(#88). 고르지 않은 날·[전체] 전용 칸은 `ShownWhen`(`<div hidden>`)으로 그리되 감춘다(열린 칸 유지, 숨긴 날은 IntersectionObserver 가 못 보니 이동 시간을 묻지 않음).
  - 일정 노선 색은 날 묶음 `section` 의 `style={{"--line": lineVar(n)}}` 를 자식이 `bg-(--line)`·`border-(--line)` 으로 읽는다. **`lineVar` 는 `:root` 의 `--line-N` 을 가리킨다** — `@theme inline` 은 `--color-*` 를 CSS 변수로 내보내지 않아 `var(--color-line-N)` 은 비어 있다(#53 브라우저 확인). 노선 줄 칸은 `schedule-editor.tsx` 의 `ROW_GRID`·`RAIL`(일정 줄·이동 줄·일정 추가 줄이 같이 씀).
  - 지도 선만 hex 가 필요해 `LINE_HEX`·`lineHex`(`src/lib/day-line.ts`)를 둔다. `globals.css` 와 어긋나면 `day-line.test.mjs` 가 실패한다. 노선 색은 글자에 쓰지 않는다(주황·노랑이 본문 대비 4.5:1 미만) — 이동 줄 글자는 본문 색, 색은 옆 레일.
  - 날짜 줄 "붙음" 판정은 줄 자체를 `rootMargin: -1px` · `threshold: 1` IntersectionObserver 로 본다(제목으로 보면 줄이 제자리일 때도 작은 제목이 뜸). 아래 예산 줄(`budget-dock.tsx`)은 예산 칸과 함께 `budget-area.tsx` 가 fragment 로 그려 article 의 직계 자식(sticky bottom-0, PC·휴대폰 모두, #88). 예산 칸이 보이면 transform·opacity + `inert` 로 숨는다(자리는 그대로라 레이아웃이 들썩이지 않음). 시트 `<dialog>` 는 그 줄 **밖**에 둔다(줄이 inert 가 되면 안의 열린 모달도 막힌다).
  - 전역 `:focus-visible` 외곽선은 레이어 밖 CSS 라 Tailwind `outline-none` 유틸리티가 이기지 못한다(#88 브라우저 확인).
  - 브라우저 확인: dev 서버의 화면 갱신이 늦어 고친 직후 사진이 옛 모양일 수 있다. 이상하면 요소 크기를 직접 재 보고(`getBoundingClientRect`) 다시 찍는다(#53).

- **공유(#15)**:
  - 여행 객체(`getTrip`·`listTrips`)는 `TripRow`(초대 해시 칸 없음)에 `isOwner`(`listTrips` 는 `ownerName` 도). `isOwner` 는 버튼 고르기에만 쓰고 권한은 쿼리 조건이 정한다. 화면에는 이메일을 내지 않는다(이름·사진만).
  - 초대 비밀값 원문은 만든 직후 그 화면에만 보인다. 다시 보내려면 [새 링크 만들기](옛 링크는 죽고 이미 참여한 사람은 그대로). 원문은 Vercel 요청 로그와 로그인 중 Better Auth `verification` 행(최대 10분)에 잠깐 남는다(받아들임, 설계 §5.3 의 6).
  - 참여는 `joinTrip` 한 문(해시 일치·주인 아님·20명 미만·`on conflict do nothing`). 실패하면 이미 멤버 → 여행 화면, 링크 틀림 → 만료 안내, 20명 → 상한 문구.
  - 로그인 버튼 `GoogleSignInButton` 은 `callbackURL` prop 을 받는다(초대 화면만 `/invite/<비밀값>`).
  - 앱 안 브라우저 판별은 `src/lib/in-app-browser.ts`(카톡 → `kakaotalk://web/openExternal`, 그 밖 → 안내). 판별 문자열은 앱 업데이트로 바뀔 수 있다.
  - 브라우저 확인에서 Server Action 을 다른 계정으로 다시 보내기: A 화면에서 `page.route` 로 `next-action` 요청을 잡아 abort(잡은 뒤에는 화면이 오류 상태가 되므로 다시 연다) → 같은 머리글·본문에 B 의 쿠키를 붙여 `fetch` 로 보낸다. `notFound()` 는 404.
  - 셸에서 검사를 `| tail` 로 보면 종료 코드가 가려진다. 커밋 전 `npm run lint` 는 출력을 파일로 보내고 종료 코드를 따로 본다(#15 에서 서식 오류가 CI 에서야 드러남).

- **예산(#14)**:
  - 금액은 통화 최소 단위 정수(`bigint`, 10^12 미만), 환율은 `numeric(20,10)` "현지 1 = 예산 몇". 돈 계산은 `src/lib/budget.ts` 하나(환율 곱은 BigInt, 행마다 반올림). 통화 목록·자릿수·100 단위 표시(엔·동·루피아)도 거기. tsconfig 대상이 ES2017 이라 BigInt 글자(`10n`) 대신 `BigInt(10)`.
  - 예상은 그 여행의 예정 환율, 실제는 행에 저장한 결제일 환율로 바꾼다. 환율 결정은 `decideRate`(예산 통화 → 없음, 직접 넣음 → manual, 같은 결제일의 ecb·manual → 유지, 미래·ECB 미지원(대만 달러·동) → 예정 환율, 그 밖 → 받기). 받기 실패는 예정 환율(`planned`)로 저장하고 다시 저장할 때 다시 받는다.
  - 실제 지출은 완료된 일정에만 있다: 체크를 끄면 확인 뒤 `undoScheduleItemAndClearActual`(한 문), 서버는 실제가 있는 일정의 일반 완료 풀기와 미완료 일정의 실제 쓰기를 거절한다. 일정 고치기 양식의 실제 칸은 양식이 보낸 표시(`actualShown=1`) **와** 지금 DB 상태(완료 또는 실제 있음)가 모두 맞을 때만 읽는다(Codex 리뷰 두 번: 낡은 양식이 실제를 지우거나 되살림).
  - 통화 바꾸기 규칙(설계 §5.2)은 `upsertTripBudget` 한 문 안에서 확인한다. 설정 저장과 금액 쓰기가 동시에 일어나는 경쟁은 막지 못한다(PR #50 남은 지적).
  - 카드 양식은 저장 동작 안에서 닫는다(`budget-forms.tsx` 의 `closingOnSave`). 저장으로 카드 모양이 바뀌면(예산 없음 → 있음) 양식이 새 자리에서 다시 그려져 effect 로는 닫히지 않는다(#14 브라우저 확인).
  - 지도 첫 탭은 여행 중이면 "오늘"이다. 예산이 없으면 N일차 탭에는 카드가 없어서 [전체] 를 눌러야 "예산 정하기" 가 보인다.
  - 클라우드 환경 허용 호스트에 `api.frankfurter.dev` 를 더했다(2026-11-20). 응답 `{"date","rates":{"KRW":8.3572}}`.
- **밤 숙소(#91)**: 규칙은 `src/lib/day-route.ts` 의 `basesForDay(rows, date, trip)` 하나(시작 = 첫날이 아니면 `baseForDate(전날)`, 끝 = 마지막 날이 아니면 `baseForDate(그날)`). `routesByDate` 는 여행 시작·끝일(`TripRange`)을 받는다 — 하루 동선 Route Handler 는 날짜 하나만 넘기므로 여기서 전날을 계산해야 지도 칸과 서명이 맞는다. `DayRoute` 는 `start`·`end`(좌표 있는 것만), 패널은 `nightBaseId`·`morningBaseId`·`hasNight`·`routeBaseIds`. `setTripBaseAction` 은 마지막 날(밤 없음) 저장을 거절한다. 일정이 없는 날은 일정표가 구간을 묻지 않는다(숙소 이동 A → B 는 지도 탭에만, PR #92 남은 지적).
- **브라우저 확인 스크립트**: scratchpad 의 ESM 스크립트에서는 `import "playwright"` 가 안 된다 → `createRequire(import.meta.url)("playwright")`. DB 를 읽는 스크립트(`@neondatabase/serverless`)는 프로젝트 루트에 복사해 실행한다. 테스트 계정 넣기는 자동 권한 검사기가 막을 수 있다(#14: 사용자가 승인 창에서 허용).

- **일정 순서(#41)**: 정렬은 `date, position NULLS LAST, time NULLS LAST, created_at, id` 하나를 `listScheduleItems`(SQL)와 `compareScheduleItems`(`src/lib/schedule.ts`)가 같이 쓴다. 규칙은 `src/lib/schedule-order.ts`(`keepsTimeOrder`·`insertByTime`·`orderWithItem`) 하나. 순서에 영향을 주는 쓰기(끌어 놓기, 넣기, 날짜·시각 고치기)는 그날 전체 position 을 0..n-1 로 한 문(`writeDayOrder`)에 다시 쓴다. 손대지 않은 날은 모두 NULL 이라 예전 시각 순과 같다. 넣기·고치기는 쓰기 **전에** `listDayOrder` 로 그날 순서를 읽어 둔다(같은 날 시각 지우기는 "그 자리" 유지).
- **useOptimistic 과 router.refresh**: 낙관 갱신 전환 안에서 `router.refresh()` 를 부르면 새로 고침이 끝날 때까지 낙관 값이 남는다(실패한 순서가 1–2초 그대로 보임). 되돌린 뒤 effect 에서 부른다(`schedule-day-items.tsx`, #41 브라우저 확인).
- **Playwright 로 끌기**: 손잡이를 `scrollIntoViewIfNeeded` 한 뒤 `mouse.down` → 몇 px 이동(PointerSensor 4px) → 대상으로 `steps` 이동 → `mouse.up`. 화면 밖 좌표는 아무 일도 안 일어난다. 터치는 CDP `Input.dispatchTouchEvent`(iPhone 13 흉내)로 확인했다. 일정 추가 양식은 저장 뒤에도 열려 있다(연달아 넣기) — 줄 수로 저장 완료를 기다린다.

- **로그인한 화면의 브라우저 확인**: 클라우드 세션에는 Google 로그인용 키가 없다. 세션 `DATABASE_URL` 은 로컬 개발 DB(`pg_ctlcluster 16 main start` 로 켬)라 임시 테스트 계정(`user`·`session` 행, id 접두어 `e2e-test-`, 이메일 `@example.invalid`; `session.updated_at` 은 DB 기본값이 없어 `now()` 를 함께 넣는다)을 바로 넣고 지운다. 넣는 스크립트는 붙기 전에 `resolveMigrationTarget(process.env, "dev")`(`src/lib/db-target.ts`)를 불러 로컬 DB 가 아니면 멈추게 하고, 연결은 `createPool(target.connection, …)`(`src/lib/db-connect.ts`)로 한다. 쿠키:
  - `npm run dev`: 이름 `better-auth.session_token`, 값 `encodeURIComponent(token + "." + base64(HMAC-SHA256("better-auth-secret-12345678901234567890", token)))`
  - production 빌드(`next build` + `next start`, 로컬 전용 `BETTER_AUTH_SECRET` 지정): 이름 앞에 `__Secure-`, 그 시크릿으로 서명
  - 테스트 서버를 다시 띄울 때는 이전 `next-server` 가 포트를 쥐고 있지 않은지 먼저 확인한다(#21 에서 고치기 전 빌드를 다시 시험할 뻔했다)
- **Playwright 로 양식 다루기(#90)**: `sr-only` 라디오는 `check({force})` 가 안 먹으니 감싼 `label` 을 누른다. 입력값을 DOM 에서 바꿔도 React 가 되돌리므로, 재전송 시험은 `page.route` 로 Server Action 요청 본문(`next-action` 헤더)을 바꾼다. 일정 줄의 장소 글자는 링크라 고치기를 열려면 제목을 누른다. 임시 스크립트를 지우는 `rm` 은 변수 없이 경로를 그대로 쓴다(안전 검사가 막음).
- **Next 16 Activity**: 지나온 화면을 `display:none` 으로 보관한다. Playwright 는 보이는 `main` 만 읽고(`main:visible`), 양식은 화면을 떠날 때 초기화한다(`trip-form.tsx`). 숨긴 화면은 컴포넌트 state 를 가진 채 다시 보이므로 "어디서 왔는지" 같은 이동 상태를 state 에 두면 안 된다(#122: 고치기 뒤 "← 뒤로"가 양식으로 감). `history.state` 에 붙인 값도 Next 가 새로 고침(revalidate·`router.refresh`) 때 덮어쓴다. 직전 주소는 루트 레이아웃의 `NavigationTracker`(`src/app/ui/navigation-tracker.tsx`)가 기억한다.
- **단위 시험**: `npm test`(`src/**/*.test.mjs`, `.ts` 를 바로 읽어 나는 `MODULE_TYPELESS_PACKAGE_JSON` 경고는 옵션으로 끔). CI `check` 에서 돈다(#22). CI·`human-gate.yml` Node 는 Vercel 과 같은 26(#65 에서 게이트도 올림). 순수 모듈(`src/lib/*.ts` 중 시험 대상)은 다른 모듈을 import 하지 않는다.
- **소유권 브라우저 확인(#12)**: Playwright `page.route` 로 A 화면에서 나가는 Server Action 요청(헤더 `next-action`)의 본문 속 id 를 B 의 것으로 바꿔 보내고, 실패 반응과 DB 에서 B 의 행이 그대로인지 본다. 테스트 행 넣기·지우기는 `DATABASE_URL`(로컬 개발 DB)로 `src/lib/db-connect.ts` 의 `createPool` 을 쓰는 node 스크립트로 한다(위와 같이 `resolveMigrationTarget(env, "dev")` 로 붙는다).
- **Playwright 와 Suspense**: 페이지 이동 직후에는 스트리밍이 덜 끝났을 수 있다. 읽기 전에 마지막 요소(예: 마지막 날 칸)를 `waitFor` 한다.
- **그 자리 입력칸 닫기**: 저장하면 줄이 다른 자리로 옮겨 갈 수 있다(일정 날짜 옮기기). 닫기는 양식의 effect 가 아니라 저장 action 안에서(같은 전환), 그리고 그 입력칸이 아직 열려 있을 때만 한다(`schedule-editor.tsx`).
- **프리뷰 빌드와 DB(#154)**: 프리뷰는 `DATABASE_URL` 을 받지 않는다(Neon 통합은 Production 만, #139). `next build` 는 모든 라우트 모듈을 불러오므로 모듈 최상위에서 환경 변수를 요구하면 프리뷰 빌드가 멈춘다. `src/db/index.ts` 는 `VERCEL_ENV=production` 에서만 불러올 때 확인하고, 그 밖은 첫 쿼리에서 확인한다(`src/lib/lazy-proxy.ts`). 그래서 프리뷰 빌드는 통과하지만 프리뷰 배포에서 DB 를 쓰는 화면은 500 이다. 로컬 재현: `env -u DATABASE_URL VERCEL_ENV=preview npx next build`. Vercel 이 `ignoreCommand` 를 돌리는 저장소에는 `origin` 리모트가 없다(`git fetch origin` 실패, #153).
- **Vercel 무료 한도**: 계정 전체(job-hunter·erp 포함) 하루 배포 100회(`api-deployments-free-per-day`). 걸리면 상태가 실패로 뜨고 24시간 뒤 풀린다. 코드 문제가 아니다. `vercel.json`(#29)이 작업 브랜치(`claude/*`, `ccr-*`) 미리보기를 끄고, 문서·`.claude`·`.github`·`*.test.mjs` 만 바뀐 커밋은 빌드를 건너뛴다. 같은 커밋을 다시 배포(Redeploy, 예: 환경 변수를 바꾼 뒤)하면 빌드한다(전에는 "바뀐 것 없음"으로 취소됐다). 그래서 PR 에는 Vercel 미리보기 링크·상태가 없고, `next build` 는 CI `check` 가 가짜 환경 변수로 확인한다.
- **Google 지도 플랫폼(#13)**:
  - 키: 서버 키 `GOOGLE_MAPS_SERVER_KEY`(Routes·Places (New), 서버에서만, 머리글 `X-Goog-Api-Key`), 브라우저 키 `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`(웹사이트 제한, 운영·개발 따로), 지도 ID `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`(Advanced Marker 에 필요, 없으면 "지도를 쓸 수 없어요"). 프로젝트 하루 할당량(2026-11-19 콘솔 확인): 지도 로드 300(사용자가 줄임). Places (New) 는 Google 기본값 그대로 — 자동완성(`AutocompletePlacesRequest`) 175,000, 장소 정보(`GetPlaceRequest`) 125,000. 전에 적었던 "Places 300"은 실제로 걸려 있지 않았다. 비용 상한을 원하면 사용자가 콘솔에서 두 줄을 낮춘다(제안: GetPlace 300, 자동완성 2,000–3,000). 사용량 그래프는 몇 분 늦게 반영된다.
  - 클라우드 세션: 서버 키는 환경 Network secret 으로 프록시가 `routes.googleapis.com`·`places.googleapis.com`·`geocode.googleapis.com` 요청에 넣는다(브라우저의 장소 자동완성 요청에도 넣으므로 운영 브라우저 키 제한은 여기서 드러나지 않는다). 환경 변수 `GOOGLE_MAPS_SERVER_KEY=injected-by-proxy`, 허용 호스트 `maps.googleapis.com`·`maps.gstatic.com`. Node 의 fetch 가 프록시를 쓰려면 `NODE_USE_ENV_PROXY=1` 로 `npm run dev` 를 띄운다(스크립트·tsx 하네스도 같다. 빠뜨리면 Google 이 403/400 키 오류를 준다).
  - 약관: DB 에 저장하는 Google 값은 `google_place_id`·지역 Place ID 셋(무기한, #133)과 좌표(30일마다 갱신, 실패하면 비움)뿐. 경로 정보·이름·주소·나라·시간대는 저장하지 않는다(설계 §3.2). 장소 이름은 사용자가 확인한 이름표(`label`).
  - Routes API: 한국은 대중교통만(도보·자동차 빈 응답), 일본은 대중교통이 오지 않는다. 과거 시각은 받고 약 100일 뒤부터 빈 응답 → 요청 시각 상한 90일. Places Details 는 풀 수 없는 id 에 400 `INVALID_ARGUMENT`.
  - 하루 동선은 Server Action 이 아니라 Route Handler(`GET /trips/[id]/day-route?date=`)로 받는다. Next 는 Server Action 을 하나씩 돌려, 느린 Google 호출 동안 다른 저장이 기다렸다(#31 브라우저 확인).
- **Google 장소 검색칸(#35)**: '가 볼 곳'과 일정 장소 칸이 `google-place-search.tsx` 를 같이 쓴다. 일정 칸도 `APIProvider` 로 감싼다(지도 칸과 같은 `apiKey`·`language` 여야 한다. 스크립트는 페이지에 한 번만 불러온다). 휴대폰 너비에서는 Google 이 전체 화면 고르기로 연다. Playwright 로는 `gmp-place-autocomplete` 를 클릭하고 글자를 친 뒤 ArrowDown·Enter 로 고른다.
- **하루 동선·이동 시간(#37)**: 날짜별 동선 뼈대는 `src/lib/day-route.ts` 의 `routesByDate` 하나를 지도 칸·일정 칸·`loadDayRoute` 가 같이 쓴다. 구간 결과는 `src/app/trips/[id]/day-route-store.tsx`(키 `날짜|daySignature`, 서명에 일정 id 포함)에 두고 지도 탭·일정표가 `useDayRoute` 로 읽는다. 일정표 이동 줄 자리는 응답 구간의 `fromItemId`·`toItemId` 로 정한다(`src/lib/travel-lines.ts`, 출발·도착 일정이 줄 목록에 없으면 버림).
- **목록 key**: `items.map` 에서 `[이동 줄, 일정 줄]` 배열을 돌려주면 안쪽 key 가 칸 순서로만 맞춰져, 앞에 일정이 들어오면 뒤 줄이 모두 다시 마운트된다(열린 입력칸·완료 낙관 상태가 날아감). `<Fragment key={item.id}>` 로 묶는다(#37 리뷰).
- **Playwright 와 Google 지도**: 지도 타일 요청이 끊이지 않아 `waitUntil: "networkidle"` 은 끝나지 않는다. `domcontentloaded` 뒤 마지막 날 칸을 `waitFor` 한다. 헤드리스 Chromium 의 "Vector Map … Falling back to Raster" 콘솔 오류는 WebGL 탓이고 앱 문제가 아니다(dev 오버레이 "1 Issue" 가 이것).
- **테스트 데이터에 일정 넣기**: 장소가 이어진 일정은 `place_id` 와 함께 `place`(장소 글자)도 넣는다. 앱은 둘 다 저장하며, `place` 가 비면 제목 없는 일정의 이름이 빈칸으로 보인다. 장소의 Google id·좌표는 클라우드 프록시로 Places Text Search(`places.googleapis.com/v1/places:searchText`)에서 얻는다.
- **자동 머지**: 모든 검사가 이미 통과한 PR 은 GitHub 가 자동 머지 켜기를 거절한다("clean status"). 그때는 리뷰 종료 기준을 채웠으면 바로 squash 머지한다(#42).
- **Turbopack dev 캐시**: `git stash` 처럼 파일을 빠르게 바꿨다 되돌리면 dev 서버가 옛 CSS 를 계속 내줄 수 있다(다시 띄워도 같은 묶음 이름). `.next/dev` 를 지우고 다시 띄운다(#44).
- **법령 원문(법제처 MCP `klaw_mcp`)**: 법률·시행령 조문은 `get_article` 로 받아 그 본문만 인용한다. 고시(행정규칙, 예: 안전성 확보조치 기준)는 조회되지 않는다 — 공식 안내서와 law.go.kr 링크로 적고, 고시 근거 판단은 사람 확인으로 넘긴다(#186).
- **라이브러리 문서(Context7)**: 계정 커넥터(`mcp__Context7__resolve-library-id` → `query-docs`, `version` 에 package.json 버전)로 찾는다. 프로젝트 `.mcp.json` 에 있던 `context7` 은 `context7.com` 으로 직접 나가 클라우드 세션 네트워크에서 막혀 있었고, 계정 커넥터와 겹쳐 뺐다(#149 중). Next 는 설치된 문서(`node_modules/next/dist/docs`)가 먼저. npm 에서 최신을 볼 때는 `latest`·`beta` 말고 `rc` 같은 다른 태그도 본다(`npm view <패키지> dist-tags`): Drizzle v1 은 `rc` 에 있었다.
- **Codex 리뷰**: PR 을 draft 에서 바꾸면 자동으로 돌고, 다시 받으려면 PR 에 `@codex review` 댓글. 막는 지적을 고친 뒤에는 마지막 커밋 기준으로 다시 받는다.
- **바텀 시트 쓸어내리기(#97)**: `touch-action` 은 가장 가까운 스크롤 영역까지만 조상과 합쳐진다. 가로 스크롤 줄(날짜 칩 fieldset) 안에서 시작한 세로 끌기는 바깥 머리의 `touch-pan-x` 가 듣지 않아 브라우저가 가져간다(pointercancel). 그래서 시트 칩 줄에 직접 `touch-pan-x`(`DayChips panXOnly`). 위 날짜 줄에 주면 페이지 세로 스크롤이 막힌다. `<dialog>` 가 스크롤 영역이면 자기 스크롤바 누르기도 `target === dialog` 라 바깥 판정은 좌표로도 본다(`sheet-dialog.ts`).
- **DB 없이 화면 확인(#97)**: 테스트 계정 넣기를 auto 모드 권한 검사기가 막을 수 있다(#97 에서 막힘). 클라이언트 컴포넌트 동작은 커밋하지 않는 임시 라우트(`src/app/e2e-sheet/`)에 가짜 데이터로 그려 Playwright 로 본다. 실제 페이지처럼 `main w-full max-w-2xl` 로 감싸야 폭이 맞고, 지운 뒤에는 `.next/dev/types` 를 지워야 typecheck 가 옛 경로를 찾지 않는다. Next 개발 표시가 왼쪽 아래를 덮어 그 자리 tap 이 막히니 `position` 을 준다. CDP 터치로 끌기를 흉내 낼 수 있다.
- **탭 화면(#122)**: 홈 `/`·함께 `/together`·내 여행 `/mine` 은 route group `src/app/(tabs)/` 의 레이아웃만 탭 막대를 그린다(여행·새 여행·초대 화면에는 없음). 레이아웃은 감싸는 요소 없이 돌려줘야 아래 막대의 `sticky bottom-0` 이 body(flex-col) 기준으로 붙는다. 옛 `/trips` 는 `/` 로 보낸다. 여행·멤버를 바꾸는 동작의 목록 무효화는 `revalidatePath("/", "layout")`.
- **배포 주소 접속**: 이 세션의 네트워크 정책은 `*.vercel.app` 을 막는다(#122). 프로덕션 도메인 `trip-planner-beta-pink.vercel.app` 은 2026-12-02 에 열렸다(`/`·`/api/auth/get-session` 200, #155 배포 확인). 배포 확인은 Vercel MCP 의 배포 상태(READY)와 `get_runtime_errors` 로 한다. 통계 주소의 프로덕션 호스트만은 네트워크 시크릿(`x-stats-key`)을 넣으면 열린다(#139).
- **마이그레이션 SQL 을 적용 전에 확인(#89)**: #139 부터는 `dev` 에 `npm run db:migrate` 로 적용해 보고 `npm run db:reset:dev` 로 되돌린다. 아래 PGlite 방법은 데이터를 바꾸는 쿼리 동작을 따로 볼 때 쓴다. Neon 커넥터는 이 저장소에서 deny 로 막혀 있다(#139). scratchpad 에 `@electric-sql/pglite`(0.2.x, Postgres 16)를 깔고 `drizzle/*.sql` 을 journal 순서로(`--> statement-breakpoint` 로 나눠) 적용한 뒤, `@/db` 만 PGlite 로 바꾼 require 훅으로 앱의 실제 쿼리 함수를 돌린다(`server-only` 는 빈 모듈로). #122 에서 쓴 더 짧은 방법: `npm install --no-save @electric-sql/pglite` 후 scratchpad 의 tsconfig `paths` 로 `@/db` → PGlite db 파일, `@/*` → `src/*` 를 잇고 `TSX_TSCONFIG_PATH=<그 tsconfig> node --conditions=react-server --import tsx run.mts`(`react-server` 조건이면 `server-only` 가 빈 모듈). 하네스 파일은 `.mts`(top-level await), PGlite 인스턴스는 `globalThis` 로 하나만 만든다(경로 별칭으로 모듈이 두 번 불릴 수 있음). #141 에서 쓴 방법: scratchpad(`/tmp`)에 두면 `drizzle-orm` 등 `node_modules` 를 못 찾으니 저장소 안 git 무시 폴더(`.superpowers/…`)에 두고, tsconfig `paths` 대신 `module.registerHooks` 동기 훅으로 `@/db` → PGlite 파일, `@/*` → `src/*` 를 잇는다. `node --conditions=react-server --import tsx --import ./register.mjs run.mts` 순서여야 내 훅이 먼저 돈다(뒤에 등록한 훅이 먼저; 반대면 tsx 가 프로젝트 tsconfig 로 `@/db` 를 실제 Neon 파일로 푼다). "Cannot find package '@/db'" 는 별칭 문제가 아니라 아직 없는 `@/db/queries/<새 파일>` 일 수 있다. 데이터를 바꾸는 CTE·FK cascade·부분 색인 `ON CONFLICT` 동작을 적용 전에 볼 수 있다.
- **롤백 금지선**(`.claude/rules/migrations.md`): 아래 배포보다 이전 배포로 Instant Rollback 하지 않고, 고친 코드를 새로 배포한다.
  - 마이그레이션 0008(#89, 머지 커밋 `7ff21c0`): 옛 코드가 `budget_items.owner_user_id` 를 몰라 남의 내 돈 지출이 모두에게 보인다.
- **머지된 작업 브랜치 다시 쓰기**: auto 모드에서 `--force-with-lease` push 가 막힐 수 있다(#97). 그때는 새 main 위 커밋에 옛 원격 브랜치를 merge 해 일반 push 한다(squash 로 이미 들어간 내용이라 PR diff 는 새 변경만).
- **나라·지명(#100)**: 지명 표를 다시 만들려면 `cities15000.zip` 을 받아(`download.geonames.org`, 이 환경의 허용 호스트에 있음) `node scripts/build-place-names.mjs <txt>` 뒤 `npx biome format --write src/lib/place-names.ts`. 한 글자 이름·흔한 낱말("나라")은 스크립트가 버리고, GeoNames 에 없는 여행지·흔한 나라 이름(호주·터키·한국)은 스크립트의 `EXTRA` 에 더한다. 출처 표기는 나라 칸 아래.
- **React 양식 reset 과 제어 select(#100)**: `useActionState` 양식은 action 이 끝난 뒤(다시 그린 다음) React 가 `form.reset()` 한다. 제어 `<select value>` 는 첫 항목으로 돌아가고 React 가 다시 맞추지 않아, 검증 오류 뒤 다시 저장하면 그 값이 빠진다. `country-field.tsx` 처럼 form 의 `reset` 이벤트 뒤(microtask) 값을 되돌린다. 예산 설정 양식(`budget-forms.tsx`)의 select 들도 같을 수 있다(확인 안 함, PR #112 남은 지적).
- **공휴일**: Vercel 환경 변수 `DATA_GO_KR_SERVICE_KEY`(Production·Preview). 이 세션에서는 `apis.data.go.kr` 접속이 막혀 있다. 실패하면 Vercel 로그에 `[holidays]` 한 줄(키는 가림)이 남는다.
- **장소 지역(#133)**:
  - 저장: `places` 의 `country_place_id`·`region_place_id`·`city_place_id`(Google 지역 Place ID), `region_source`('google'/'user'), `region_checked_at`. 이름은 저장하지 않고 `src/lib/region-lookup.ts`(서버 전용)가 표 `src/lib/region-table.ts` 로 만든다(`placeRegionLabel`). 순수 규칙은 `region-ids.ts`(응답에서 ID 꺼내기·다시 묻기·주변 점)와 `regions.ts`(이름·고르기·검증).
  - 받기: Geocoding API **v4** 역지오코딩(`geocode.googleapis.com/v4/geocode/location`, 머리글 키, 필드 마스크 `results.placeId,results.types`). v3 웹 서비스는 키를 `key` 쿼리로만 받아 쓰지 않는다. 해안 끝 장소는 나라만 와서 약 300m 주변 네 점을 한꺼번에 묻는다. 프로젝트 한도는 분당 1,500건이지만 한꺼번에 몰리면 일부가 429 라 자동 채우기는 동시 3건·429 한 번 다시.
  - 채우기: 넣을 때(두 경로) + 여행 화면 지도 칸 로더의 `after()`(한 번 방문에 20곳). 사용자가 고른 행(`region_source='user'`)은 자동으로 쓰지 않는다.
  - 표 다시 만들기: `scripts/region-table/build.mjs`(파일 머리에 실행법). Natural Earth admin-1 GeoJSON 과 admdongkor `ver20261001` GeoJSON 을 `raw.githubusercontent.com` 에서 받아 scratchpad 에 두고 `NODE_USE_ENV_PROXY=1` 로 돌린다(약 3,400번 호출, 응답은 `--cache` 폴더에 캐시). 결과는 탭으로 나눈 템플릿 문자열이라 Biome 이 다시 쓰지 않는다. Google 도 하나에 여러 줄이 걸린 나라는 `manual-names.json` 에 이름을 적는다. 표에 없는 ID 는 Vercel 로그 `[regions] 표에 없는 ID: <종류> <ID>` 로 보인다(행정구역 개편·새 지역 신호).
  - Google 단위는 ISO·행안부를 그대로 따르지 않는다(2026-12-01: 전북은 "전북특별자치도", 광주·전남 통합과 영종구는 아직 반영 안 됨, 군위는 Geocoding 이 경상북도). 이름은 표가 정하고 구조는 Google 을 따른다.
  - 마이그레이션 전 화면 확인: 운영 DB 에 새 칸이 없으면 로그인한 화면을 띄울 수 없어 '#97 DB 없이 화면 확인' 방식으로 실제 `fetchRegionIds` 결과를 임시 라우트에 그려 봤다.
- **프로덕션 접근·개발 브랜치(#139)**:
  - 세션 DB 는 `dev`(구조만 복사). 구조만 복사한 브랜치에는 적용 기록(`drizzle.__drizzle_migrations`)이 없어 `db:migrate` 가 0000 부터 다시 돌다 실패한다 → `npm run db:reset:dev`. 브랜치를 만들면 프로덕션 비밀번호가 복사되니 `neondb_owner` 비밀번호를 재설정한다.
  - 이 세션의 프록시는 WebSocket upgrade 를 통과시키지 않는다(HTTP 는 됨). 그래서 `drizzle-kit migrate`·`neon-serverless` Pool/Client 는 세션에서 안 되고, `scripts/migrate.mjs` 는 Neon HTTP 트랜잭션 하나(첫 문장 `pg_advisory_xact_lock`)로 적용한다. 마이그레이션 SQL 은 문장마다 `--> statement-breakpoint` 로 나뉘어 있어야 한다(HTTP 는 한 쿼리에 문장 하나).
  - 프로덕션 마이그레이션 적용 확인은 Vercel 빌드 로그(`list_deployment_events`)의 `migrate:` 줄. 배포 모드는 호스트 대신 "프로덕션" 만 찍는다.
  - 통계: `curl -s https://trip-planner-beta-pink.vercel.app/api/internal/stats`(열쇠는 이 호스트의 네트워크 시크릿 `x-stats-key`. 세션에서는 늘 붙어 열쇠 없는 경우를 시험할 수 없다). 값은 한국 시간 그날 0시 이전에 생긴 행 기준이고 날짜마다 한 번 계산해 둔다(`'use cache: remote'`). 오늘 생긴 것은 내일 보인다. remote 캐시는 배포마다 비워져 그날 다시 계산되며, 그때 그날 지우거나 고친 행(여행 지우기, 나라·분류 바꾸기, 만료 세션 정리)은 반영될 수 있다. 활동한 사람은 0시 전에 만든 세션이 그 기간에 쓰인 사람 수다(Better Auth 가 `session.updated_at` 을 하루에 한 번 늘림). 오래 쉬던 사람이 그날 돌아오면 다시 계산할 때 반영될 수 있고, 로그아웃·만료로 지워진 세션은 빠진다.
  - 커넥터: Neon 은 계정에 읽기 전용으로 연결돼 있지만(다른 프로젝트용) 이 저장소 `.claude/settings.json` 의 deny 로 막는다, Vercel 은 "쓰기/삭제 도구" 묶음 차단(claude.ai 커넥터 설정, 묶음 단위로만 바꾸기 쉽다). 막힌 도구는 세션 도구 목록에서 아예 빠진다. 다시 허용해 달라고 하지 않는다. GCP 는 `GCP SQL`·`GCP Logging`(읽기 전용 계정, #174): 읽기 도구만 뜨고, 도구 인자에 DB 프로젝트 ID 가 필요하다(저장소에 적지 않음 — 운영자에게 묻는다). 로그는 `_Required`(Admin Activity)만 읽히고 `_Default`·접속기록 버킷은 거부된다. OAuth 앱이 테스트 상태라 7일마다 커넥터를 다시 연결해야 한다(끊기면 사용자에게 알린다). 권한이 바뀌면 `docs/access-rights.md` 에 한 줄.
  - 프로덕션 비밀번호 교체는 Vercel Storage → Neon DB → Settings → **Rotate Secrets** 뒤 바로 프로덕션 Redeploy(지금 배포는 옛 값을 들고 있어 그 사이 DB 에 못 붙는다). 세션 `dev` 는 비밀번호가 따로라 영향 없다.
- **낡은 `node_modules`(#91)**: 클라우드 컨테이너의 `node_modules` 가 lock 보다 낡을 수 있다. lint 가 `biome.json` 을 못 읽는 등 설정 오류가 나면 `npm ci`.

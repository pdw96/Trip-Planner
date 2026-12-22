# 시험 서버와 dev → main 출시 흐름, Terraform 으로 — #292

2026-12-18 시작, 2026-12-21 다시 씀. 사용자와 브레인스토밍으로 정했다. 상태: 사용자 승인(2026-12-21).

## 1. 왜

- 지금 확인할 수 있는 곳은 두 곳뿐이다. 세션 로컬(`localhost`, 시험 계정)은 사용자가 볼 수 없고, 사용자가 휴대폰으로 볼 수 있는 곳은 프로덕션뿐이다. 그래서 꺼 둔 채 머지한 기능(#276)은 처리방침 판이 시행돼 켜진 뒤에야 사용자가 볼 수 있었다(예: #287 카카오).
- 지금은 머지가 곧 프로덕션 배포다(Continuous Deployment). 사용자는 **확인이 끝난 것만 프로덕션에** 내고 싶다.
- 사용자는 환경과 파이프라인 설정을 **사람이 콘솔에서만 할 수 있는 것을 빼고 모두 Terraform(IaC)** 으로 두고 싶다.

## 2. 정한 것 (사용자 결정)

| 주제 | 결정 | 날짜 |
|---|---|---|
| 흐름 | 개발 → CI(PR 검사·리뷰) → `dev` 머지 → 시험 서버 자동 배포 → 사용자 확인(`human-approved`) → `dev`→`main` 출시 PR 머지 → 프로덕션. CD 를 Continuous Deployment 에서 **Continuous Delivery** 로 바꾼다 | 12/21 |
| 시험 서버 | 고정 주소 하나(Vercel 사용자 지정 환경 `staging`, `dev` 를 따라감). PR 마다 미리보기는 버림 — 지도 키가 바뀌는 주소를 못 받는다(Google 은 와일드카드를 맨 앞에만, 카카오 `*.vercel.app` 불확실, 카카오 무료량은 첫 앱에만) | 12/18 |
| 로그인 | Google 대신 시험 계정 버튼(시험 비밀번호) — 진짜 사람 계정이 생기지 않게 | 12/18 |
| 시험 DB | 같은 Cloud SQL 인스턴스 안 별도 데이터베이스 + 시험 전용 서비스 계정(비용 거의 없음) | 12/18 |
| 사람 확인 | 라벨은 `human-approved` 하나. 출시 PR 에서 시험 서버를 써 본 뒤 붙인다 | 12/21 |
| IaC | 사람이 콘솔에서만 할 수 있는 것 빼고 모두 Terraform. 비밀 값은 상태 파일에 남기지 않는다(쓰기 전용 인자 `value_wo`) | 12/21 |
| 나누기 | 이슈 셋: ① 이번 #292 — 출시 흐름·시험 서버를 처음부터 Terraform 으로 ② 이미 있는 프로덕션 설정을 Terraform 으로 가져오기(#299) ③ Terraform 적용을 GitHub Actions 로(#300) | 12/21 |
| 순서 | 시험 서버를 이 PR 을 프로덕션에 내기 전에 세운다(이 PR 이 새 흐름을 처음 지나간다, §9) | 12/18 |

함께 싣는 것(사용자 요청):
- `.claude/rules/maps.md` '카카오' 에 **로컬에서 진짜 카카오 지도 확인하는 법**: 세션 허용 호스트 `t1.kakaocdn.net`·`mts.kakaocdn.net`, `localhost`(http)에서는 SDK 가 http 로 받으려 해서 Playwright `page.route` 로 https 로 바꿔 받아야 함, JS 키는 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 로 dev 서버 명령에만 넣음. 같은 절의 "JS 키가 없어 … 가짜 SDK" 문장과 맞춘다.
- `docs/status.md` '다음 할 일' 의 "JS 키가 없어 확인하지 못한 것" 줄을 2026-12-18 로컬 확인 결과로 고친다(휴대폰 카카오맵 앱 열기는 여전히 #117).

## 3. 목표·비목표·실패 조건

목표
- 위 흐름이 돈다: 기능 PR 은 `dev` 로, 사용자는 휴대폰으로 시험 서버를 열어 확인, 출시 PR 하나로 프로덕션.
- 꺼 둔 기능(지금은 카카오)이 시험 서버에서는 처리방침 표지 없이 켜진다.
- 이번에 새로 만드는 것은 모두 Terraform: GCP 시험 자원, Vercel 시험 환경, GitHub 브랜치·규칙·라벨·저장소 병합 설정, 접속기록 필터.

비목표(뒤 이슈)
- 이미 있는 프로덕션 설정(Vercel 프로젝트·프로덕션 환경 변수·로그인 보호, 프로덕션 지도 키) 가져오기 — #299. 예외: `main` 규칙과 저장소 설정은 이번 흐름을 바꾸려면 손대야 해서 이번에 가져온다(§6.3).
- Terraform 적용을 GitHub Actions 로 — #300.
- 로컬 개발의 로그인 방식(`browser-check` 스킬)은 바꾸지 않는다.

실패 조건(돌아가도 실패)
- 시험 서버에 진짜 사람 계정이 생길 수 있다.
- 시험 계정 로그인이 프로덕션에서 한 번이라도 동작할 수 있다.
- 시험 서버가 프로덕션 데이터베이스(`trip_planner`)를 읽거나 쓸 수 있다.
- 시험 코드의 **실수**(연결 새기, 끝나지 않는 쿼리)가 프로덕션 DB 서버를 멈춘다. `dev` 코드는 CI·`/code-review`·Codex 를 거친 코드라 막을 대상은 악의가 아니라 실수다. 남는 위험(받아들임): 시험 역할은 자기 `statement_timeout` 을 `SET` 으로 풀 수 있고, DB 소유자라 공유 디스크를 채울 수 있다 — 코드가 일부러 그래야 생기고, 디스크는 자동 증가(비용)로 버틴다. 연결 수 제한은 시험 역할이 스스로 풀 수 없다.
- 사람 확인 없이 프로덕션에 나갈 길이 생긴다(라벨 없는 `main` 머지, 규칙이 `main` 에서 빠짐).
- 사람 리뷰 전 코드가 세션의 막는 장치(`.claude/settings.json` deny, CLAUDE.md)나 게이트(`.github/`)를 사람 확인 없이 바꿀 수 있다.
- 비밀 값이 Terraform 상태·plan·저장소에 남는다.

## 4. 사용자가 겪는 흐름

1. 세션이 기능 PR 을 `dev` 로 연다(기본 브랜치가 `dev` 라 그쪽이 기본값). CI·`/code-review`·Codex 를 거쳐 자동 머지(squash).
2. Vercel 이 `dev` 를 시험 서버에 배포한다. 빌드가 시험 DB 에 마이그레이션을 적용하고 시험 계정 A·B 를 넣는다.
3. 세션이 시험 서버 READY 를 확인하고, 열린 **출시 PR**(`dev`→`main`, 늘 하나)을 만들거나 본문을 고쳐 "담긴 것"(PR 목록), "써 볼 것", 위험 경로, 마이그레이션을 적는다. 사용자에게 "시험 서버에 올라갔어요. 이것을 눌러 보세요"와 주소.
4. 사용자는 휴대폰에서 고정 주소를 연다 → (Vercel 로그인 보호가 걸리면 Vercel 로그인, 브라우저가 기억) → 첫 화면에서 시험 비밀번호를 한 번 넣고 시험 계정 A 또는 B 로 들어간다 → 써 본다.
5. 내도 되면 출시 PR 에 `human-approved` 를 붙인다 → 머지(일반 merge) → 프로덕션 배포. 프로덕션 빌드가 프로덕션 DB 에 마이그레이션을 적용한다(지금과 같다).
6. 그때 열려 있는 세션(없으면 다음 세션이 시작할 때)이 출시 PR 에 배포 확인 댓글(머지 커밋, READY, `migrate:` 줄, 오류 알림 기준)을 남긴다.

첫 화면(시험 서버에서만):

```
 Trip Planner   [시험 서버 · dev 1a2b3c4]
 ┌──────────────────────────┐
 │ 시험 비밀번호 [________] │
 │ ( 시험 계정 A 로 들어가기 ) │
 │ ( 시험 계정 B 로 들어가기 ) │
 └──────────────────────────┘
 이 서버는 시험용입니다. 데이터는 예고 없이 지워질 수 있습니다.
```

모든 화면 위에 작은 표지 "시험 서버 · dev <커밋 7자>"(`VERCEL_GIT_COMMIT_SHA`). 출시 PR 의 머리 커밋과 같은지 사용자가 볼 수 있다. Google 로그인 버튼은 시험 서버에서 그리지 않는다.

급한 수정(예외): `dev` 에 확인 안 된 것이 쌓여 있어 출시할 수 없을 때만, `main` 에서 가지를 낸 PR 을 `main` 으로 연다(`human-approved` 필요, 출시 PR 과 같은 관문). 머지 뒤 세션이 `main` 을 `dev` 로 되합치는 PR(일반 merge)을 연다.

## 5. 브랜치·게이트 규칙

### 5.1 브랜치

- `main`: 프로덕션(Vercel Production Branch, 그대로). 들어오는 길은 출시 PR 과 급한 수정 PR 뿐.
- `dev`: 기본 브랜치. 기능 PR·Dependabot(`target-branch: dev`) 이 여기로. 시험 서버가 따라간다. 세션은 `dev` 에서 가지를 낸다(클라우드 세션은 기본 브랜치를 받는다).
- 병합 방법: 기능 PR → `dev` 는 squash(지금처럼). 출시 PR·되합치기는 일반 merge — squash 하면 `dev` 와 `main` 의 역사가 갈라져 다음 출시 PR 이 충돌한다. 저장소 설정 `allow_merge_commit` 을 켠다(지금 꺼져 있음).
- `main` 에는 출시 머지 커밋이 쌓여 `dev` 보다 "앞선" 것처럼 보이지만 내용 차이는 없어 충돌하지 않는다(만드는 사람이 첫 두 번의 출시에서 확인).

### 5.2 `human-gate` (`.github/scripts/human-gate.mjs`)

`pull_request_target` 이라 게이트 스크립트는 PR 의 **기준 브랜치**에서 읽힌다(PR 이 게이트를 고쳐 스스로 통과하지 못하게 — 지금 그대로). 기준에 따라:

- **`main` 으로 가는 PR(출시·급한 수정)**: 바뀐 파일과 상관없이 늘 `human-approved` 필요. 승인은 **PR 머리 커밋에 묶는다** — 승인 뒤 `dev` 에 새 머지가 들어와 머리가 바뀌면 라벨을 뗀다(사용자가 확인한 것과 내는 것이 같게). 실패 문구에 위험 경로 목록을 함께 보인다(사용자가 출시 때 위험 경로를 본다).
- **`dev` 로 가는 PR**: **통제면(control plane)** 만 `human-approved` 필요 — `.github/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `.mcp.json`. (구현 때 넓힘, 2026-12-21: 하위 폴더의 `CLAUDE.md`·`CLAUDE.local.md`·`AGENTS.md`·`AGENTS.override.md`·`.claude/` 도 — 세션·Codex 가 하위 폴더의 지시 파일도 읽는다. 기준은 `human-gate.mjs` 의 `isControlPlane`.) 이유: 클라우드 세션은 기본 브랜치(`dev`)를 받아 그 `.claude/settings.json`·CLAUDE.md 로 일한다. 그리고 `dev` 의 게이트 스크립트·워크플로가 다음 `dev` PR 을 판정한다. 이것들이 사람 확인 없이 `dev` 에 들어가면 막는 장치를 리뷰 전 코드가 풀 수 있다. 그 밖의 위험 경로(인증·DB·마이그레이션·`infra/`·`vercel.json`·`package.json`)는 `dev` 에서는 시험 서버에만 닿으므로 출시 때 본다(Claude 판단).
- `main` 규칙에 우회 주체(bypass)를 두지 않는다(지금도 없음, 2026-12-18 확인). 출시 PR 에 세션이 자동 머지를 켜도 된다 — 라벨이 붙어야 게이트가 통과하므로 머지 시점은 사람이 정한다. 게이트가 고장 나 아무것도 못 낼 때(급한 수정 포함)는 사용자가 GitHub 콘솔에서 규칙을 잠시 끄는 것이 비상 절차다(세션은 게이트·규칙을 고쳐 통과시키지 않는다, 지금 규칙). README 에 적는다.
- 라벨을 붙인 주체: `labeled` 이벤트의 `actor` 가 봇(`[bot]`)이면 승인으로 치지 않는다(워크플로가 `GITHUB_TOKEN` 으로 라벨을 붙여 관문을 넘는 길을 막는다. 검토에서 찾음). 세션은 사용자 계정 토큰이라 구분되지 않는다 — 지금처럼 CLAUDE.md 규칙("Claude 는 라벨을 붙이지 않는다")에 기댄다(지금과 같은 남는 위험).
- CLAUDE.md 의 "기준은 `isRisky` 하나뿐" 줄과 위험 경로 확인 명령(`riskyFiles("origin/main", …)`)을 기준 브랜치별로 고친다.

### 5.3 그 밖의 파이프라인 파일

- `.github/workflows/ci.yml`: `push` 대상에 `dev` 추가.
- `.github/dependabot.yml`: `target-branch: dev`.
- `vercel.json` 의 작업 브랜치 미리보기 끔은 그대로. 그 밖의 브랜치 미리보기도 그대로 둔다(DB·키가 없어 해가 없다).
- 시험 서버 표지 커밋과 출시 PR 머리 커밋이 다를 수 있다: `ignore-build.sh` 가 문서·`.github`·`.claude`·`infra`·시험 파일만 바뀐 머지는 다시 빌드하지 않기 때문이다. 세션은 출시 PR 본문에 "시험 서버 = <커밋>, 그 뒤 바뀐 것은 빌드에 들어가지 않는 파일뿐(목록)"을 적는다. 빌드에 들어가는 파일이 그 뒤에 바뀌었으면 시험 서버가 다시 배포될 때까지 확인을 기다리라고 적는다.
- `scripts/ignore-build.sh`: 미리보기 비교 기준을 `main` 에서 기준 브랜치로 — `dev` 배포는 보통 `VERCEL_GIT_PREVIOUS_SHA` 가 있어 영향이 작다. 문서만 바뀐 `dev` 머지는 시험 서버를 다시 빌드하지 않아도 된다.
- `.claude/skills/dependabot-pr/SKILL.md`, CLAUDE.md '작업 흐름'(PR 은 `dev` 로, 출시 PR, 배포 확인은 출시 PR 에, 마이그레이션 PR 의 머지 뒤 확인은 시험 서버 `migrate:` + 출시 때 프로덕션 `migrate:`), `docs/status.md`(새 세션은 시작할 때 열린 출시 PR 과 배포 확인이 빠진 출시를 먼저 본다), `.claude/rules/migrations.md`(옛 코드와 새 DB 판정은 그대로 PR 마다, 출시 PR 은 담긴 마이그레이션 목록), 롤백 금지선의 기준(출시 머지 커밋).

## 6. Terraform

루트를 셋으로 나눈다(Claude 판단: 상태를 나눠 한쪽 plan 이 다른 쪽을 바꾸지 못하게, 이슈 ③ 에서 루트마다 권한을 따로 줄 수 있게). 상태는 같은 GCS 버킷, prefix 만 다르게. 모두 CI 의 `fmt`·`init -backend=false`·`validate` 에 더한다. 적용은 운영자가 Cloud Shell 에서(이슈 ③ 전까지), 세션은 plan 요약(동작·주소)만 본다.

### 6.1 `infra/` (프로덕션 GCP, 기존) — 한 곳만

- 접속기록 싱크(`access-log`, 400일 잠금) 필터에서 시험 서비스 계정·시험 DB 사용자를 뺀다. 지금은 앱 계정만 빼서, 그대로 두면 시험 계정이 콜드 스타트마다 붙는 기록(IAM 로그인, `postgres.log` 접속 줄)이 지울 수 없는 버킷에 쌓이고 운영자 접속 검토를 가린다. 이름은 고정 규칙(`trip-planner-staging@<프로젝트>.iam.gserviceaccount.com`)이라 문자열로 적는다. **시험 루트보다 먼저** 적용한다. WIF 토큰 교환은 같은 풀이라 이미 빠진다.

### 6.2 `infra/staging/` (새)

- provider: `hashicorp/google`(DB 프로젝트, 그리고 별칭 `google.maps` = 지도 프로젝트), `vercel/vercel`.
- GCP DB 프로젝트(인스턴스·WIF 풀은 id 로 가리키기만):
  - `google_sql_database` `trip_planner_staging`.
  - 서비스 계정 `trip-planner-staging`, 역할 `cloudsql.client`·`cloudsql.instanceUser`.
  - IAM DB 사용자(서비스 계정형).
  - WIF 풀 `vercel` 에 새 provider `vercel-staging`: 조건 `assertion.sub == 'owner:<팀>:project:<프로젝트>:environment:staging'`. 프로덕션 provider 는 그대로. 사용자 지정 환경 토큰의 `sub` 마지막 칸이 이름인지 id 인지는 첫 배포에서 확인(틀리면 빌드가 `migrate:` 의 DB 연결 실패로 멈추고 프로덕션 영향 없음).
  - 서비스 계정에 `workloadIdentityUser`(그 subject 만).
- GCP 지도 프로젝트(`google.maps`): **시험 브라우저 키**(`google_apikeys_key`, 허용 주소 = 시험 주소 하나, Maps JavaScript·Places (New)). 브라우저 키는 브라우저로 나가는 공개 값이라 상태에 있어도 된다(Claude 해석). 지도 키와 회원 DB 를 다른 프로젝트에 둔 분리(2026-12-03)는 자원 위치의 분리라 그대로 지켜진다.
- Vercel(기존 프로젝트는 id 로 가리키기만):
  - `vercel_custom_environment` `staging`, `branch_tracking = { type = "equals", pattern = "dev" }`.
  - `vercel_project_domain` 고정 주소(예: `trip-planner-staging.vercel.app`, 비어 있는 이름은 적용 때), `custom_environment_id`. (2026-12-22 Terraform 관리에서 뺌, `infra/README.md` '시험 주소')
  - 환경 변수(`custom_environment_ids` = staging 만):
    - 비밀 아님(`sensitive = false`): `DB_CONNECTION=cloudsql`, `CLOUD_SQL_INSTANCE`, `CLOUD_SQL_DATABASE=trip_planner_staging`, `CLOUD_SQL_IAM_USER`, `GCP_WIF_AUDIENCE`(새 provider), `GCP_SERVICE_ACCOUNT_EMAIL`, `KAKAO_MAPS_DEV=1`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`(위 시험 키), `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
    - 비밀(`sensitive = true`, `value_wo` + `value_wo_version`, 적용 때 ephemeral 변수로 입력): `BETTER_AUTH_SECRET`(시험 전용 — ephemeral `random_password`), `STAGING_LOGIN_PASSWORD`(운영자가 정해 비밀번호 관리자에), `GOOGLE_MAPS_SERVER_KEY`(시험 서버 키, 아래), `KAKAO_REST_API_KEY`, `NAVER_SEARCH_CLIENT_ID`·`SECRET`, `DATA_GO_KR_SERVICE_KEY`(프로덕션과 같은 값).
    - 주지 않는 것: `GOOGLE_CLIENT_ID`·`SECRET`, `OPERATOR_EMAIL`, `STATS_API_KEY`, `CRON_SECRET`, `MEMBER_ACCESS_BUCKET`.

### 6.3 `infra/github/` (새, `integrations/github`)

- `github_repository`(가져오기): `allow_merge_commit = true`. 그 밖의 값은 지금 그대로(가져온 뒤 plan 에서 다른 칸이 바뀌지 않는지 확인).
- `github_repository_ruleset` `main`(가져오기) — **조건을 `~DEFAULT_BRANCH` 에서 `refs/heads/main` 으로 바꾼다.** 지금 규칙은 "기본 브랜치"에 걸려 있어 기본 브랜치를 `dev` 로 바꾸는 순간 `main` 의 보호가 `dev` 로 옮겨 간다(검토에서 찾음). 같은 apply 안에서 규칙 조건을 먼저 바꾸고(`depends_on`) 기본 브랜치를 바꾼다. 내용: 삭제·강제 push 금지, PR 필수, 필수 검사 `check`·`human-gate`, 병합 방법 merge 만.
- `github_repository_ruleset` `dev`(새): 삭제·강제 push 금지, PR 필수, 필수 검사 `check`·`human-gate`, 병합 방법 squash·merge.
- `github_branch` `dev`(`main` 에서), `github_branch_default` = `dev`.
- `github_issue_label` `human-approved`(가져오기).
- 적용 토큰: 이 저장소만, 짧은 만료 fine-grained 토큰(Administration·Contents·Issues 쓰기). 코드 저장소 설정이라 권한 기록 대상이 아니다(`docs/access-rights.md` 기준).

### 6.4 Terraform 밖 (사람이 콘솔에서만 할 수 있는 것)

| 할 일 | 왜 콘솔인가 |
|---|---|
| 카카오 디벨로퍼스: JS SDK 도메인에 시험 주소 | provider·API 없음 |
| 지도 프로젝트: **시험 서버 키**(Routes·Places (New)·Geocoding) | Terraform 으로 만들면 키 값(`key_string`)이 상태에 남는다. 따로 두는 이유: 리뷰 전 코드의 잘못된 반복 호출을 그 키만 지워 끊으려고 |
| Cloud SQL Studio: DB 권한 SQL(§7) | 소유자 바꾸기에 `postgres` 가 필요하고 그 비밀번호는 아무도 모르게 버려 둔다 |
| 적용용 토큰 만들기·지우기(Vercel, GitHub) | 토큰은 사람이 만든다 |
| 비밀 값 입력(적용 때) | 값 자체 |
| 클라우드 세션 환경: 시험 주소 허용, 네트워크 시크릿(§8) | claude.ai 설정 |
| Vercel 'Protection Bypass for Automation' 만들기(보호가 시험 주소를 막을 때만) | Terraform 자원은 있지만 값이 상태에 남는다 |
| Vercel 오류 알림 모니터가 production 만 거르는지 확인 | provider 자원 확인 전(이슈 ② 에서 다시 봄) |

## 7. DB 권한 SQL (Studio, 처음 한 번)

프로덕션 루트의 'DB 초기 설정' 과 같은 `postgres` 무작위 비밀번호 재설정 절차로.
1. 바꾸기 전 권한(`\l` 의 접근 권한 칸)을 남긴다.
2. `trip_planner_staging` 과 그 `public` 스키마의 소유자를 시험 사용자로.
3. **Postgres 는 기본으로 PUBLIC 에 모든 DB 의 CONNECT 를 준다.** 접속을 지켜야 할 역할 — 운영자 IAM 사용자(앱 역할 멤버라 물려받기도 하지만 명시), `cloudsqlsuperuser`(`postgres` 가 속함, 설정·복원 절차에 쓰임) — 에 `GRANT CONNECT ON DATABASE trip_planner` 를 **먼저** 주고(`postgres` 는 소유자가 아니므로 앱 역할 멤버로 잠깐 들어가서 한다 — 아니면 경고만 내고 아무것도 하지 않는다)(Cloud SQL 의 `cloudsqladmin` 은 진짜 superuser 라 영향 없음, 세션 읽기 전용 계정은 DB 로그인 권한이 없음), 그다음 `REVOKE CONNECT ON DATABASE trip_planner FROM PUBLIC`(앱 사용자는 소유자라 그대로). 순서를 틀리면 운영자 접속이 잠깐 끊긴다. 되돌리기: `GRANT CONNECT ON DATABASE trip_planner TO PUBLIC`. `trip_planner_staging` 도 PUBLIC CONNECT 를 거둔다(대칭).
4. 시험 사용자: `ALTER ROLE … CONNECTION LIMIT 5`, `SET statement_timeout = '15s'` — 같은 `db-f1-micro`(연결 약 25개)라 리뷰 전 시험 코드가 연결을 새거나 긴 쿼리를 돌려 프로덕션을 멈추지 않게. `pgaudit.log` 는 두지 않는다(회원 데이터 없음).
5. 확인: 시험 사용자로 `trip_planner` 접속이 거부되는지(방법은 만드는 사람이 README 에), 운영자 접속이 되는지.
- 남는 것(받아들임): 시험 사용자도 역할 이름(운영자 이메일 포함)·DB 이름 목록은 본다(카탈로그). 회원 데이터는 아니다.

## 8. 앱 코드

### 8.1 시험 서버 판단

- `src/lib/staging.ts`(새, `RISKY_FILES` 에 더함): `isStaging(env)` = `VERCEL_ENV === "preview" && VERCEL_TARGET_ENV === "staging"`(사용자 지정 환경은 preview 종류, Vercel 시스템 변수 문서). 앱·마이그레이션 스크립트가 함께 쓴다(server-only 없이, Node 타입 지우기로 import).
- 프로덕션만 하는 일(마이그레이션, 회원 접속기록, 처리방침 표지 판단, DB 설정 검사)은 시험 서버에서 저절로 꺼진다. 날짜로 켜지는 처리방침 기능(네이버, 문의)은 프로덕션과 같은 날 켜진다.
- 꺼 둔 기능은 시험 서버 환경 변수 `<이름>_DEV=1`(지금 `KAKAO_MAPS_DEV`, 프로덕션에서는 무시)로 켠다. 앞으로 꺼 둔 채 머지하는 기능도 같은 모양으로 만들고 `infra/staging/` 에 값을 더한다 — `.claude/rules/privacy-policy.md` 에 한 줄.

### 8.2 마이그레이션·시험 계정 (빌드)

- `vercel-build` 는 그대로. 빌드 명령을 바꾸지 않는다.
- `resolveMigrationTarget(env, "deploy")`: `isStaging(env)` 이면 시험 대상(`label: "시험 서버"`). 조건: `DB_CONNECTION=cloudsql` 이고 `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝나야(아니면 빌드를 멈춤 — DB 권한(§7) 다음의 두 번째 줄). 그 밖의 preview·development 는 지금처럼 건너뜀. 프로덕션 경로는 한 글자도 바꾸지 않고 시험으로 고정한다.
- 시험 대상일 때 `migrate.mjs`: 적용 기록이 저장소 목록과 **어긋나면**(저장소에 없는 해시, `skipped`) `drizzle`·`public` 을 비우고 처음부터 적용, 빌드 로그 `migrate: 시험 DB 를 비우고 다시 만듦(이유)`. `dev` 는 머지된 순서로만 쌓이니 드물다(급한 수정 되합치기 순서가 꼬일 때 등). 이어서 시험 계정 A·B(id `staging-test-a`·`-b`, `staging-a@example.invalid`, 이름 `시험 A`·`시험 B`)를 있으면 그대로 두고 넣는다. 같은 잠금·트랜잭션 안에서.

### 8.3 시험 계정 로그인

- `POST /api/auth/staging-login`(위험 경로 `src/app/api/auth/`). 비밀번호는 본문 또는 머리글 `x-staging-login-key`(세션 확인용, §10), 계정 `a`/`b`.
- **모두** 만족할 때만 동작, 아니면 404: `isStaging`(따라서 프로덕션 아님), `STAGING_LOGIN_PASSWORD` 32자 이상, `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝남.
- 상수 시간 비교(`stats-guard.ts` 방식). 틀리면 401·한국어 문구, 비밀번호를 로그에 남기지 않는다. 32자 무작위(약 190비트)라 시도 횟수 제한 없이도 맞힐 수 없다 — Vercel 로그인 보호가 시험 주소를 막지 않아도 안전하게(프로젝트 값 `all_except_custom_domains` 가 프로젝트에 붙인 주소를 막는지는 첫 배포에서 비로그인 브라우저로 확인해 README 에).
- 맞으면 `staging-test-` 로 시작하는 두 계정의 Better Auth 세션을 만들고 쿠키를 심는다(방법은 만드는 사람이 Better Auth 문서로). IP·User-Agent 는 지금 훅대로 비운다.
- 첫 화면은 서버에서 `isStaging` 이면 Google 버튼 대신 §4 양식(말단 클라이언트 컴포넌트). Google 키를 주지 않아 Better Auth 의 Google 주소를 직접 불러도 Google 이 거절한다. 운영자 화면은 `OPERATOR_EMAIL` 이 없어 404.

## 9. 순서 (이 PR 이 새 흐름을 처음 지나간다)

1. 세션: 코드·Terraform·문서를 이 PR(지금 기준 `main`)에 올리고 단위 시험·로컬 확인·`/code-review`·`/security-review`.
2. 사용자(Cloud Shell, PR 브랜치에서): `infra/`(접속기록 필터만 바뀌는지 plan 요약 확인) → `infra/staging/` → `infra/github/`(가져오기 뒤 plan "바뀜 0" 확인, 그다음 바꾸는 apply). 지도 프로젝트에서 시험 서버 키를 먼저 만든다. 각 plan 요약을 세션이 본다.
3. 사용자: Studio 에서 §7 SQL, 카카오 JS 도메인, 세션 환경 설정.
4. 세션: 이 PR 의 기준을 `dev` 로 바꾼다 → `dev` 의 게이트는 통제면을 보므로 `human-approved` 필요(사용자가 코드·Terraform 을 보고 붙임) → `dev` 머지 → 시험 서버 배포. READY·`migrate:`·시험 계정 로그인·카카오 지도·비로그인으로 Vercel 보호 확인. 문제는 `dev` 로 고침 PR.
5. 세션: 첫 출시 PR(`dev`→`main`). 사용자: 휴대폰으로 시험 서버를 써 보고 `human-approved` → 머지 → 프로덕션. 세션: 배포 확인 댓글.

`docs/access-rights.md` 줄은 이 PR 에 넣고 적용 날짜는 3 뒤에 채운다.

## 10. 세션이 시험 서버를 여는 길

세션 네트워크는 `*.vercel.app` 을 막고 프로덕션 도메인만 연다. §9-4 의 확인을 하려면 사용자가 클라우드 환경 설정에서: ① 시험 주소를 허용 호스트에 ② 같은 호스트의 네트워크 시크릿으로 `x-staging-login-key`(시험 비밀번호 — 세션은 값을 보지 않는다) ③ Vercel 보호가 시험 주소를 막으면 `x-vercel-protection-bypass` 도. 한 호스트에 머리글 둘이 되는지는 그때 본다(안 되면 사용자에게 묻는다). 회원 데이터가 없어 권한 기록 대상이 아니다.

## 11. 권한 기록·처리방침·비용

- `docs/access-rights.md`: 시험 서비스 계정이 프로덕션 인스턴스에 접속(DB 는 `trip_planner_staging` 만, `trip_planner` CONNECT 회수, 연결·시간 제한). 운영자 접속을 명시 GRANT 로. 접속기록 필터에서 시험 계정 제외. 적용용 Vercel 토큰(팀 전체 — 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠, 적용 때만). "지금 권한" 표와 "변경 내역".
- `docs/production-access.md`: 시험 서버 줄.
- 처리방침: 시험 서버에는 시험 계정만 있어 회원 데이터가 없으므로 고치지 않는다(Claude 해석).
- 비용·한도: Vercel 은 `dev` 머지마다 빌드 1회(Pro). Cloud SQL 은 같은 인스턴스, 저장 공간 조금, 백업에 시험 DB 포함(무시할 크기). 무료량은 프로덕션과 나눠 쓴다(카카오 키워드 하루 100,000·대중교통 1,000·JS SDK 300,000, Google 지도 로드 하루 300 — 프로젝트 단위). 카카오 REST 키는 시험용을 따로 만들 수 없어(무료량이 첫 앱에만) 리뷰 전 코드의 잘못이 그날 프로덕션 카카오 무료량을 다 쓸 수 있다(요금 없음, 실패만 — 받아들임. 나오면 시험 환경 변수에서 키를 뺀다).
- Vercel 예약 작업: 시험 서버에서 돌더라도 `CRON_SECRET` 이 없어 정리 주소가 404.

## 12. 위험 경로와 확인

위험 경로: `src/lib/db-target.ts`, `scripts/migrate.mjs`, `src/app/api/auth/staging-login/`, `infra/**`, `.github/**`, `CLAUDE.md`, `.claude/**`, `.env.example`.

확인(만드는 사람):
- 단위 시험: `isStaging` 표, `resolveMigrationTarget` 의 프로덕션·시험·preview·dev, 어긋남 판정, 로그인 404 조건 하나하나(프로덕션 env 로 부르면 404), `human-gate` 의 기준별 판정(main 늘 필요·머리 커밋 묶기·봇 라벨 무시, dev 통제면만).
- 로컬: `VERCEL_ENV=preview VERCEL_TARGET_ENV=staging` 과 로컬 Postgres 로 로그인·마이그레이션 리셋.
- Terraform: `fmt`·`validate`(CI), 적용 때 plan 요약.
- `/code-review`, `/security-review`.

## 13. 만드는 사람에게 맡기는 것

- 표지·양식의 모양과 문구.
- Better Auth 로 세션을 만드는 정확한 방법.
- Terraform 파일 나누기·변수 이름·README 문장, 가져오기(import) 블록 모양.
- 고정 주소 이름.
- (#299·#300 은 만들었다.)

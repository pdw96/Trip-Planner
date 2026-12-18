# 시험 서버(스테이징) 설계 — #292

2026-12-18. 사용자와 브레인스토밍으로 정했다. 상태: 사용자 승인 대기. 시험 서버는 이 PR 머지 전에 세운다(§10).

## 1. 왜

- 지금 확인할 수 있는 곳은 두 곳뿐이다. 세션 로컬(`localhost`, 시험 계정)은 사용자가 볼 수 없고, 사용자가 휴대폰으로 볼 수 있는 곳은 프로덕션뿐이다.
- 그래서 꺼 둔 채 머지한 기능(#276)은 처리방침 판이 시행돼 켜진 뒤에야 사용자가 볼 수 있다. 예: #287 카카오는 12/23 0시 전에는 휴대폰에서 볼 수 없었다.
- 원하는 것: 사용자가 휴대폰으로 여는 **고정 주소 하나**에서, 머지하기 전의 PR(꺼 둔 기능은 켠 채)을 써 보고, 확인이 끝난 것만 프로덕션에 낸다.

## 2. 목표·비목표·실패 조건

목표
- 고정 주소 하나(`staging` 환경)에서 세션이 올린 PR 을 사용자가 휴대폰으로 써 본다.
- 꺼 둔 기능(지금은 카카오, `KAKAO_MAPS_DEV=1`)이 시험 서버에서는 처리방침 표지 없이 켜진다.
- 시험 서버의 Vercel·GCP 자원을 Terraform 으로 둔다(사용자 요청 — "이제야말로 IaC"). 비밀 값은 상태 파일에 남기지 않는다.
- 이번 PR 에 함께 싣는 것(사용자 요청):
  - `.claude/rules/maps.md` '카카오' 에 **로컬에서 진짜 카카오 지도 확인하는 법**: 세션 허용 호스트 `t1.kakaocdn.net`·`mts.kakaocdn.net`, `localhost`(http)에서는 SDK 가 http 로 받으려 해서 Playwright `page.route` 로 https 로 바꿔 받아야 함, JS 키는 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 로 dev 서버 명령에만 넣음. 같은 절의 "JS 키가 없어 … 가짜 SDK" 문장과 맞춘다.
  - `docs/status.md` '다음 할 일' 의 "JS 키가 없어 확인하지 못한 것" 줄을 2026-12-18 로컬 확인 결과로 고친다(무엇을 확인했고 무엇이 남았는지 — 휴대폰 카카오맵 앱 열기는 여전히 #117).

비목표
- PR 마다 미리보기 주소(아래 '방식' P안). 작업 브랜치 미리보기(`vercel.json` 의 `claude/*` 끔)는 그대로 둔다.
- Terraform 을 GitHub Actions 에서 적용하기(GitHub Secrets + 승인 버튼). **새 이슈로 나눈다**(사용자 결정 2026-12-18). 이유: GitHub 이 프로덕션을 바꾸는 열쇠를 상시로 갖게 되는 권한 구조 변경이라 따로 설계·승인한다.
- 이미 있는 프로덕션 Vercel 프로젝트 설정·프로덕션 Google 키를 Terraform 으로 가져오기(import). 잘못 가져오면 빌드 명령 등 프로덕션 설정이 바뀐다.
- 로컬 개발의 로그인 방식(세션이 DB 에 시험 계정을 넣는 지금 방식, `browser-check` 스킬)은 바꾸지 않는다.

실패 조건(돌아가도 실패)
- 시험 서버에 진짜 사람 계정이 생길 수 있다(처리방침·접속기록 대상이 된다).
- 시험 계정 로그인이 프로덕션에서 한 번이라도 동작할 수 있다.
- 시험 서버가 프로덕션 데이터베이스(`trip_planner`)를 읽거나 쓸 수 있다.
- 시험 서버 설정 때문에 프로덕션 배포·빌드·마이그레이션이 달라진다.
- 비밀 값이 Terraform 상태 파일·plan·저장소에 남는다.

## 3. 방식 (고른 것과 이유)

| 안 | 내용 | 결과 |
|---|---|---|
| P. PR 마다 미리보기 | 작업 브랜치 미리보기를 켜고 PR 마다 주소·DB | 버림. 지도 키가 바뀌는 주소를 못 받는다: Google 키는 와일드카드를 맨 앞에만 허용해 `*.vercel.app`(모든 Vercel 사이트)로 넓혀야 하고, 카카오 JS SDK 도메인은 `*.vercel.app` 을 받을지 불확실하며 무료량이 첫 앱에만 있어 키를 따로 만들 수 없다. PR 마다 DB 는 Neon 같은 DB 복사 기능이 필요한데 이 앱은 Cloud SQL 이다(Neon 은 12/04 삭제). |
| **H. 고정 시험 주소 하나** | Vercel 사용자 지정 환경 `staging`(Pro 에서 1개, 지금 0개 사용), `staging` 브랜치에 연결. 세션이 써 볼 PR 을 그 브랜치에 올린다 | **고름**. 주소가 하나라 지도 키에 정확히 등록하고 DB 도 하나. 대가: 한 번에 PR 하나만 올라간다(두 세션이면 나중에 올린 쪽). |
| 2. 머지된 main + 꺼 둔 기능 켜기 | main 을 따라가는 시험 서버 | 버림. 써 볼 때 코드가 이미 프로덕션에 있다. |

로그인: Google 대신 **시험 계정 버튼**(사용자 결정). Google OAuth 는 리디렉션 주소를 미리 등록해야 하고, 무엇보다 Google 로그인을 열면 진짜 사람 계정이 생길 수 있다.

DB(사용자 결정 A): **같은 Cloud SQL 인스턴스 안 별도 데이터베이스** `trip_planner_staging` + 시험 전용 서비스 계정. 비용이 거의 없다. 버린 안: 작은 인스턴스 하나 더(매달 비용), 외부 무료 Postgres(업체가 늘고 국외).

IaC: 시험 자원은 Terraform, **별도 루트 `infra/staging/`**(Claude 판단 — 아래 §6). 비밀 값은 쓰기 전용 인자(`value_wo`, Terraform 1.11+)로 넣어 상태 파일·plan 에 남기지 않는다.

## 4. 사용자가 겪는 흐름

1. 세션이 PR 을 만들고 화면이나 꺼 둔 기능이 바뀌었으면(또는 사용자가 원하면) 작업 브랜치를 `staging` 브랜치에 덮어 올린다(force push).
2. Vercel 이 `staging` 환경으로 빌드한다. 빌드가 시험 DB 에 마이그레이션을 적용하고(어긋나면 비우고 새로) 시험 계정 A·B 를 넣는다.
3. 세션이 배포 READY 를 Vercel MCP 로 확인하고 사용자에게 "PR #N 을 시험 서버에 올렸어요. 이것을 눌러 보세요 …"와 주소를 알린다(PR 본문에도 한 줄).
4. 사용자는 휴대폰에서 고정 주소를 연다 → Vercel 로그인(한 번, 브라우저가 기억) → 첫 화면의 "시험 계정으로 들어가기"에 시험 비밀번호를 한 번 넣고 A 또는 B 를 고른다 → 써 본다.
5. 확인이 끝나면 지금 흐름대로 리뷰·머지한다. `staging` 브랜치는 다음 PR 이 올 때까지 그대로 둔다.

첫 화면(시험 서버에서만):

```
 Trip Planner  [시험 서버]
 ┌──────────────────────────┐
 │ 시험 비밀번호 [________] │
 │ ( 시험 계정 A 로 들어가기 ) │
 │ ( 시험 계정 B 로 들어가기 ) │
 └──────────────────────────┘
 이 서버는 시험용입니다. 데이터는 예고 없이 지워집니다.
```

Google 로그인 버튼은 시험 서버에서 그리지 않는다. 시험 서버의 모든 화면 위에 작은 "시험 서버" 표지를 둔다(프로덕션과 헷갈리지 않게 — Claude 판단, 모양은 만드는 사람이 정한다).

## 5. 앱 코드

### 5.1 시험 서버 판단 하나

- `src/lib/staging.ts`(새 파일, `human-gate` 의 `RISKY_FILES` 에 더함): `isStaging(env)` = `env.VERCEL_ENV === "preview" && env.VERCEL_TARGET_ENV === "staging"`. 사용자 지정 환경은 Vercel 에서 preview 종류라 `VERCEL_ENV=preview`, `VERCEL_TARGET_ENV=<환경 이름>` 이다(Vercel 시스템 환경 변수 문서). 이 판단을 앱·마이그레이션 스크립트가 함께 쓴다(스크립트가 Node 타입 지우기로 직접 import 하므로 `db-target.ts` 처럼 server-only 를 쓰지 않는다).
- 프로덕션(`VERCEL_ENV=production`)이 지금 하는 일(마이그레이션, 회원 접속기록, 처리방침 표지 판단, DB 설정 검사)은 시험 서버에서 저절로 꺼진다. 코드를 고치지 않는다.
- 꺼 둔 기능: 시험 서버 환경 변수 `KAKAO_MAPS_DEV=1`. `kakaoMapsEnabledFor` 는 프로덕션이 아니면 이 값을 보므로 고치지 않는다. 앞으로 꺼 둔 채 머지하는 기능도 같은 모양(`<이름>_DEV`, 프로덕션에서는 무시)으로 만들고 `infra/staging/` 에 그 값을 더한다 — `docs/status.md`·`.claude/rules/privacy-policy.md` 의 꺼 둔 기능 규칙에 한 줄.

### 5.2 마이그레이션·시험 계정 (빌드)

- `vercel-build` 는 그대로(`scripts/migrate.mjs --deploy && next build`). 빌드 명령을 바꾸지 않는다.
- `resolveMigrationTarget(env, "deploy")`: 지금은 프로덕션이 아니면 건너뛴다. `isStaging(env)` 이면 **시험 대상**을 돌려준다(`kind: "apply"`, label `시험 서버`, `staging: true`). 조건:
  - `DB_CONNECTION=cloudsql` 이고 `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝나야 한다. 아니면 빌드를 멈춘다(프로덕션 DB 이름을 실수로 넣는 것을 막는 두 번째 줄 — 첫 줄은 §6 의 DB 권한).
  - 그 밖의 preview·development 는 지금처럼 건너뛴다.
- 시험 대상일 때 `migrate.mjs` 는:
  1. 적용 기록이 저장소의 마이그레이션 목록과 **어긋나면**(적용 기록 중 저장소에 없는 해시가 있거나 `planMigrations` 의 `skipped` 가 있으면) `drizzle`·`public` 스키마를 비우고 처음부터 적용한다(`db-reset-dev.mjs` 와 같은 일). 어긋나지 않으면 남은 것만 적용한다. 빌드 로그에 `migrate: 시험 DB 를 비우고 다시 만듦(이유)` 한 줄.
  2. 시험 계정 A·B 를 넣는다(있으면 그대로): id `staging-test-a`·`staging-test-b`, 이메일 `staging-a@example.invalid`·`staging-b@example.invalid`, 이름 `시험 A`·`시험 B`. 같은 트랜잭션·잠금 안에서.
- 프로덕션 경로(`kind: "apply"`, label `프로덕션`)의 동작은 한 글자도 바뀌지 않는다. 시험 경로는 프로덕션 경로와 분기를 나눠 시험(`db-target.test.mjs`)으로 둘 다 고정한다.

### 5.3 시험 계정 로그인

- Route Handler `POST /api/auth/staging-login`(위험 경로 `src/app/api/auth/` 아래). 본문: 비밀번호, 계정(`a`/`b`).
- 아래를 **모두** 만족할 때만 동작하고, 하나라도 아니면 404(엔드포인트가 없는 것처럼):
  1. `isStaging(process.env)`(따라서 `VERCEL_ENV !== "production"`).
  2. `STAGING_LOGIN_PASSWORD` 가 32자 이상.
  3. `CLOUD_SQL_DATABASE` 가 `_staging` 으로 끝남.
- 비밀번호는 상수 시간으로 비교(`stats-guard.ts` 와 같은 방식). 틀리면 401 과 한국어 문구, `logServerError` 없이(비밀번호를 로그에 남기지 않는다).
- 바깥 문은 Vercel 로그인 보호다(Claude 판단, 지금 설정 그대로). 프로젝트 설정이 Standard Protection(`all_except_custom_domains`)이라 프로덕션이 아닌 환경에 붙인 `*.vercel.app` 주소는 Vercel 로그인을 거친다 — 만드는 사람이 첫 배포에서 비로그인 브라우저로 열어 확인하고 README 에 적는다. 프로젝트 값 `all_except_custom_domains` 는 이름 그대로면 프로젝트에 붙인 주소(시험 고정 주소 포함)를 막지 않을 수도 있다 — 확인 전. 그래서 **바깥 문 없이도 안전해야 한다**: 시험 비밀번호는 32자 이상 무작위(약 190비트)라 시도 횟수 제한 없이도 맞힐 수 없다. 보호가 걸리지 않으면 사용자의 Vercel 로그인 단계만 빠진다. 보호 설정은 프로젝트 전체라 이 PR 은 바꾸지 않는다.
- 맞으면 그 시험 계정(id 가 `staging-test-` 로 시작하는 두 계정만)의 Better Auth 세션을 만들고 세션 쿠키를 심는다. 방법(Better Auth 의 내부 어댑터로 세션 만들기 + 서명 쿠키)은 만드는 사람이 Better Auth 문서로 정한다. 만든 세션의 IP·User-Agent 는 지금 훅대로 비운다.
- 첫 화면(`src/app/(tabs)/page.tsx` 의 비로그인 화면)은 서버에서 `isStaging` 이면 Google 버튼 대신 §4 의 양식을 그린다. 양식은 말단 클라이언트 컴포넌트.
- 시험 서버에는 `GOOGLE_CLIENT_ID`·`GOOGLE_CLIENT_SECRET` 을 주지 않는다. 누가 Better Auth 의 Google 로그인 주소를 직접 불러도 Google 이 거절한다 — 진짜 계정이 생길 길이 없다.
- 운영자 화면은 `OPERATOR_EMAIL` 을 주지 않아 시험 서버에서 404 다.

## 6. 인프라 (`infra/staging/`, Terraform)

별도 루트로 두는 이유(Claude 판단): 시험 자원의 plan·apply 가 프로덕션 자원(인스턴스·접속기록 버킷·IAM)을 바꿀 수 없게 상태를 나눈다. 2단계(GitHub Actions)에서 GitHub 에 시험 루트 권한만 줄 수 있는 모양이기도 하다. 프로덕션 루트 `infra/` 는 이번에 고치지 않는다.

- provider: `hashicorp/google`(프로덕션 루트와 같은 판), `vercel/vercel`, `hashicorp/random`(필요하면). `.terraform.lock.hcl` 커밋. CI 의 `terraform fmt`·`init -backend=false`·`validate` 를 `infra/staging` 에도 돌린다(`.github/workflows/ci.yml`).
- 상태: 같은 GCS 버킷, 다른 prefix(`backend.hcl.example` 에 예시).
- GCP(인스턴스·풀은 data 또는 변수로 가리키기만 한다):
  - `google_sql_database` `trip_planner_staging`.
  - 서비스 계정 `trip-planner-staging`, 프로젝트 역할 `cloudsql.client`·`cloudsql.instanceUser`(인스턴스 접속까지. 어느 DB 에 들어갈지는 아래 DB 권한이 정한다).
  - IAM DB 사용자(서비스 계정형).
  - 같은 Workload Identity 풀(`vercel`)에 **새 provider** `vercel-staging`: 조건 `assertion.sub == 'owner:<팀>:project:<프로젝트>:environment:staging'`. 프로덕션 provider 는 건드리지 않는다. 사용자 지정 환경 토큰의 `sub` 마지막 칸이 환경 이름인지 id 인지는 **만드는 사람이 첫 배포에서 확인**한다(문서에 예시가 없다). 틀리면 빌드가 DB 연결 실패(`migrate:` 줄의 code)로 멈추고 프로덕션에는 영향이 없다.
  - 서비스 계정에 `workloadIdentityUser`(그 subject 만).
- **프로덕션 루트 `infra/logging.tf` 한 곳은 고친다**(검토에서 찾음): 운영자 접속기록 싱크(`access-log`, 400일 잠금)는 앱 서비스 계정의 IAM 로그인·`postgres.log` 접속 줄만 뺀다. 그대로 두면 시험 서비스 계정이 콜드 스타트마다 붙는 기록이 잠근 버킷에 쌓인다(지울 수 없고 운영자 접속 검토 `docs/access-log-review.md` 를 가린다). 시험 서비스 계정·DB 사용자도 같은 이유(사람 접속이 아님, 회원 DB 에 못 들어감)로 뺀다. 이 필터는 프로덕션 루트에 있어 시험 루트보다 **먼저** 적용한다. 이름은 고정 규칙(`trip-planner-staging@<프로젝트>.iam.gserviceaccount.com`)이라 프로덕션 루트가 시험 루트를 참조하지 않고 문자열로 적는다. WIF 토큰 교환은 같은 풀이라 이미 빠진다.
- Vercel(이미 있는 프로젝트는 id 로 가리키기만, `vercel_project` 자원으로 가져오지 않음):
  - `vercel_custom_environment` `staging`, `branch_tracking = { type = "equals", pattern = "staging" }`.
  - `vercel_project_domain` 고정 주소(예: `trip-planner-staging.vercel.app` — 쓸 수 있는 이름은 적용 때 정한다), `custom_environment_id`.
  - 환경 변수(`custom_environment_ids` = staging 만):
    - 비밀 아님(`sensitive = false`, 값이 상태에 있어도 됨): `DB_CONNECTION=cloudsql`, `CLOUD_SQL_INSTANCE`, `CLOUD_SQL_DATABASE=trip_planner_staging`, `CLOUD_SQL_IAM_USER`, `GCP_WIF_AUDIENCE`(새 provider), `GCP_SERVICE_ACCOUNT_EMAIL`, `KAKAO_MAPS_DEV=1`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`(시험 키, 아래), `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
    - 비밀(`sensitive = true`, `value_wo` + `value_wo_version`, 값은 적용 때 ephemeral 변수 `TF_VAR_…` 로 입력): `BETTER_AUTH_SECRET`(시험 전용 새 값 — ephemeral `random_password` 로 만들어도 된다), `STAGING_LOGIN_PASSWORD`(운영자가 정해 비밀번호 관리자에 둔다), `KAKAO_REST_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`, `NAVER_SEARCH_CLIENT_ID`·`SECRET`, `DATA_GO_KR_SERVICE_KEY`(프로덕션과 같은 값 — 무료량을 나눠 쓴다).
    - 주지 않는 것: `GOOGLE_CLIENT_ID`·`SECRET`, `OPERATOR_EMAIL`, `STATS_API_KEY`, `CRON_SECRET`, `MEMBER_ACCESS_BUCKET`.
- Google 지도 키: 지도 키·지도 ID·Google 로그인은 **DB 와 다른 GCP 프로젝트**에 있다(2026-12-03 결정, `2026-12-02-access-log-seoul-db-design.md` §범위 — 지도 키와 회원 DB 를 떼어 두려고). 시험 루트가 그 프로젝트를 다루면 그 분리가 깨지므로 Terraform 으로 만들지 않는다. 운영자가 지도 프로젝트 콘솔에서 **시험 전용 키 둘**을 만든다: 브라우저 키(허용 주소 = 시험 주소 하나, Maps JavaScript·Places (New)), 서버 키(Routes·Places (New)·Geocoding). 서버 키를 따로 두는 이유(검토에서 찾음): 시험 서버는 리뷰 전 코드를 돌리므로, 잘못된 반복 호출이 생기면 그 키만 지워 끊을 수 있게. 할당량·요금은 프로젝트 단위라 나눠 쓴다. 값은 브라우저 키(공개)는 Terraform 변수로, 서버 키는 쓰기 전용으로 넣는다.
- Terraform 밖(콘솔, `infra/README.md` 에 절차):
  - 카카오 앱의 JavaScript SDK 도메인에 시험 주소 등록(provider 없음).
  - Cloud SQL Studio 에서 `postgres` 로 DB 권한 SQL(아래).
  - Vercel API 토큰: 적용할 때만 쓰는 짧은 만료 토큰을 만들어 `VERCEL_API_TOKEN` 으로 넣고, 적용 뒤 지운다.

DB 권한 SQL(초기 한 번, 프로덕션 루트의 'DB 초기 설정' 과 같은 `postgres` 무작위 비밀번호 재설정 절차):
- `trip_planner_staging` 의 소유자·`public` 스키마 소유자를 시험 사용자로.
- **Postgres 는 기본으로 PUBLIC 에 모든 DB 의 CONNECT 를 준다.** `REVOKE CONNECT ON DATABASE trip_planner FROM PUBLIC` 하고, 앱 사용자(소유자라 이미 가능)·운영자 IAM 사용자에게는 `GRANT CONNECT` 를 명시한다. `postgres` DB 도 같게. 확인: 시험 사용자로 `trip_planner` 접속이 거부되는지 Studio 에서(운영자가 할 수 있는 방법은 만드는 사람이 README 에 적는다). 순서를 틀리면 운영자 접속이 잠깐 끊긴다 — GRANT 를 먼저.
- 시험 사용자에게 `pgaudit.log` 는 두지 않는다(회원 데이터 없음).
- 같은 인스턴스(`db-f1-micro`, 공유 코어, 연결 약 25개)라 시험 코드의 잘못(연결 새기, 긴 쿼리)이 프로덕션을 멈출 수 있다(검토에서 찾음). 시험 사용자에게 `ALTER ROLE … CONNECTION LIMIT 5`, `SET statement_timeout = '15s'` 를 건다.
- `trip_planner_staging` 도 새 DB 기본값으로 PUBLIC 에 CONNECT 가 열린다. 프로덕션 앱이 붙을 이유가 없으니 같은 방식으로 거둔다(대칭, 필수는 아님).
- 남는 것(받아들임): 시험 사용자도 인스턴스의 역할 이름(운영자 이메일 포함)·DB 이름 목록은 본다(Postgres 카탈로그). 회원 데이터는 아니다.

## 7. 세션이 `staging` 브랜치에 올리기

- CLAUDE.md 'Git' 규칙상 세션은 정해진 작업 브랜치 밖으로 push 하지 않는다. 이 설계로 **`staging` 브랜치에 작업 브랜치를 덮어 올리는 것(force push)을 상시 허락**한다(사용자 승인 대상). `main` 금지는 그대로.
- 세션의 git 프록시가 작업 브랜치 밖 push 를 기술적으로 막을 수 있다(확인 전). 구현 첫 단계에서 확인한다(사용자 지정 환경을 만든 뒤 — 그 전에 `staging` 브랜치를 만들면 보통 미리보기가 하나 생긴다). 막히면 GitHub API 로 브랜치 머리를 옮긴다(`gh api -X PATCH repos/<저장소>/git/refs/heads/staging -f sha=<커밋> -F force=true`, 없으면 `POST …/git/refs`). 둘 다 막히면 멈추고 사용자에게 묻는다(라벨로 도는 Action 같은 새 장치는 위험 경로라 따로 설계).
- 절차는 스킬 `.claude/skills/staging/SKILL.md`(새): 올리기 전 다른 세션이 올린 PR 이 있는지(`staging` 머리 커밋이 어느 PR 인지) 보고 덮어쓸 때 사용자에게 알림 → `git push --force origin HEAD:staging` → Vercel MCP 로 `staging` 환경 배포 READY·빌드 로그의 `migrate:` 줄 확인 → 사용자에게 주소와 써 볼 것.
- `vercel.json` 은 고치지 않는다(`staging` 은 끈 목록에 없다). `scripts/ignore-build.sh` 는 문서만 바뀐 올리기를 건너뛴다 — 그래도 되는지(시험 DB 리셋이 필요 없는 경우) 만드는 사람이 본다.
- GitHub 에서 `staging` 브랜치는 보호하지 않는다(덮어쓰는 브랜치). 저장소 루울셋은 기본 브랜치(main)에만 걸려 있어(2026-12-18 확인) force push 를 막지 않는다.
- **세션이 시험 서버를 열 길**(검토에서 찾음): 세션 네트워크는 `*.vercel.app` 을 막고 프로덕션 도메인만 연다. 세션이 §10-5 의 확인(브라우저로 시험 계정 로그인·카카오 지도)을 하려면 사용자가 클라우드 환경 설정에서 ① 시험 주소를 허용 호스트에 더하고 ② Vercel 보호가 걸려 있으면 'Protection Bypass for Automation' 값을 그 호스트의 네트워크 시크릿(`x-vercel-protection-bypass` 머리글)으로 넣는다. 시험 비밀번호는 세션에 주지 않는다 — 로그인 Route Handler 가 비밀번호를 머리글 `x-staging-login-key` 로도 받게 해, 사용자가 같은 호스트의 네트워크 시크릿으로 넣는다(한 호스트에 머리글 둘을 넣을 수 있는지는 구현 첫 단계에서 본다. 안 되면 사용자에게 묻는다). 시험 서버에는 회원 데이터가 없어 권한 기록 대상이 아니다.

## 8. 권한 기록·처리방침

- `docs/access-rights.md`: 시험 서비스 계정이 **프로덕션 인스턴스에 접속**할 수 있게 된다(DB 는 `trip_planner_staging` 만, `trip_planner` CONNECT 회수). 운영자 접속 권한을 명시 GRANT 로 바꾼다. 적용용 Vercel API 토큰(팀 전체 — 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠, 적용 때만). 같은 PR 에 "지금 권한" 표·"변경 내역" 줄.
- 접속기록 싱크 필터 변경(시험 서비스 계정 제외)도 같은 표에 적는다 — 무엇이 기록에서 빠지는지가 바뀌기 때문이다.
- `docs/production-access.md`: 시험 서버 줄(회원 데이터 없음, 같은 인스턴스, 막는 장치).
- 처리방침: 시험 서버에는 시험 계정만 있고 회원 데이터가 없어 고치지 않는다(Claude 해석). 시험 서버가 지도·장소 API 에 보내는 것은 운영자가 친 검색어뿐이다.

## 9. 비용·한도

- Vercel: `staging` 에 올릴 때마다 빌드 1회(Pro, 하루 배포 한도 6000). 시험 서버 함수 실행은 사용자 한 명 분량.
- Cloud SQL: 같은 인스턴스(`db-f1-micro`), 저장 공간 조금. 연결 수가 늘어난다(함수당 최대 2) — 한 사람 분량이라 문제없다고 본다. 프로덕션 백업에 시험 DB 도 들어간다(무시할 크기).
- 카카오 REST 키는 시험용을 따로 만들 수 없다(무료량이 첫 앱에만). 리뷰 전 코드의 잘못된 반복 호출이 그날 프로덕션의 카카오 무료량을 다 쓸 수 있다(요금은 없고 실패만, 비즈월렛 미연결). 받아들인다 — 나오면 시험 서버 환경 변수에서 키를 빼 끊는다.
- 무료량을 프로덕션과 나눠 쓴다: 카카오(키워드 검색 하루 100,000, 대중교통 1,000, JS SDK 300,000), Google(지도 로드 하루 300 — 프로젝트 단위 할당량), 네이버, 공휴일.
- Vercel 예약 작업(만료 세션 정리): 기본은 프로덕션에서만 돌지만 사용자 지정 환경에서도 켤 수 있는 기능이 있다(Vercel CLI `schedules --environment`). 어느 쪽이든 시험 서버에는 `CRON_SECRET` 이 없어 정리 주소가 404 라 해가 없다.
- 오류 알림(#263) 모니터가 시험 서버 5xx 로 운영자에게 알리지 않게 환경을 production 으로 거르는지 확인한다(사용자가 Vercel 콘솔에서, 결과를 README 에).

## 10. 순서 (사용자 결정: 머지 전에 세운다)

이 PR 이 시험 서버에 처음 올라가는 PR 이다. 확인된 것만 프로덕션에 낸다는 원칙을 이 PR 부터 따른다.

1. 세션: 코드·`infra/staging/`·문서를 PR 에 올리고 단위 시험·로컬 확인·`/code-review`·`/security-review`.
2. 사용자: 위험 경로 승인(`human-approved`)은 아직 붙이지 않는다(붙이면 자동 머지가 켜질 수 있다). 대신 PR 브랜치로 Cloud Shell 에서 **먼저 프로덕션 루트 `infra/`**(접속기록 필터만 바뀌는지 plan 요약으로 확인) → 그다음 `infra/staging` plan → 세션이 요약 확인 → apply. 비밀 값은 이때 입력한다. 지도 프로젝트 콘솔에서 시험 키 둘을 먼저 만든다.
3. 사용자: Cloud SQL Studio 에서 DB 권한 SQL(GRANT 먼저, REVOKE 나중). 바꾸기 전 권한(`\l` 의 접근 권한 칸)을 먼저 남긴다. 되돌리기: `GRANT CONNECT ON DATABASE trip_planner TO PUBLIC`.
4. 사용자: 카카오 JS SDK 도메인에 시험 주소 등록, 오류 알림 모니터의 환경 거름 확인, 세션 환경에 시험 주소 허용·네트워크 시크릿(§7).
5. 세션: 이 PR 을 `staging` 에 올린다(§7 의 push 확인도 여기서). READY·`migrate:` 줄·시험 계정 로그인·카카오 지도·비로그인 브라우저로 Vercel 보호 확인. 문제가 나오면 같은 PR 에서 고치고 다시 올린다.
6. 사용자: 휴대폰으로 시험 서버를 열어 본다(#117 에 항목). 괜찮으면 `human-approved` → 리뷰 종료 기준대로 머지.

`docs/access-rights.md` 줄은 이 PR 에 넣고, 실제 적용 날짜는 3 이 끝난 뒤 같은 PR 에서 채운다.

## 11. 위험 경로와 확인

위험 경로를 많이 건드린다: `src/lib/db-target.ts`, `scripts/migrate.mjs`, `src/app/api/auth/staging-login/`, `infra/staging/`, `.github/`(CI·`human-gate` 의 `RISKY_FILES` 에 `src/lib/staging.ts`), `CLAUDE.md`, `.claude/`, `.env.example`. `human-approved` 가 필요하다.

확인(만드는 사람):
- 단위 시험: `isStaging` 표, `resolveMigrationTarget` 의 프로덕션·시험·preview·dev 경로, 어긋남 판정, 로그인 Route Handler 의 404 조건 하나하나(프로덕션 env 로 부르면 404).
- 로컬: `VERCEL_ENV=preview VERCEL_TARGET_ENV=staging` 과 로컬 Postgres 로 로그인 흐름·마이그레이션 리셋을 돌려 본다(`_staging` 검사는 로컬 DB 이름으로 맞춘다).
- 적용 뒤: 첫 `staging` 배포 READY, `migrate:` 줄, 휴대폰 너비로 시험 서버 첫 화면·카카오 지도. 사용자가 휴대폰으로 열어 보는 것은 #117.
- `/code-review`, `/security-review`(인증 코드).

## 12. 만드는 사람에게 맡기는 것

- 시험 서버 표지의 모양, 로그인 양식의 문구 세부.
- Better Auth 로 세션을 만드는 정확한 방법(공식 문서로).
- Terraform 파일 나누기, 변수 이름, README 절차의 문장.
- 고정 주소 이름(적용 때 비어 있는 이름).
- 2단계 이슈(Terraform 적용을 GitHub Actions 로) 본문 — 이 설계의 §2 비목표와 사용자 결정 이유를 옮긴다.

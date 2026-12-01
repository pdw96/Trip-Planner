# 운영자 접근 줄이기: 앱 개선에 필요한 통계만 보게 (#139)

2026-12-01. 사용자와 대화로 정함. **3차 설계(이 문서), 사용자 승인 전.** 1차(규칙 + 세션 DB 분리)는 승인됐다. 그 뒤 사용자가 "규칙만으로는 이탈할 수 있다, 구조적으로 통제하라"고 했고, 2차(역할 함수 + 훅)는 검토에서 의도적 우회를 막지 못한다고 나왔다. 사용자가 "의도적 우회·프롬프트 주입까지 막는다"를 골라 3차로 다시 썼다. 구현 계획: `docs/superpowers/plans/2026-12-01-operator-access.md`(3차에 맞춰 다시 씀).

## 1. 왜

운영자(앱 주인)와 Claude 세션이 회원이 넣은 내용을 그대로 볼 수 있다. 그동안 클라우드 세션의 `DATABASE_URL` 은 프로덕션(Neon `main`)을 소유자 역할로 가리켰고, Neon MCP(읽기 전용)도 `main` 에 아무 `SELECT` 나 할 수 있었다. 조회한 내용은 대화 기록(Anthropic)에 남는다. 이는 작성지침이 말하는 국외 이전의 "조회"에 해당할 수 있다(「2026 개인정보 처리방침 작성지침」 45쪽을 보수적으로 읽음).

회원 정보를 막아 버리려는 것은 아니다. **처리방침(#142)에 "앱 개선"으로 적을 수 있는 정보만 평소에 보게** 한다. 사용 현황은 계속 봐야 한다. 무엇을 봐도 되는지는 #139 댓글에 정리했다.

처리방침의 안전성 확보조치에는 실제로 하는 조치만 적을 수 있어 이 이슈가 #142 보다 먼저다. 순서: #139 → #141 탈퇴 → #144 문의 기능 → #142 처리방침.

### 사용자가 정한 것 (2026-12-01 대화)

- **가명 분석은 하지 않는다.** 단계별 이탈과 코호트는 사람 수로만 낸다. 처리방침에는 "가명정보를 처리하지 않는다".
- **원본은 문의·장애 때 Claude 도 본다.** 운영자가 문의를 넘기는 것이 승인이고, 조회할 때마다 묻지 않는다. 해결한 뒤 무엇을 조회했고 어떻게 조치했는지 남는다. 사용자의 말: "사용자는 문의를 남기면 바로 해결해주거나 답변해주는걸 원한다".
- **앱 안 문의 기능은 #144.** 문의를 보낼 때 데이터 조회 동의를 받는다.
- **데이터 수정은 고치기 직전에 쉬운 말로 운영자 확인**을 받는다.
- 처리방침(#142)에 Anthropic 을 국외 이전(조회) 받는 자로 적는다.
- **세션 기본 DB 는 개발 브랜치**다. 사용자가 `dev`(구조만 복사)를 만들고, `dev` 의 비밀번호를 재설정하고, 클라우드 환경 `DATABASE_URL` 을 바꿨다(§6).
- **막는 범위: 의도적 우회·프롬프트 주입까지**(2026-12-01). 그래서 막는 장치는 세션이 고칠 수 없는 곳(커넥터 설정, Vercel·GitHub 설정, 앱 코드 리뷰)에 둔다. 세션 안의 훅·규칙은 막는 장치로 치지 않는다.

### 이전 설계에서 버린 것과 이유

| 버린 것 | 이유 |
|---|---|
| 세션의 `PROD_DATABASE_URL`(1차) | 세션에 프로덕션 접속 정보가 있으면 무엇으로든 읽을 수 있다 |
| `STATS_DATABASE_URL` + SQL 역할(1차) | 위와 같고, 비밀번호 관리가 필요하다 |
| 훅 + 역할 함수(2차) | 훅은 세션 작업 폴더의 파일이라 세션이 고칠 수 있다. 훅 판정에 빈틈(`compute_id`, 쿼리 문장을 돌려주는 도구, 다른 환경의 도구 이름)도 있었다 |
| 통계 DB 뷰(1·2차) | 앱 코드의 집계 쿼리로 충분하다. 마이그레이션과 뷰 의존성 함정이 없어진다 |

## 2. 목표 · 비목표 · 반목표

- 목표
  - **세션이 닿는 모든 길에서 프로덕션 DB 의 원본이 나오지 않는다.** 세션 환경 변수, Neon 커넥터, Vercel 커넥터, GitHub 모두.
  - Claude 와 운영자는 **앱의 통계 주소**로 집계 숫자를 본다.
  - 프로덕션 마이그레이션은 **머지 뒤 Vercel 프로덕션 빌드**가 적용한다. 사람 통제는 머지 전 `human-approved`.
  - 막는 장치와 그 한계를 `CLAUDE.md` 에 적는다. 처리방침(#142)에 그대로 옮길 수 있게 한다.
- 비목표
  - Neon 콘솔의 소유자 접근(운영자 본인). 운영자는 개인정보처리자 본인이라 처리방침 자체 기준(23번)으로 다룬다.
  - **예외 원본 조회 경로.** #144 문의 기능에서 만든다(§7.2). 그 전까지 원본은 운영자가 콘솔에서 본다.
  - 자유 입력 칸 암호화, 탈퇴(#141), 처리방침(#142), 방문 통계(#137).
- 반목표 (이렇게 되면 실패)
  - 세션 환경에 프로덕션 접속 정보가 남는다.
  - 커넥터에 데이터나 쿼리 문장을 돌려주는 도구, 배포·설정을 바꾸는 도구가 허용으로 남는다.
  - 통계 주소가 사람 id, 여행 id, 자유 입력 칸, 좌표, 이메일·이름, IP·User-Agent, 토큰, 금액, 사람별 행을 돌려준다.
  - 프리뷰 빌드나 사용자 컴퓨터에서 마이그레이션 스크립트가 프로덕션에 적용된다.
  - 두 프로덕션 빌드가 동시에 마이그레이션을 적용한다.

## 3. 제약과 확인한 사실

- 저장소가 **공개**다. 이슈·PR·커밋에 회원 내용, 접속 정보, **프로덕션 호스트 이름**을 쓰지 않는다. (1차 계획 문서에 프로덕션 호스트 이름을 적어 push 했다. 호스트만으로는 접속할 수 없지만 3차 계획에서 지웠다.)
- 브랜치를 만들면 역할 비밀번호도 복사된다. `dev` 의 `neondb_owner` 비밀번호를 재설정했고, 옛 비밀번호는 `dev` 에서 거절되고 프로덕션에서는 통한다(확인). 개발 브랜치를 다시 만들면 재설정도 다시 해야 한다.
- 커넥터 도구는 사용자가 claude.ai 커넥터 설정(`claude.ai/customize/connectors`)에서 도구마다 허용·차단할 수 있다. 세션은 이 설정을 바꿀 수 없다.
- Vercel 의 DB 관련 환경 변수(Neon 통합)는 **Sensitive** 라 값을 다시 읽을 수 없다(확인). 대상은 Production 과 Preview.
- Vercel MCP 의 `create_deployment` 는 프로덕션 대상, 임의 파일, 빌드 명령을 받는다(검토에서 확인). 그대로 두면 머지 없이 프로덕션 환경 변수를 받은 빌드를 돌릴 수 있다. → 차단(§5.3).
- `main` 은 GitHub ruleset 으로 PR·필수 검사가 강제되고, 우회할 수 있는 사람이 없다(확인).
- Vercel 프로젝트에 빌드 명령 덮어쓰기가 없다. `package.json` 의 `vercel-build` 가 있으면 Vercel 이 그것을 쓴다(구현에서 빌드 로그로 확인).
- Vercel 프로젝트의 배포 보호 설정(`ssoProtection: all_except_custom_domains`)이 프로덕션 `vercel.app` 주소까지 막는지는 확인하지 못했다. 이 세션의 네트워크 정책도 앱 주소를 막는다. 통계 주소를 부르는 방법은 구현 첫 단계에서 확인한다(§5.2).
- `@neondatabase/serverless` 에는 WebSocket `Pool` 이 있어 세션 잠금(advisory lock)을 쓸 수 있다. 새 의존성이 필요 없다(Node 22+ 전역 `WebSocket`).
- 위험 경로(`human-approved`)에 더할 것: `scripts/migrate.mjs`, `src/lib/db-target.ts`, `src/app/api/internal/**`, `src/db/queries/stats.ts`(§5.6).

## 4. 고른 방법

### 4.1 한계 검토 결과

| 세션이 닿는 길 | 막는 장치 (세션 밖) |
|---|---|
| 세션 환경 변수 | 프로덕션 접속 정보를 두지 않음(사용자가 `PROD_DATABASE_URL` 삭제). `dev` 비밀번호는 따로 |
| Neon 커넥터 | 사용자가 데이터·쿼리 문장을 돌려주는 도구를 차단(허용 목록 방식) |
| Vercel 커넥터 | 사용자가 배포·설정·환경 변수·샌드박스 도구를 차단(허용 목록 방식) |
| GitHub(코드) | `main` ruleset(PR 필수). 위험 경로는 `human-approved`. 앱 코드는 PR 리뷰 |
| push 로 일어나는 Vercel 프리뷰 빌드 | 사용자가 Neon 통합의 연결 환경에서 Preview 를 빼서 프리뷰 빌드가 프로덕션 접속 정보를 받지 않게 함(§5.7) |
| 앱 통계 주소 | 집계만 돌려주는 코드(위험 경로, 사람 승인) |

남는 것: Neon 콘솔(운영자), 리뷰를 통과한 앱 코드가 데이터를 내보내는 것, 런타임 로그에 우연히 섞이는 값(§7.3).

### 4.2 버린 방법

- 세션 안 훅으로 막기: 세션이 고칠 수 있다(2차 검토).
- 프로덕션 마이그레이션을 GitHub Actions + Environment 승인으로: secret 을 GitHub 에 하나 더 두고, `main` 으로 묶으면 새 코드가 DB 보다 먼저 배포될 수 있다. Vercel 빌드는 빌드 첫 단계에서 적용해 순서가 저절로 맞는다.
- 통계를 공개 이슈·Actions 결과물로 내기: 공개 저장소라 사업 정보가 공개된다.
- 통계를 Vercel 런타임 로그로 내기: 로그 보관이 짧다.

## 5. 설계

### 5.1 DB 연결

| 어디 | `DATABASE_URL` |
|---|---|
| 클라우드 세션 | 개발 브랜치 `dev`(구조만 복사, 비밀번호 따로) |
| Vercel Production | 프로덕션 `main`(Sensitive) |
| Vercel Preview | 없음, 또는 개발 브랜치(§5.7) |
| 사용자 컴퓨터 | 사용자가 정함. 이 설계의 명령은 개발 브랜치가 아니면 돌지 않음 |

- 사용자는 클라우드 환경에서 `PROD_DATABASE_URL` 을 지운다(1차 때 넣은 것).
- `.env.example`: `DATABASE_URL`(주석: 클라우드 세션은 개발 브랜치, 프로덕션 값은 Vercel 에만), `STATS_API_KEY`(§5.2).

### 5.2 통계 주소 `GET /api/internal/stats`

- Route Handler `src/app/api/internal/stats/route.ts`. 쿼리는 `src/db/queries/stats.ts`(`import "server-only"`).
- **인증**: 요청 머리글 `x-stats-key` 가 Vercel 환경 변수 `STATS_API_KEY`(Production, Sensitive)와 같을 때만(상수 시간 비교). 아니면 404(있는지도 알리지 않음). `STATS_API_KEY` 가 비어 있으면 늘 404.
  - 이 주소는 집계 숫자만 돌려주므로 열쇠가 새도 원본은 나오지 않는다. 열쇠는 외부인이 사업 숫자를 긁어 가지 못하게 하는 용도다. Claude 가 열쇠를 알아도 된다.
  - `getCurrentUser()` 를 쓰지 않는 기계용 주소다. `CLAUDE.md` 의 "Route Handler 는 `getCurrentUser()` 확인" 규칙에 이 예외를 적는다.
- **Claude 가 부르는 방법**(구현 첫 단계에서 정함): 사용자가 클라우드 환경에 프로덕션 앱 호스트를 위한 네트워크 시크릿(`x-stats-key`)을 넣는다. 그러면 그 호스트로 가는 HTTPS 도 허용된다. Vercel 배포 보호가 프로덕션 주소를 막으면, Vercel 의 "Protection Bypass for Automation" 값을 같은 호스트의 두 번째 머리글로 넣을 수 있는지 본다. 안 되면 사용자에게 알리고 방법을 다시 정한다. 운영자는 같은 열쇠로 브라우저 확장 등 없이 `curl` 로도 볼 수 있다.
- **응답**: JSON. 아래 묶음과 `generatedAt`. 원칙:
  - 개수·비율·분포뿐이다. 사람 id, 여행 id, 자유 입력 칸(`title`·`notes`·`destination`·`label`·`memo`·`place`), 좌표, 이름·이메일, IP·User-Agent, 토큰, 금액은 응답에 없다.
  - 날짜로 나누는 표는 주 단위 이상, 퍼널 코호트는 월 단위(제 판단: 사용자가 적어 주 단위 코호트는 한 사람의 진행이 그대로 보인다). 작은 숫자는 가리지 않는다.
  - 떼어 낸 기록(`trips.detached_at IS NOT NULL`)은 여행 수에서 따로 센다. 0 으로 나누면 null.
  - 지역은 Place ID 대신 우리 지역 표 이름으로 바꿔 돌려준다(`src/lib/region-lookup.ts`). 표에 없으면 "(표에 없음)", 비어 있으면 "지역 비어 있음".
- 응답 묶음(이름은 빌더가 다듬어도 된다):

| 키 | 내용 |
|---|---|
| `totals` | 가입자, 여행(기록 제외), 기록, 장소, 일정, 지출 항목, 함께하는 사람(멤버 행), 1인당 여행·여행당 장소 평균 |
| `weeklySignups` | 주(월요일)별 가입 수 |
| `activeUsers` | 최근 7일·30일 활동한 사람 수(`session.updated_at`, 만료돼 지워진 세션은 빠지는 근삿값) |
| `featureUsage` | 기능을 쓴 여행 수·비율(분모 = 기록 아닌 여행): 함께하는 사람, 초대 링크, 예산, 내 돈 예산, 나만 일정, 지출 기록, 숙소 |
| `tripLength` | 여행 기간 분포(1, 2–3, 4–7, 8–14, 15+ 일) |
| `tripCountries` | 여행 나라 분포(없음 포함) |
| `placeRegions` | 장소 지역 분포(지역 이름) + 지역 비어 있는 장소 수 |
| `placeCategories` | 장소 분류 분포 |
| `budgetSetup` | 예산 방식·통화 분포 |
| `funnel` | 월별 가입 코호트의 단계별 사람 수: 가입 → 여행을 만듦(주인) → 그 여행에 장소 → 그 여행에 함께하는 사람 |

- 집계는 SQL 안에서 끝낸다. 사람별 행을 앱 메모리로 가져와 세지 않는다. 그래야 코드 리뷰에서 "원본이 응답에 섞일 길이 없다"를 SQL 만 보고 판단할 수 있다.
- 캐시하지 않는다(`dynamic`). 부를 때마다 계산한다.

### 5.3 커넥터 도구 차단 (사용자, claude.ai 커넥터 설정)

**허용 목록 방식**: 아래만 허용하고 나머지는 모두 차단한다. 새 도구가 생기면 기본으로 차단 상태인지 사용자가 확인한다.

- Neon: `list_projects`, `describe_project`, `list_branches`, `get_branch`, `describe_branch`, `get_default_branch`, `get_database_tables`, `describe_table_schema`, `compare_database_schema`, `list_postgres_databases`, `list_postgres_roles`, `list_postgres_endpoints`, `list_branch_computes`, `list_operations`, `get_operation`, `list_incidents`, `search_docs`, `get_doc`, `list_organizations`. **차단 예**: `run_sql`, `explain_sql_statement`, `list_slow_queries`, `inspect_database`, `query_logs`, `query_loki_logs`, `list_log_fields`, `list_log_field_values`, `search_api`, `call_api`(일반 API), `fetch`, `search`.
- Vercel: `list_teams`, `get_team`, `list_projects`, `get_project`, `list_deployments`, `get_deployment`, `list_deployment_events`(빌드 로그), `get_runtime_errors`, `get_runtime_logs`, `search_vercel_documentation`. **차단 예**: `create_deployment`, `update_project`, 환경 변수 도구 전부, `request_promote`, `request_rollback`, `assign_alias`, `run_session_command`, 샌드박스 도구, `web_fetch_vercel_url`, `get_access_to_vercel_url`, 방화벽·도메인·플래그 도구.
- 정확한 도구 이름과 화면은 구현 세션이 커넥터 설정 화면 기준으로 확인해 사용자에게 목록으로 준다. 사용자가 바꾼 뒤 세션이 차단된 도구를 하나씩 불러 차단을 확인한다.
- 개발 브랜치는 세션의 `DATABASE_URL`(개발 브랜치 소유자)로 직접 다룬다. Neon 의 `run_sql` 이 막혀도 개발에는 지장이 없다.

### 5.4 프로덕션 마이그레이션 (`scripts/migrate.mjs`)

- `package.json`: `"vercel-build": "node scripts/migrate.mjs --deploy && next build"`, `"db:migrate": "node scripts/migrate.mjs"`, `"db:reset:dev": "node scripts/db-reset-dev.mjs"`. `build` 는 `next build` 그대로(CI 는 DB 없이 빌드).
- **배포 모드**(`--deploy`): `VERCEL_ENV === "production"` 일 때만 적용하고, 그 밖은 "건너뜀" 한 줄을 내고 성공으로 끝낸다. 적용 대상은 그 빌드의 `DATABASE_URL`.
- **개발 모드**(기본, 세션): `DATABASE_URL` 호스트가 개발 브랜치 엔드포인트 허용 목록(`ep-floral-tooth-a1iadxpy`, 풀러 포함)일 때만 적용한다. 아니면 멈춘다. 대상 판정은 순수 함수 `src/lib/db-target.ts` 로 두고 테스트한다. 개발 브랜치 호스트는 회원 데이터가 없어 저장소에 적어도 된다.
- **적용 방식**: `@neondatabase/serverless` 의 `Pool`(WebSocket)로 한 연결을 잡고 `pg_advisory_lock(<고정 키>)` → `drizzle-orm/neon-serverless` 의 `migrate()`(폴더 `drizzle`) → 잠금 해제. 두 빌드가 동시에 돌아도 차례로 적용되고, 뒤의 것은 적용할 게 없어 지나간다.
- 시작할 때 대상 호스트(비밀번호 빼고)를, 끝날 때 새로 적용한 마이그레이션 이름(`drizzle/meta/_journal.json` 과 DB 의 적용 기록 비교)을 출력한다. 빌드 로그로 적용 여부를 확인한다.
- **개발 브랜치 되돌리기**(`db:reset:dev`): 같은 허용 목록 검사 → `drizzle`·`public` 스키마를 지우고 `public` 을 다시 만든다(`AUTHORIZATION pg_database_owner`, `GRANT USAGE … TO PUBLIC`) → `db:migrate`. `neon_auth` 는 건드리지 않는다.
- 이 이슈에는 마이그레이션이 없다. 그래서 첫 프로덕션 빌드는 "적용할 것 없음"으로 연결과 잠금만 확인한다. 실제 첫 적용은 다음 마이그레이션 PR(#141 예상)이다.

**마이그레이션 PR 절차가 바뀐다**(`CLAUDE.md`):
- PR 전에 세션이 개발 브랜치에 적용해 본다 → `human-approved` → 머지 → Vercel 프로덕션 빌드가 적용 → 세션이 빌드 로그(적용 이름)와 READY 를 확인한다.
- 빌드가 실패하면 옛 배포가 그대로 돈다. 마이그레이션은 적용됐는데 `next build` 가 실패한 경우는 옛 코드 + 새 DB 가 고칠 때까지 이어진다. 그래서 마이그레이션 PR 의 "옛 코드와 새 DB" 1번 판정은 "READY 까지 몇 분"이 아니라 "고친 배포가 나갈 때까지"로 본다.
- **칸·테이블 삭제는 PR 두 개**: 1) 코드에서 안 쓰게 하고 `schema.ts` 에는 남김(기본값 없는 NOT NULL 이면 NOT NULL 푸는 마이그레이션 포함) → READY → 2) `schema.ts` 에서 지워 삭제 마이그레이션.
- '적용 안 된 마이그레이션' 절은 필요 없어진다(머지 = 적용).
- 롤백(Instant Rollback)은 마이그레이션을 돌리지 않는다(지금과 같음).
- 사람의 "실행 직전 확인"은 머지 전 `human-approved` 로 바뀐다.

### 5.5 예외 원본 조회와 데이터 수정 (#144 전까지)

- 세션은 프로덕션 원본에 닿는 길이 없다. 문의·장애로 원본이 필요하면 **운영자가 Neon 콘솔에서 보고**, 내용을 뺀 모양(어느 칸이 비었는지, 개수, 날짜)이나 필요한 만큼을 세션에 알려 준다. 운영자가 알려 준 원본은 국외 이전(조회)이다. #142 에 적는다.
- 데이터 수정은 Claude 가 SQL 과 쉬운 말 설명을 준비하고 **운영자가 콘솔에서 실행**한다. 바꾸기 전 값을 함께 남긴다.
- #144 에서 문의에 묶인 조회 경로(회원이 동의한 여행만, 조회 기록은 앱이 DB 에 남김)를 만든다(§7.2).

### 5.6 규칙과 문서

`CLAUDE.md`:
- 환경: 세션 `DATABASE_URL` = 개발 브랜치(비밀번호 따로). 프로덕션 접속 정보는 Vercel 에만. 개발 브랜치를 다시 만들면 비밀번호 재설정 + `db-target.ts` 허용 목록 수정. `preview/*` 는 회원 데이터 복사본.
- 명령: `db:migrate`(개발 브랜치 전용), `db:reset:dev`, `vercel-build`(배포 전용), 통계 보기(`curl` 한 줄).
- 프로덕션 접근: 막는 장치(§4.1 표)와 남는 것(§7.3). 커넥터 허용 목록을 바꾸지 말라고 사용자에게 권하는 문장. 세션은 차단된 도구를 다시 허용해 달라고 하지 않는다(필요하면 이유와 함께 사용자에게 묻는다).
- 기계용 Route Handler 예외(통계 주소).
- 마이그레이션 PR 절차(§5.4), 칸·테이블 삭제 PR 두 개.
- 위험 경로에 `scripts/migrate.mjs`, `src/lib/db-target.ts`, `src/app/api/internal/**`, `src/db/queries/stats.ts` 를 더한다. 기준 `.github/scripts/human-gate.mjs` 와 그 테스트도 고친다.

`docs/status.md`:
- '다음 할 일' 의 "#139 가 끝나기 전에도…" 줄을 지운다.
- 브라우저 확인 절차를 개발 브랜치 기준으로 고친다(넣기·지우기 SQL 확인 절차 삭제).
- '알아 둘 것': 개발 브랜치(schema-only 에는 적용 기록이 없음 → `db:reset:dev`, 비밀번호 재설정), 통계 보는 법, 커넥터 허용 목록, '적용 안 된 마이그레이션' 절 폐지.

### 5.7 Vercel 프리뷰가 받는 DB (사용자, Vercel 대시보드)

지금 Vercel 의 `DATABASE_URL` 등은 Neon 통합이 Production 과 Preview 에 함께 건다. 프리뷰 빌드는 프로덕션 접속 정보나 `preview/*`(프로덕션 데이터 복사본)를 받는다. 세션은 브랜치를 push 해 프리뷰 빌드를 일으킬 수 있다. `vercel.json` 이 세션 브랜치의 프리뷰를 막지만 그 파일은 push 하는 커밋 안에 있어 세션이 고칠 수 있다. 그리고 빌드 로그는 세션이 읽는다(§5.3 허용). 그래서 이 길을 **세션 밖 설정으로** 닫는다.

- 사용자가 Vercel 대시보드의 Storage → Neon 저장소 → 연결된 프로젝트에서 **환경을 Production 만 남긴다**(Preview 해제). Neon 통합의 "프리뷰마다 DB 브랜치 만들기"도 끈다. 정확한 화면은 구현 세션이 확인해 안내한다.
- 그러면 프리뷰 빌드는 DB 접속 정보를 받지 않는다. 프리뷰가 DB 를 써야 하면 Preview 에 `DATABASE_URL` = 개발 브랜치 주소를 따로 넣을 수 있다(회원 데이터 없음). 지금은 넣지 않는다(프리뷰를 거의 안 씀).
- 확인: 커넥터를 막기 전에 세션이 Vercel MCP 로 환경 변수 목록(값 없이, Sensitive 라 값은 안 보임)을 불러 `DATABASE_URL` 류의 대상이 `production` 뿐인지 본다. 그 뒤 §5.3 대로 그 도구도 차단한다. 남아 있는 `preview/*` Neon 브랜치가 있으면 지운다(지금 0개).
- 바뀌는 것: Vercel 프리뷰 배포는 로그인한 화면이 동작하지 않는다. `vercel.json` 이 세션·Dependabot 브랜치 프리뷰를 이미 막고 있어 지금 흐름에는 영향이 없다.

## 6. 진행 순서와 사람이 할 일

### 진행 상황 (설계 세션, 2026-12-01)

- 사용자가 `dev`(`br-wispy-wind-a1ctnjmj`, 호스트 `ep-floral-tooth-a1iadxpy-pooler.ap-southeast-1.aws.neon.tech`, schema-only, 자동 삭제 없음)를 만들었다. 구조는 `main` 과 같고 회원 데이터는 0줄이다.
- 프로덕션의 적용 기록 13줄을 `dev` 에 넣었다(해시·시각, 회원 정보 아님).
- 사용자가 `dev` 비밀번호를 재설정하고 클라우드 환경 `DATABASE_URL` 을 새 `dev` 주소로 바꿨다. 옛 비밀번호는 `dev` 에서 거절된다.
- 사용자가 클라우드 환경에 `PROD_DATABASE_URL` 을 넣었다(1차). 3차에서 지운다.

### 순서

1. **사용자**: 클라우드 환경에서 `PROD_DATABASE_URL` 삭제.
2. **새 세션(구현) 시작**: `DATABASE_URL` 이 `ep-floral-tooth-…` 이고 `PROD_DATABASE_URL` 이 없는지 확인한다.
3. **사용자(구현 세션이 목록과 화면을 안내)**: Neon 통합의 Preview 해제(§5.7) → 세션이 환경 변수 대상 확인 → 커넥터 허용 목록 설정(§5.3) → 세션이 차단 확인. 이 단계부터 세션은 프로덕션 원본에 닿지 않는다.
4. 구현 PR: `db-target`·`migrate.mjs`·`db-reset-dev.mjs`, 통계 쿼리와 주소, `human-gate.mjs`, `CLAUDE.md`·`docs/status.md`, `.env.example`. 개발 브랜치에 가짜 데이터를 넣어 통계 숫자를 맞춰 본다.
5. 리뷰(`/code-review`, `/security-review`, Codex) → **사용자: `human-approved`** → 머지.
6. **사용자**: Vercel Production 에 `STATS_API_KEY`(Sensitive) 추가, 클라우드 환경에 앱 호스트용 네트워크 시크릿 추가(값은 사용자가 정한 같은 열쇠). 순서상 머지 전에 넣어 두면 첫 배포부터 통계 주소가 열린다.
7. 배포 확인: 빌드 로그에 "migrate: 적용할 것 없음"(잠금·연결 확인), READY, 런타임 오류. 세션이 통계 주소를 불러 숫자가 나오는지, 열쇠 없이 404 인지 본다. 결과는 PR 댓글로.
8. `docs/status.md` 정리, #139 닫기, 런타임 로그 이슈 만들기(§7.1).

### 옛 코드와 새 DB

이 이슈에는 마이그레이션이 없다. 되돌리기(롤백)에도 영향이 없다. 옛 배포에는 통계 주소가 없을 뿐이다.

## 7. 남는 것과 나눈 것

### 7.1 런타임 로그 (별도 이슈)

세션은 배포 확인을 위해 Vercel 런타임 로그·오류를 읽는다(§5.3 허용). 그런데 DB 쿼리가 실패하면 Drizzle 오류 메시지에 쿼리 매개변수(여행 제목, 메모 같은 값)가 들어갈 수 있고, Next 는 그 오류를 런타임 로그에 남긴다. 그러면 회원 내용이 우연히 세션에 들어온다. 할 일 후보: 서버 오류를 로그에 남기기 전에 매개변수를 지우는 처리(`instrumentation.ts` 등), 또는 로그 도구를 차단하고 운영자가 보는 방식. 이 이슈가 남는 동안 처리방침에는 "오류 기록에 회원 내용이 섞일 수 있다"를 고려해 적는다(#142).

### 7.2 #144 에 넘기는 것

- 문의에 묶인 원본 조회: 회원이 문의하며 동의한 여행만, 앱이 정한 모양으로 Claude 에게 보여 준다. 조회 기록은 앱이 DB 에 남겨 세션이 지우거나 끌 수 없다. 기계용 주소이면 통계 주소처럼 열쇠를 쓰되, 이 열쇠는 원본을 여니 Claude 가 몰라야 한다(네트워크 시크릿).
- 그 전까지는 §5.5.

### 7.3 구조가 막지 못하는 것

- Neon 콘솔의 소유자 접근(운영자 본인).
- 리뷰를 통과한 앱 코드가 데이터를 내보내는 것. 앱은 데이터를 읽어야 하니 막을 수 없다. 위험 경로 사람 승인, Codex, `/security-review` 로 다룬다. 일반 앱 코드 PR 은 사람 승인 없이 자동 머지되므로 이 위험은 리뷰 품질에 달려 있다.
- 커넥터 허용 목록이나 Vercel 연결 환경을 사용자가 나중에 넓히는 것.
- 런타임 로그에 우연히 섞이는 값(§7.1).

## 8. 빌더에게 맡긴 것

- 통계 SQL, 응답 키 이름 다듬기, 퍼널 단계의 세부 정의(§5.2 원칙 안에서).
- 잠금 키 값, `migrate.mjs` 의 출력 모양.
- `CLAUDE.md`·`docs/status.md` 의 문구.

# 운영자 접근 줄이기: 앱 개선에 필요한 통계만 보게 (#139)

2026-12-01. 사용자와 대화로 정함. 1차 설계(규칙 + 세션 DB 분리)를 사용자가 승인한 뒤, "규칙만으로는 이탈할 수 있다, 구조적으로 통제하라"는 요청으로 **2차 설계(이 문서)로 다시 썼다**. 2차 설계는 사용자 승인 전이다. 구현 계획: `docs/superpowers/plans/2026-12-01-operator-access.md`(2차에 맞춰 다시 씀).

## 1. 왜

운영자(앱 주인)와 Claude 세션이 회원이 넣은 내용을 그대로 볼 수 있다. 그동안 클라우드 세션의 `DATABASE_URL` 은 프로덕션(Neon `main`)을 소유자 역할 `neondb_owner` 로 가리켰다. Neon MCP(읽기 전용)도 `main` 에 아무 `SELECT` 나 할 수 있다. 사용 현황을 세려다 조회한 내용은 대화 기록에 남는다. 이렇게 넘어가는 것은 작성지침이 말하는 국외 이전의 "조회"에 해당할 수 있다(「2026 개인정보 처리방침 작성지침」 45쪽을 보수적으로 읽음).

회원 정보를 막아 버리려는 것은 아니다. **처리방침(#142)에 "앱 개선"으로 적을 수 있는 정보만 운영자가 평소에 보게** 한다. 앱을 키우려면 사용 현황은 계속 봐야 한다. 무엇을 봐도 되는지는 #139 댓글에 정리했다(통계만 보기 / 필요할 때만 보기 / 보지 않기).

처리방침의 안전성 확보조치에는 실제로 하는 조치만 적을 수 있다. 그래서 이 이슈가 #142 보다 먼저다. 순서: #139 → #141 탈퇴 → #144 문의 기능 → #142 처리방침.

### 사용자가 정한 것 (2026-12-01 대화)

- **가명 분석은 하지 않는다.** 가입 → 여행 → 장소 → 초대 단계별 이탈과 코호트는 뷰 안에서 사람별로 계산하고 사람 수만 내보낸다. 처리방침에는 "가명정보를 처리하지 않는다"고 적는다.
- **원본은 예외일 때 Claude 도 본다.** 회원 문의와 장애 대응 때만이다. 운영자가 문의를 세션에 넘기는 것이 승인이고, 조회할 때마다 다시 묻지 않는다. 해결한 뒤 무엇을 조회했고 어떻게 조치했는지 기록한다. 사용자의 말: "사용자는 문의를 남기면 바로 해결해주거나 답변해주는걸 원한다", "해결 후에 어떤 정보를 조회했는지, 그리고 조치를 어떻게 취했는지를 남기면".
- **프로덕션 데이터를 고칠 때는 고치기 직전에 쉬운 말로 운영자 확인을 받는다**("그 여행의 지출 1줄 금액을 바꿉니다"). SQL 이 아니라 어느 건의 무엇을 어떻게 바꾸는지를 알린다.
- 처리방침(#142)에 Anthropic 을 국외 이전(조회) 받는 자로 적는다. 문구는 #142 에서 쓴다.
- **앱 안 문의 기능은 #144 로 나눴다.** 문의를 보낼 때 데이터 조회 동의를 받는다.
- **세션의 기본 DB 는 데이터 없이 구조만 복사한 개발 브랜치다.** 사용자가 `dev` 를 만들고 클라우드 환경 `DATABASE_URL` 을 바꿨다(§6 진행 상황).
- **구조적으로 통제한다**(2차 설계의 이유). 규칙은 남기되, 규칙을 잊거나 넘어가도 기술이 막거나 기록하게 한다. 한계를 검토한 결과 아래 구조를 고르기로 했다(§4).

### 1차 설계에서 버린 것과 이유

- `PROD_DATABASE_URL`(세션이 프로덕션에 마이그레이션): 세션에 프로덕션 접속 정보가 있으면 스크립트가 환경 변수를 읽어 훅을 피해 갈 수 있다. → 세션에서 없앤다. 마이그레이션은 Vercel 프로덕션 빌드가 한다(§5.2).
- `STATS_DATABASE_URL`·`npm run stats`·사용자가 정하는 통계 역할 비밀번호: 조회를 Neon MCP 와 역할 함수로만 하면 필요 없다(§5.4).
- 훅의 SQL 패턴 판정(테이블 이름을 찾아 막기): 빠뜨리기 쉽다. → DB 역할 권한이 판정하고, 훅은 호출 모양만 본다(§5.5).

## 2. 목표 · 비목표 · 반목표

- 목표
  - **클라우드 세션에는 프로덕션 DB 접속 정보가 없다.** 세션의 `DATABASE_URL` 은 개발 브랜치이고, 개발 브랜치 비밀번호로는 프로덕션에 붙지 못한다.
  - **Claude 의 프로덕션 조회는 Neon MCP 로만 하고, 역할 함수를 거친다.** 통계는 `access.stats(…)`(`stats_reader` 권한), 예외 조회는 `access.support(…)`(`support_reader` 권한). 그 밖의 프로덕션 조회는 훅이 거절한다.
  - **예외 조회는 저절로 기록된다.** `access.support` 를 부르면 훅이 공개 이슈에 내용 없는 기록을 남긴다.
  - **토큰·인증 비밀·IP·User-Agent 는 예외 조회로도 나오지 않는다.** `support_reader` 의 칸 단위 권한이 막는다.
  - **Claude 에게 프로덕션 쓰기 경로가 없다.** 마이그레이션은 머지 뒤 Vercel 빌드가, 데이터 수정은 운영자가 Neon 콘솔에서 한다.
  - 접근 규칙을 `CLAUDE.md` 에 적는다(구조가 막지 못하는 부분과 이유 포함).
- 비목표
  - Neon 콘솔의 소유자 접근(운영자 본인). 기술로 막을 수 없다. 운영자는 개인정보처리자 본인이므로 처리방침의 자체 기준(23번)으로 다룬다.
  - Claude 가 쓴 앱 코드가 데이터를 읽는 것. 앱이 데이터를 쓰는 이상 막을 수 없다. PR 리뷰(Codex, `/security-review`)와 위험 경로 사람 승인으로 다룬다.
  - **Vercel 프리뷰가 DB 접속 정보를 받는 문제**(§7.1). 별도 이슈로 나눈다.
  - 자유 입력 칸 암호화, 앱 안 문의 기능(#144), 처리방침(#142), 탈퇴(#141), 방문 통계(#137).
- 반목표 (이렇게 되면 실패)
  - 세션 환경에 프로덕션 접속 정보가 남는다(`PROD_DATABASE_URL` 등).
  - 훅이 막아야 할 프로덕션 조회를 통과시킨다. 특히 `access.*` 호출 모양을 흉내 내 바깥 문장을 덧붙이는 것(`…), public."user"`)이 통과된다.
  - `stats_reader`·`support_reader` 가 `neon_superuser`·`pg_read_all_data` 에 들어간다.
  - 통계 뷰에 자유 입력 칸, 이메일·이름, IP·User-Agent, 토큰, 좌표, 사람 id, 사람별 행이 나온다.
  - 프리뷰 빌드나 사용자 컴퓨터에서 마이그레이션 스크립트가 프로덕션에 적용된다.
  - 예외 조회 기록(공개 저장소)에 회원 내용, SQL 문장, id 가 들어간다.

## 3. 제약과 확인한 사실

- **저장소가 공개(public)다.** 이슈·PR·커밋에 회원 내용을 쓰면 그대로 유출이다.
- Neon 콘솔·API 로 만든 역할은 `neon_superuser` 멤버가 되어 모든 테이블을 읽는다(DB 에서 확인). 이 설계의 역할은 SQL 로 만든다. 로그인이 없는(NOLOGIN) 역할이라 비밀번호가 없다.
- **브랜치를 만들면 역할 비밀번호도 복사된다.** 사용자가 `dev` 의 `neondb_owner` 비밀번호를 재설정했고, 옛 비밀번호는 `dev` 에서 거절되고 프로덕션에서는 그대로 통한다(2026-12-01 확인). 개발 브랜치를 다시 만들면 재설정도 다시 해야 한다.
- Neon MCP(사용자 커넥터)는 읽기 전용이고 `neondb_owner` 로 붙는다. `run_sql` 은 문장 하나만 받는다(트랜잭션 도구가 없음). 그래서 `SET LOCAL ROLE` 을 앞에 붙이는 방식은 쓸 수 없고, 역할이 소유한 SECURITY DEFINER 함수로 권한을 바꾼다(§5.4). MCP 는 Claude Code 도구 호출로만 닿으니 훅(§5.5)을 우회할 수 없다.
- Vercel 의 DB 관련 환경 변수(`DATABASE_URL` 등, Neon 통합이 관리)는 모두 **Sensitive** 라 값을 다시 읽을 수 없다(Vercel MCP 로 확인). 대상은 Production 과 Preview 다.
- `main` 은 GitHub ruleset 으로 PR·필수 검사가 강제되고 우회할 수 있는 사람이 없다(확인).
- Vercel 프로젝트에 빌드 명령 덮어쓰기가 없다. `package.json` 의 `vercel-build` 스크립트가 있으면 Vercel 이 그것을 쓴다(구현에서 빌드 로그로 확인).
- Drizzle 은 뷰는 마이그레이션에 넣어 주지만 역할·권한·함수는 만들지 않는다. `drizzle/**` 는 손으로 고치지 않는다. 그래서 역할·권한·함수는 마이그레이션 뒤에 도는 멱등 SQL 파일로 둔다(§5.3).
- Postgres 18(`dev` 확인). `GRANT … WITH INHERIT FALSE, SET TRUE` 를 쓸 수 있다. SECURITY DEFINER 함수 안에서는 `SET ROLE` 이 거절된다.
- 위험 경로(`human-approved` 필요): `src/db/schema.ts`, `drizzle/**`, `drizzle.config.ts`, `package.json`, `.env.example`, `.claude/**`, `.github/**`, `CLAUDE.md`. 이 설계로 더할 것: `scripts/migrate.mjs`, `scripts/db-access.sql`, `src/lib/db-target.ts`(§5.7).

## 4. 고른 방법과 버린 방법

### 4.1 한계 검토 (2026-12-01, 사용자 요청)

| 한계 | 해법 | 남는 것 |
|---|---|---|
| 스크립트가 환경 변수의 프로덕션 접속 정보를 읽음 | 세션에 프로덕션 접속 정보를 두지 않는다. 마이그레이션은 Vercel 프로덕션 빌드 | 없음 |
| 개발 브랜치 비밀번호 = 프로덕션 비밀번호 | `dev` 의 비밀번호 재설정(완료) | 없음 |
| 훅의 SQL 패턴 판정 | 역할 함수 + 칸 단위 권한. 훅은 호출 모양만 정확히 맞춤 | 없음 |
| 기록을 잊음 | 훅이 `access.support` 호출 뒤 자동 기록 | 기록 실패(네트워크) 때는 Claude 에게 알리고 수동 기록 |
| 프로덕션 데이터 수정 | Claude 에게 쓰기 경로 없음. 운영자가 콘솔에서 실행 | 없음 |
| Vercel 프리뷰가 DB 접속 정보를 받음 | 별도 이슈(§7.1) | 이 이슈에서는 남음 |
| Neon 콘솔(운영자) | 처리방침 자체 기준 | 남음 |
| Claude 가 쓴 앱 코드 | PR 리뷰·사람 승인 | 남음 |

### 4.2 프로덕션 마이그레이션 경로

| 안 | 결과 |
|---|---|
| 세션의 `PROD_DATABASE_URL`(1차) | 버림. 접속 정보가 세션에 있다 |
| GitHub Actions + Environment 승인 | 버림. secret 을 GitHub 에 하나 더 두고, Environment 를 `main` 으로 묶으면 "DB 먼저" 순서가 깨진다(머지 뒤 적용이라 새 코드가 먼저 배포될 수 있음) |
| **Vercel 프로덕션 빌드(`vercel-build`)** | **고름.** 새 secret 이 없다(Vercel 의 Sensitive `DATABASE_URL`). 빌드 첫 단계에서 적용하므로 새 코드가 나가기 전에 DB 가 바뀐다("DB 먼저"가 저절로). 실패하면 빌드가 실패하고 옛 배포가 그대로 돈다. 사람 통제는 머지 전 `human-approved` 라벨 |

### 4.3 프로덕션 조회 경로

| 안 | 결과 |
|---|---|
| `STATS_DATABASE_URL` 로 통계 역할 접속(1차) | 버림. 세션에 프로덕션 접속 정보가 하나 더 생기고 비밀번호 관리가 필요하다 |
| MCP `role_name` 으로 역할 지정 | 버림. Neon 이 비밀번호를 아는 역할로만 되는데, 콘솔·API 로 만든 역할은 `neon_superuser` 다 |
| 훅이 SQL 의 테이블 이름을 판정 | 버림. 빠뜨리기 쉽다 |
| **역할 소유 SECURITY DEFINER 함수 + 훅이 호출 모양만 확인** | **고름.** 권한은 DB 가 강제하고, 훅 판정은 고정된 모양 하나라 단단하다 |

## 5. 설계

### 5.1 DB 연결

| 어디 | `DATABASE_URL` | 하는 일 |
|---|---|---|
| 클라우드 세션 | 개발 브랜치 `dev`(구조만 복사, 비밀번호 재설정) | 개발 서버, 테스트 계정, 마이그레이션 시험, 개발 브랜치 되돌리기 |
| Vercel Production | 프로덕션 `main`(Sensitive) | 앱, 빌드 때 마이그레이션 |
| Vercel Preview | Neon 통합이 정함 | 앱(마이그레이션 안 함) |
| 사용자 컴퓨터 `.env.local` | 사용자가 정함(아마 프로덕션) | 이 설계의 명령은 돌지 않음(§5.2 안전장치) |

- 사용자는 클라우드 환경에서 `PROD_DATABASE_URL` 을 **지운다**(1차 설계 때 넣은 것). `STATS_DATABASE_URL` 은 만들지 않는다.
- `.env.example` 에는 `DATABASE_URL` 하나만 두고 "클라우드 세션은 개발 브랜치, 프로덕션 값은 Vercel 에만"이라고 주석을 단다.

### 5.2 마이그레이션 (`scripts/migrate.mjs`)

모든 마이그레이션 적용은 이 스크립트 하나로 한다. 순서: `drizzle-kit migrate`(드리즐 마이그레이션) → `scripts/db-access.sql`(역할·권한·함수, 멱등).

- **배포 모드** `node scripts/migrate.mjs --deploy`(`vercel-build` 가 부름): `VERCEL_ENV === "production"` 일 때만 적용한다. 그 밖(`preview`, 없음)은 "프리뷰라 건너뜀" 한 줄을 내고 성공으로 끝낸다(빌드는 계속). 적용 대상은 그 빌드의 `DATABASE_URL`.
- **개발 모드** `npm run db:migrate`(세션): `DATABASE_URL` 의 호스트가 **개발 브랜치 엔드포인트 허용 목록**(`ep-floral-tooth-a1iadxpy`, 풀러 포함)에 있을 때만 적용한다. 아니면 멈춘다. 그래서 사용자 컴퓨터(`DATABASE_URL` 이 프로덕션)에서는 돌지 않는다. 개발 브랜치 호스트는 회원 데이터가 없어 공개 저장소에 적어도 된다. 프로덕션 호스트는 저장소에 적지 않는다.
- `package.json`: `"vercel-build": "node scripts/migrate.mjs --deploy && next build"`, `"db:migrate": "node scripts/migrate.mjs"`, `"db:reset:dev": "node scripts/db-reset-dev.mjs"`. `build` 는 `next build` 그대로(CI 는 DB 없이 빌드).
- `drizzle.config.ts` 는 `DATABASE_URL` 을 그대로 읽는다. 대상 판정은 `migrate.mjs` 가 drizzle-kit 을 부르기 전에 한다. 직접 `npx drizzle-kit migrate` 를 부르는 길은 `.claude/settings.json` 의 기존 `ask` 규칙과 `CLAUDE.md` 가 막는다. 세션에서 그 길로 가도 대상은 개발 브랜치다.
- 시작할 때 대상 호스트를 한 줄 출력한다(비밀번호 빼고). Vercel 빌드 로그에서 적용 여부를 확인할 수 있게, 적용한 마이그레이션 이름도 출력한다.
- **개발 브랜치 되돌리기** `npm run db:reset:dev`: 같은 허용 목록 검사 → `stats`·`access`·`drizzle`·`public` 스키마를 지우고 `public` 을 다시 만든다(`AUTHORIZATION pg_database_owner`, `GRANT USAGE … TO PUBLIC`) → `npm run db:migrate`. 마이그레이션을 다시 만들거나 PR 을 버리거나 세션끼리 꼬였을 때 Claude 가 쓴다. `neon_auth` 는 건드리지 않는다.
- 첫 적용 시험: 같은 마이그레이션을 개발 브랜치에 먼저 적용하고(`db:migrate`), 그다음 `db:reset:dev` 로 처음부터 다시 적용해 빈 DB 에서도 되는지 본다.

**마이그레이션 PR 절차가 바뀐다**(`CLAUDE.md` '작업 흐름'):
- 지금: `human-approved` → 세션이 `db:migrate`(프로덕션) → 자동 머지.
- 바뀜: PR 전에 세션이 개발 브랜치에 적용해 본다 → `human-approved` → 머지 → Vercel 프로덕션 빌드가 적용 → 세션이 빌드 로그(적용한 마이그레이션 이름)와 READY 를 확인한다. 실패하면 빌드가 실패하고 옛 배포가 그대로 돈다. 고친 PR 을 다시 낸다.
- **칸·테이블 삭제는 PR 두 개로 나눈다.** 빌드가 마이그레이션을 먼저 적용하므로 "코드 먼저"는 1) 코드에서 그 칸을 쓰지 않게 하고 `schema.ts` 에는 남긴 PR, 2) READY 를 본 뒤 `schema.ts` 에서 지워 삭제 마이그레이션을 만든 PR 이다. 기본값 없는 NOT NULL 칸을 지울 때는 1) 에 NOT NULL 을 푸는 마이그레이션을 함께 넣는다. 이 규칙은 `CLAUDE.md` 의 "칸·테이블 삭제는 코드 먼저" 절을 고쳐 적는다.
- '적용 안 된 마이그레이션' 절(`docs/status.md`)은 필요 없어진다. 머지가 곧 적용이기 때문이다.
- 롤백(Instant Rollback)은 마이그레이션을 돌리지 않는다(지금과 같음). "옛 코드와 새 DB" 판정은 그대로 한다.
- 두 프로덕션 빌드가 동시에 마이그레이션을 돌리는 경우는 드물다(머지가 몰릴 때). Drizzle 은 잠금을 걸지 않으니, 마이그레이션 PR 은 하나씩 머지한다는 지금 규칙을 유지한다.

### 5.3 역할·권한·함수 (`scripts/db-access.sql`)

멱등(여러 번 돌려도 같은 결과)인 SQL 하나. 마이그레이션 뒤 매번 돈다. 프로덕션은 빌드가, 개발 브랜치는 `db:migrate` 가 적용한다. 사용자가 SQL 을 실행할 일은 없다.

- 스키마: `access`(함수만 둔다). `stats` 는 드리즐 마이그레이션이 만든다(§5.6).
- 역할(없으면 만든다, `NOLOGIN`):
  - `stats_reader`: `USAGE ON SCHEMA stats`, `SELECT ON ALL TABLES IN SCHEMA stats`, `ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA stats GRANT SELECT ON TABLES`. `drizzle.__drizzle_migrations` 의 `SELECT`(적용 기록 확인용, 회원 정보 아님).
  - `support_reader`: `USAGE ON SCHEMA public`. 칸 단위 `SELECT` — **허용**: `user`(전부), `session`(`id`·`user_id`·`expires_at`·`created_at`·`updated_at`), `trips`(`invite_token_hash` 빼고 전부), `trip_members`·`trip_record_companions`·`places`·`schedule_items`·`trip_bases`·`trip_budgets`·`trip_personal_budgets`·`budget_items`(전부), 그리고 `stats` 의 통계 뷰. **권한 없음**: `account`, `verification`, `session` 의 `token`·`ip_address`·`user_agent`, `trips.invite_token_hash`, `neon_auth` 전부. 새 테이블은 기본으로 권한이 없다(필요하면 이 파일에 더하는 PR).
  - 두 역할 모두 `GRANT <역할> TO neondb_owner WITH INHERIT FALSE, SET TRUE`. 함수 소유자를 넘기려면 필요하다. 소유자가 두 역할의 권한을 저절로 물려받지는 않는다.
  - 함수 소유자가 되려면 `access` 에 `CREATE` 가 필요하므로 두 역할에 준다.
- 함수:
  - `access.stats(q text) RETURNS SETOF json` — `SECURITY DEFINER`, 소유자 `stats_reader`, `SET search_path = stats, pg_catalog`. 본문: `RETURN QUERY EXECUTE format('select row_to_json(t) from (%s) t', q)`.
  - `access.support(q text) RETURNS SETOF json` — 같은 모양, 소유자 `support_reader`, `SET search_path = public, pg_catalog`.
  - 두 함수 모두 `REVOKE EXECUTE … FROM PUBLIC`, `GRANT EXECUTE … TO neondb_owner`.
  - `CREATE OR REPLACE` 로 멱등. 소유자 넘기기(`ALTER FUNCTION … OWNER TO`)도 매번 한다.
- 이 함수는 넘겨받은 SQL 을 실행하지만, **소유 역할의 권한으로만** 돈다. 그래서 무엇을 넣든 그 역할이 읽을 수 있는 것만 나온다. 바깥에서 `SET ROLE` 로 빠져나갈 수 없다(SECURITY DEFINER 안에서 거절).

### 5.4 Claude 의 프로덕션 조회 (Neon MCP)

- 통계: `run_sql`(프로젝트 `round-haze-44237754`, `branch_id` 없음 = `main`)에 `select * from access.stats($q$select * from stats.totals$q$)`. 지역 이름은 Claude 가 `src/lib/region-table.ts` 로 붙인다.
- 예외 조회(문의·장애): `select * from access.support($q$…$q$)`. 넘겨받은 문의가 승인이고 따로 묻지 않는다. 해결에 필요한 줄·칸만 쓴다. 자유 입력 칸은 문제를 푸는 데 꼭 필요할 때만 본다.
- 구조 확인: `describe_table_schema`, `get_database_tables`, `compare_database_schema` 같은 구조 도구는 그대로 쓴다(데이터 없음).
- 데이터 수정: Claude 가 SQL 과 쉬운 말 설명("그 여행의 지출 1줄 금액을 바꿉니다")을 대화에 준비하고, **운영자가 Neon 콘솔 SQL 편집기에서 실행한다.** 바꾸기 전 값을 함께 남겨 되돌릴 수 있게 한다.

### 5.5 훅 (`.claude/hooks/neon-guard.mjs`, `.claude/settings.json`)

Claude Code 기본 기능인 훅을 쓴다(정리 원칙: 공식 도구). 파일 맨 위에 왜 필요한지 한 줄을 적는다.

**PreToolUse, matcher `mcp__Neon__.*`** — 판정을 순수 함수 `decideNeonCall(toolName, toolInput)` 로 두고 테스트한다.
- 대상 브랜치: `tool_input.branch_id` 가 **개발 브랜치 id(`br-wispy-wind-a1ctnjmj`)** 면 모두 허용한다. 없거나 그 밖이면(`main`, 프리뷰 복사본, 미래의 브랜치) 보호 대상이다.
- 보호 대상에서:
  - `tool_input` 에 SQL 을 담는 칸(`sql`, `query` 등 문자열)이 있으면, 그 값이 **정확히** `select * from access.stats($tag$…$tag$)` 또는 `access.support(…)` 모양이어야 한다. 앞뒤 공백과 끝의 `;` 만 허용한다. 안쪽 본문에 같은 `$tag$` 가 다시 나오면 거절한다. 아니면 거절하고, 사유를 한국어로 돌려준다("프로덕션은 access.stats / access.support 로만 조회합니다").
  - 로그·쿼리 문장을 돌려주는 도구는 거절한다: `list_slow_queries`, `explain_sql_statement`, `query_logs`, `query_loki_logs`, `list_log_field_values`, 그리고 `run_sql_transaction` 류.
  - `role_name` 이 있으면 거절한다.
  - 그 밖의 도구(구조·브랜치·프로젝트 정보)는 허용한다.
- 판정할 수 없는 입력(JSON 파싱 실패 등)은 거절한다.

**PostToolUse, matcher `mcp__Neon__run_sql`** — 보호 대상에서 `access.support` 를 불렀으면 '원본 조회 기록' 이슈에 댓글을 단다(`gh api`).
- 적는 것: 시각(UTC), "지원 조회", 안쪽 SQL 에서 찾은 테이블 이름(가장 잘 찾는 만큼), 돌려받은 줄 수, 세션 링크(있으면).
- **적지 않는 것: SQL 문장, 값, id.**
- 이슈 번호는 훅 파일의 상수. 실패하면(네트워크, `gh` 없음) Claude 에게 "자동 기록 실패, 직접 기록하라"는 메시지를 돌려준다(exit 2 피드백).
- Claude 는 해결한 뒤 같은 이슈에 사유(문의 / 장애)와 조치(PR 링크 / 운영자 데이터 수정 / 답변만)를 한 줄 더 단다(`CLAUDE.md` 규칙).

훅은 사용자 컴퓨터의 Claude Code 에서도 돈다(저장소 설정). `gh` 가 없으면 위처럼 수동 기록으로 넘어간다. 판정(PreToolUse)은 `node` 만 쓴다.

### 5.6 통계 뷰 (`stats` 스키마)

`src/db/schema.ts` 에 `pgSchema("stats")` 와 뷰들을 정의하고 `npm run db:generate` 로 마이그레이션을 만든다. 원칙:

- 출력은 개수·비율·분포뿐이다. 사람 id, 여행 id, 자유 입력 칸, 좌표, 이메일·이름, IP·User-Agent, 토큰, 금액은 출력 칸에 없다. 계산 안에서 id 로 묶는 것은 괜찮다.
- 날짜로 나누는 표는 **주 단위 이상**, 이탈(퍼널) 코호트는 **월 단위**로 묶는다(제 판단: 사용자가 적어 주 단위 코호트는 한 사람의 진행이 그대로 보인다). 작은 숫자를 가리는 처리는 하지 않는다(지금 규모에서는 통계가 거의 다 가려진다).
- 떼어 낸 기록(`trips.detached_at IS NOT NULL`)은 여행 수에서 따로 센다.
- `security_invoker` 를 켜지 않는다(뷰 소유자 권한으로 실행되어야 `stats_reader` 가 바탕 테이블 권한 없이 집계만 본다).
- 0 으로 나누면 null.

| 뷰 | 칸 | 내용 |
|---|---|---|
| `stats.totals` | `metric`, `value` | 가입자, 여행(기록 제외), 기록, 장소, 일정, 지출 항목, 함께하는 사람(멤버 행) 수, 1인당 여행·장소 평균 |
| `stats.weekly_signups` | `week`, `signups` | 주별 가입 수 |
| `stats.active_users` | `window_days`, `users` | 최근 7일·30일 활동한 사람 수(`session.updated_at`, 만료돼 지워진 세션은 빠지니 근삿값) |
| `stats.feature_usage` | `feature`, `trips`, `share` | 기능을 쓴 여행 수·비율: 함께하는 사람, 초대 링크, 예산, 내 돈 예산, 나만 일정, 지출 기록, 숙소 |
| `stats.trip_length` | `days_bucket`, `trips` | 여행 기간 분포(1, 2–3, 4–7, 8–14, 15+ 일) |
| `stats.trip_countries` | `country_code`, `trips` | 여행 나라 분포(없음 포함) |
| `stats.place_regions` | `country_place_id`, `region_place_id`, `places` | 장소 지역 분포(Place ID 기준) + 지역이 비어 있는 장소 수(#134 시작 전 확인용) |
| `stats.place_categories` | `category`, `places` | 장소 분류 분포 |
| `stats.budget_setup` | `mode`, `currency`, `trips` | 예산 방식·통화 분포 |
| `stats.funnel` | `cohort_month`, `signed_up`, `made_trip`, `added_place`, `invited` | 월별 가입 코호트의 단계별 사람 수(여행을 만듦 → 장소를 넣음 → 함께하는 사람이 생김) |

- 뷰가 참조하는 칸을 지우거나 타입을 바꾸는 뒤의 마이그레이션은 실패한다(Postgres 의존성). 같은 마이그레이션에서 뷰를 고쳐야 한다. drizzle-kit 이 뷰를 바꿀 때 무엇을 만드는지 구현에서 확인해 `docs/status.md` 에 적는다.
- 통계 뷰만 다시 만드는 `DROP VIEW` 는 데이터가 사라지지 않으므로 '파괴적 마이그레이션'에 넣지 않는다(`CLAUDE.md` 에 적음). `human-approved` 는 그대로 필요하다.

### 5.7 규칙과 문서

`CLAUDE.md`:
- 환경: 세션의 `DATABASE_URL` 은 개발 브랜치(회원 데이터 없음, 비밀번호 따로)이고, 프로덕션 접속 정보는 Vercel 에만 있다. 개발 브랜치를 다시 만들면 `neondb_owner` 비밀번호를 재설정하고 `scripts/migrate.mjs` 의 허용 목록을 고친다. Vercel 프리뷰 브랜치(`preview/*`)는 회원 데이터 복사본이다.
- 명령: `db:migrate`(개발 브랜치 전용), `db:reset:dev`, `vercel-build`(배포 전용).
- 프로덕션 조회 규칙: §5.4 그대로. 구조가 막는 것(훅·역할)과 규칙으로만 지키는 것(자유 입력 칸은 꼭 필요할 때만, 대화에 원본을 통째로 옮기지 않기, 해결 뒤 사유·조치 기록)을 나눠 적는다.
- 데이터 수정: 운영자가 콘솔에서 실행.
- 작업 흐름의 마이그레이션 PR(§5.2)과 "칸·테이블 삭제는 PR 두 개".
- 위험 경로 목록에 `scripts/migrate.mjs`, `scripts/db-access.sql`, `src/lib/db-target.ts` 를 더한다. 기준인 `.github/scripts/human-gate.mjs` 도 고친다(테스트 `.github/scripts/*.test.mjs` 포함).

`docs/status.md`:
- '다음 할 일' 의 "#139 가 끝나기 전에도…" 줄을 지운다.
- '로그인한 화면의 브라우저 확인'·'소유권 브라우저 확인'을 개발 브랜치 기준으로 고친다. 프로덕션이 아니니 넣기·지우기 SQL 확인 절차가 필요 없다.
- '알아 둘 것': 개발 브랜치(schema-only 에는 적용 기록이 없음 → `db:reset:dev`, 비밀번호 재설정), 뷰 의존성, 역할 함수 쓰는 법, 훅이 거절했을 때 할 일.
- '적용 안 된 마이그레이션' 절 규칙은 없앤다.

이슈:
- '원본 조회 기록'(새로 만든다): 기록 형식, "저장소가 공개라 회원 내용·SQL·id 를 쓰지 않는다".
- 프리뷰 이슈(§7.1).

## 6. 진행 순서와 사람이 할 일

### 진행 상황 (설계 세션, 2026-12-01)

- 사용자가 `dev`(`br-wispy-wind-a1ctnjmj`, 호스트 `ep-floral-tooth-a1iadxpy-pooler.ap-southeast-1.aws.neon.tech`, schema-only, 자동 삭제 없음)를 만들었다. `public` 구조는 `main` 과 같고 회원 데이터는 0줄이다.
- 프로덕션의 적용 기록 13줄(0000–0012)을 `dev` 에 넣었다. `drizzle-kit migrate` 가 아무것도 다시 적용하지 않는 것을 확인했다.
- 사용자가 `dev` 의 `neondb_owner` 비밀번호를 재설정하고 클라우드 환경 `DATABASE_URL` 을 새 `dev` 주소로 바꿨다. 옛 비밀번호는 `dev` 에서 거절되고 프로덕션에서는 통한다.
- 사용자가 클라우드 환경에 `PROD_DATABASE_URL` 을 넣었다(1차 설계). **2차 설계에서는 지운다**(아래 1).

### 순서

1. **사용자: 클라우드 환경에서 `PROD_DATABASE_URL` 을 지운다.** 새 세션부터 반영된다.
2. 새 세션(구현): 시작할 때 `DATABASE_URL` 이 `ep-floral-tooth-…`(dev)이고 `PROD_DATABASE_URL` 이 없는지 확인한다.
3. 구현 PR: `db-target`·`migrate.mjs`·`db-reset-dev.mjs`·`db-access.sql`, 통계 뷰 마이그레이션, 훅, `human-gate.mjs`, `CLAUDE.md`·`docs/status.md`. 개발 브랜치에서 모두 시험한다(훅은 dev id 를 일부러 보호 대상으로 바꾼 테스트 입력으로 시험).
4. 리뷰(`/code-review`, `/security-review`, Codex) → **사용자: `human-approved`** → 머지.
5. Vercel 프로덕션 빌드가 마이그레이션 0013 과 `db-access.sql` 을 적용한다. 세션이 빌드 로그와 READY 를 확인한다. 그다음 MCP 로 `select * from access.stats($q$select * from stats.totals$q$)` 가 되는지, `select * from access.support($q$select token from session limit 1$q$)` 가 권한 오류인지, 훅이 `select count(*) from "user"` 를 거절하는지 본다. 결과는 PR 댓글로 남긴다.
6. `docs/status.md` 정리, #139 닫기.

### 옛 코드와 새 DB (PR 본문에 옮긴다)

1. 적용부터 새 배포 READY 까지: **안전.** 새 스키마 `stats`·`access`, 뷰, 역할, 함수만 더한다. 옛 코드는 이것들을 모른다.
2. 옛 배포로 되돌릴 때: **안전.** 옛 코드는 이것들을 읽지 않는다. 다만 옛 배포의 `package.json` 에는 `vercel-build` 가 없으므로, 롤백 뒤의 새 프로덕션 빌드(옛 커밋을 다시 배포하는 경우)는 마이그레이션을 돌리지 않는다. 이건 지금과 같다. 롤백 금지선이 아니다.
- 파괴적 여부: 아님.

## 7. 남는 것과 나눈 것

### 7.1 Vercel 프리뷰 (별도 이슈)

Vercel 의 `DATABASE_URL` 은 Preview 에도 걸려 있다. 프리뷰 빌드는 Neon 통합이 만든 `preview/*` 브랜치(프로덕션 데이터 복사본)나 프로덕션 접속 정보를 받는다. `vercel.json` 이 세션·Dependabot 브랜치의 프리뷰를 막지만, Vercel 은 push 된 커밋의 `vercel.json` 을 읽으므로 브랜치에서 그 줄을 고치면 프리뷰가 돈다. Vercel MCP 의 배포 만들기 도구도 같은 길이다. 할 일 후보: Preview 의 DB 를 개발 브랜치로 바꾸기(통합이 관리하는 변수라 바꿀 수 있는지 사용자 화면 확인), Neon 통합의 프리뷰 브랜치 끄기, 훅으로 Vercel MCP 의 배포·환경 변수 도구 막기. #141·#142(파기·보관)와도 이어진다.

### 7.2 구조가 막지 못하는 것

- Neon 콘솔의 소유자 접근(운영자 본인).
- 앱 코드(빌드 때 도는 코드 포함)가 `DATABASE_URL` 로 데이터를 읽거나 내보내는 것. PR 리뷰와 위험 경로 사람 승인으로 다룬다. `scripts/migrate.mjs`·`db-access.sql`·`db-target.ts` 는 위험 경로로 넣는다.
- 규칙으로만 지키는 것: 자유 입력 칸 최소 조회, 대화에 원본을 통째로 옮기지 않기, 해결 뒤 사유·조치 기록.

## 8. 빌더에게 맡긴 것

- 뷰의 정확한 SQL, 이름 다듬기, 퍼널 단계의 세부 정의(§5.6 원칙 안에서).
- `migrate.mjs` 가 drizzle-kit 을 부르는 방법(자식 프로세스 / drizzle-orm migrator 직접). 조건: 적용한 마이그레이션 이름을 출력할 것.
- 훅의 테이블 이름 추출 방법(기록용, 판정에는 쓰지 않음).
- `CLAUDE.md`·`docs/status.md` 의 문구.

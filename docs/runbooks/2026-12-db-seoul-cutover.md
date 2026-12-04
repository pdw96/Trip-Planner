# DB 서울 전환 런북 (#146)

Neon(싱가포르) 프로덕션 DB 를 Cloud SQL(서울)로 옮기고 앱을 그쪽으로 돌린다.

> **2026-12-04 실행함**(쓰기 멈춤 14:52 → 전환 배포 READY 15:24 KST, 약 32분). 그날 고친 것은 각 단계에 '실행에서 고침' 으로 적었다. 결과 기록은 #146 댓글. 설계 `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md` §5.7, 계획 Task 8.

- **누가**: 운영자가 실행한다(Cloud Shell, Neon 콘솔, Vercel 대시보드). 세션은 단계마다 확인한다(Vercel 배포·로그, 통계 주소, 읽기 전용 GCP 커넥터).
- **언제**: 평일 새벽(회원이 적은 때), 자동 백업 창(01:00–05:00 KST) 이 끝난 **05시 뒤**에 시작한다. 창 안에서 하면 6단계 주문형 백업이 자동 백업과 겹쳐 기다리거나 실패한다. 전체 30~60분, 그중 쓰기가 막히는 시간은 2단계부터 8단계 확인까지 15~30분.
- **세션에 붙이는 것**: 숫자(행 수), `같음`/`다름`, 오류 문구에서 값이 없는 부분, 칸 이름만. 접속 문자열·연결 이름·이메일·IP·회원 값은 붙이지 않는다(저장소가 공개, 세션 기록이 남는다).
- 셸 명령의 `my-…` 자리는 실제 값으로 바꾼다. 비밀 값은 `read -rs` 로 넣어 화면과 셸 기록에 남지 않게 한다.

## 0. 전날까지 (운영자 + 세션)

1. **Vercel OIDC**: Vercel 프로젝트 → Settings → Security → "Secure Backend Access with OIDC Federation" 이 **Enabled**, Issuer Mode 가 **Team** 인지 본다(Terraform 의 Workload Identity 공급자가 `oidc.vercel.com/<팀>` 발급자만 받는다). 꺼져 있으면 전환 빌드가 Cloud SQL 에 붙지 못한다. 세션의 Vercel 도구로는 이 설정이 보이지 않는다.
2. **백업 위치**: 콘솔 → Cloud SQL → 인스턴스 → 백업 탭의 설정 "위치" 가 `asia-northeast3` 인지(#146 백업 위치 PR 적용 뒤). "멀티 리전: 기본값" 이면 전환하지 않는다 — 회원 데이터 백업이 한국 밖(asia 멀티 리전)에 생긴다.
3. **Cloud SQL 백업**: 콘솔 → Cloud SQL → 인스턴스 → 백업 탭에 성공한 자동 백업이 있는지. 2026-12-03 의 첫 자동 백업(시점 복원을 켜며 만든 것)은 콘솔에 성공으로 보였고, System Event 에는 그 시간대가 `STATUS_ATTEMPT_FAILED` 로 찍혔다. 콘솔의 백업 목록 상태로 판단한다. 성공한 백업이 하나도 없으면 전환하지 않고 원인을 먼저 본다(6단계의 주문형 백업이 실패해도 같다).
4. **main 머지 멈춤**: 전환이 끝날 때까지 PR 머지를 하지 않는다. 열린 PR 의 자동 머지를 끈다. 쓰기 멈춤 중에 마이그레이션 PR 이 머지되면 읽기 전용 Neon 에 적용하려다 빌드가 실패한다.
5. **세션**: 새 세션에 "#146 전환 진행" 을 맡긴다. 세션은 시작할 때 통계 주소 숫자를 받아 둔다.

## 1. 도구 준비 (Cloud Shell)

Cloud Shell 은 홈 폴더만 남는다. `apt` 로 깐 것은 다시 열면 사라지니 전환하는 날 연 세션에서 한다.

```sh
export PATH="$HOME/bin:$PATH" && cd ~/Trip-Planner && git pull && cd ~
# psql·pg_dump 18(Neon 이 18 이라 pg_dump 가 18 이상이어야 한다). PostgreSQL 공식 apt 저장소.
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -fsSo /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
. /etc/os-release && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list
sudo apt-get update -qq && sudo apt-get install -y postgresql-client-18
export PATH="/usr/lib/postgresql/18/bin:$PATH" && pg_dump --version && psql --version   # → 둘 다 18.x. 16 이면 설치가 안 된 것(Cloud Shell 기본은 16)
# Cloud SQL Auth Proxy v2. 이미 있으면 건너뛴다.
command -v cloud-sql-proxy || { curl -fsSLo ~/bin/cloud-sql-proxy https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.14.3/cloud-sql-proxy.linux.amd64 && chmod +x ~/bin/cloud-sql-proxy; }
cloud-sql-proxy --version
```

실행에서 고침: `-qq` 를 주면 설치 실패가 화면에 안 보인다(2026-12-04 에 18 이 깔리지 않은 채 16 이 쓰였다 — 18 서버를 16 `pg_dump` 로는 덤프하지 못한다). 버전 줄로 확인한다. `export PATH` 는 이 터미널에만 남으니 이후 단계를 같은 터미널에서 한다. Cloud Shell 에는 Auth Proxy 가 이미 깔려 있다(2.28).

`gcloud sql connect` 는 쓰지 않는다. 인스턴스에 내 IP 를 승인된 네트워크로 잠시 더한다(`infra/README.md` '지키는 것').

작업 폴더와 행 수 세기 SQL(테이블 이름과 개수만 나온다):

```sh
mkdir -m 700 -p ~/cutover && cd ~/cutover
cat > counts.sql <<'SQL'
\pset tuples_only on
\pset format unaligned
SELECT format('SELECT %L || '' '' || count(*) FROM %I.%I', n.nspname || '.' || c.relname, n.nspname, c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname IN ('public', 'drizzle')
ORDER BY n.nspname, c.relname
\gexec
SQL
```

## 2. 쓰기 멈춤 (Neon)

Neon 콘솔 → 프로젝트 → Connect → 브랜치 `main`, **Connection pooling 끔**(직접 연결) → 접속 문자열 복사.

```sh
read -rs NEON_URL   # 붙여 넣고 Enter. 화면에 안 보인다.
psql "$NEON_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
SELECT format('ALTER DATABASE %I SET default_transaction_read_only = on', current_database()) \gexec
SQL
# 이 시각 뒤에 열린 연결은 모두 읽기 전용이다. 그 전에 열린 연결(앱의 풀)은 옛 설정이라 끊는다.
FREEZE_AT=$(psql "$NEON_URL" -XAtc 'SELECT now()')
psql "$NEON_URL" -XAtc "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = current_database() AND usename = current_user AND pid <> pg_backend_pid() AND backend_start < '$FREEZE_AT'"
```

확인 두 가지:

```sh
psql "$NEON_URL" -X -c 'CREATE TEMP TABLE ro_check ()'
# → ERROR: cannot execute CREATE TABLE in a read-only transaction 이 나와야 한다
psql "$NEON_URL" -XAtc "SELECT usename = current_user AS same_role, count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid() AND backend_start < '$FREEZE_AT' GROUP BY 1"
# → 아무 줄도 없어야 한다(멈춤 전에 열린 연결이 역할과 상관없이 남지 않음).
#   f 줄이 있으면 앱이 다른 역할로 붙어 있을 수 있다 — 멈추고 세션에 숫자를 알린다.
```

실행에서 고침: 2026-12-04 에 `f|1` 이 나왔다. 역할 `neon_auth`(Neon Auth 기능의 내부 연결, `pgbouncer` 경유, idle)였고, 앱은 `neon_auth` 를 쓰지 않으며 이 역할은 `public`·`drizzle` 테이블에 쓰기 권한이 없었다(0개). 이렇게 확인한다:

```sh
psql "$NEON_URL" -XAc "SELECT usename, application_name, state FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid() AND backend_start < '$FREEZE_AT'"
psql "$NEON_URL" -XAtc "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','drizzle') AND (has_table_privilege('neon_auth', format('%I.%I', schemaname, tablename), 'INSERT') OR has_table_privilege('neon_auth', format('%I.%I', schemaname, tablename), 'UPDATE') OR has_table_privilege('neon_auth', format('%I.%I', schemaname, tablename), 'DELETE'))"   # → 0
```

접속 문자열은 Neon 콘솔 → Connect 에서 브랜치 `main`, **Connection pooling 끔**(호스트에 `-pooler` 가 없어야 한다). `read -rs` 는 붙여 넣어도 아무것도 안 보이는 게 정상이다.

세션에 "멈춤 끝" 을 알린다. 지금부터 앱의 저장·로그인은 실패하고 읽기는 된다.

## 3. 덤프 (Neon → Cloud Shell)

`public`·`drizzle` 스키마만(`neon_auth` 등 Neon 것은 빼고), 소유자·권한 없이, **COPY 형식**(기본값. `--inserts`·`--column-inserts` 를 쓰지 않는다 — 회원 값이 문장에 들어가 지울 수 없는 접속기록 버킷에 남는다).

```sh
pg_dump "$NEON_URL" --schema=public --schema=drizzle --no-owner --no-privileges -f dump.sql
psql "$NEON_URL" -X -q -f counts.sql > neon-counts.txt
# pg_dump 는 --schema=public 을 주면 CREATE SCHEMA public 을 쓴다. Cloud SQL 에는 이미 있어(소유자 = 앱 역할) 그 한 줄만 뺀다.
test "$(grep -c '^CREATE SCHEMA public;$' dump.sql)" = 1 && sed -i '/^CREATE SCHEMA public;$/d' dump.sql && echo 뺌
grep -c '^INSERT ' dump.sql            # → 0
grep -c '^COPY ' dump.sql; wc -l < neon-counts.txt   # → 두 숫자가 같다(테이블 수)
psql "$NEON_URL" -XAtc "SELECT datcollate FROM pg_database WHERE datname = current_database()"
```

세션에 붙일 것: `neon-counts.txt` 내용(테이블 이름과 개수), 위 숫자들, 정렬 규칙(collation) 이름.

## 4. 복원 (Cloud Shell → Cloud SQL, 운영자 IAM 사용자)

운영자 IAM 사용자로 붙어 앱 역할로 바꾼 뒤(`SET ROLE`) 복원한다. 덤프가 `--no-owner` 라 만든 객체는 실행 역할 소유가 되므로 테이블·시퀀스·`drizzle` 스키마가 앱 역할 소유가 된다(설계 §5.3: 앱과 마이그레이션이 같은 소유자 역할). 접속은 운영자 계정이라 pgAudit 이 문장(`COPY … FROM stdin`)·시각을 남기고, 값은 남지 않는다(`pgaudit.log_parameter = off`, COPY 의 데이터는 문장이 아님).

```sh
TF="terraform -chdir=$HOME/Trip-Planner/infra"
CONN=$($TF output -raw cloud_sql_instance_connection_name)
APP_ROLE=$($TF output -raw cloud_sql_iam_user)
cloud-sql-proxy --auto-iam-authn --port 5432 "$CONN" > proxy.log 2>&1 &
sleep 5 && tail -n 3 proxy.log        # "ready for new connections"
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=$($TF output -raw cloud_sql_database) PGUSER=$(gcloud config get account) PGSSLMODE=disable
psql -XAtc "SELECT current_user = '$PGUSER', count(*) FROM pg_tables WHERE schemaname IN ('public', 'drizzle')"
# → t|0 (운영자로 붙었고, 아직 빈 DB)
psql -X -v ON_ERROR_STOP=1 --single-transaction -q -c "SET ROLE \"$APP_ROLE\"" -f dump.sql -c 'SET client_min_messages = error' -c 'ANALYZE'
echo "복원 종료 코드 $?"              # → 0(앞에 set_config·setval 출력이 나오는 것은 정상). 아니면 한 트랜잭션이라 아무것도 남지 않는다. 오류 줄에서 값 없는 부분만 세션에.
# ANALYZE 는 통계를 새로 만든다. 시스템 표의 "permission denied to analyze" 경고는 숨긴다(앱 역할이 소유자가 아니라 건너뜀).
```

실행에서 고침: Auth Proxy 2.28 은 `--auto-iam-authn` 과 `--gcloud-auth` 를 함께 받지 않는다. Cloud Shell 은 로그인한 계정이 기본 자격 증명(ADC)이라 `--auto-iam-authn` 만으로 된다(안 되면 `gcloud auth application-default login`).

로컬 Postgres 16 에서 같은 명령(앱 역할이 DB·`public` 소유자, 운영자가 앱 역할 멤버이고 슈퍼유저 아님)으로 미리 해 봤다(2026-12-03 세션): 모든 테이블·색인·시퀀스와 두 스키마가 앱 역할 소유, 행 수 같음. 9단계 3의 비우기도 확인했다: `public` 에 슈퍼유저 소유 함수(pgaudit 대신)를 두고 비우면 테이블·시퀀스 0, 함수는 남음, 다시 복원 성공. 2단계의 멈춤·확인 명령도 같은 날 로컬에서 돌려 봤다.

## 5. 확인 (Cloud SQL)

```sh
psql -X -q -f counts.sql > sql-counts.txt && diff neon-counts.txt sql-counts.txt && echo 같음
# 앱 역할이 아닌 소유자: 0 이어야 한다
psql -XAtc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public', 'drizzle') AND pg_get_userbyid(c.relowner) <> '$APP_ROLE'"
psql -XAtc "SELECT count(*) FROM pg_namespace WHERE nspname IN ('public', 'drizzle') AND pg_get_userbyid(nspowner) = '$APP_ROLE'"   # → 2
# 앱 역할로 읽힘
psql -XAtc "SET ROLE \"$APP_ROLE\"; SELECT count(*) FROM drizzle.__drizzle_migrations"
# 마이그레이션 기록이 저장소와 맞음 → 전환 빌드가 "migrate: 적용할 것 없음" 을 낸다
psql -XAtc "SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations"
jq '(.entries | length), .entries[-1].when' ~/Trip-Planner/drizzle/meta/_journal.json   # → 같은 두 숫자
psql -XAtc "SELECT datcollate FROM pg_database WHERE datname = current_database()"
```

세션에 붙일 것: `같음`, 숫자들, 정렬 규칙 이름. 정렬 규칙이 Neon 과 다르면(Neon `C.UTF-8`·Cloud SQL `en_US.UTF8` 같은) 이름순 정렬이 조금 달라질 수 있다(함께한 사람 목록의 이름순 등). 기능에는 영향이 없어 멈추지 않는다.

`diff` 가 다르면 멈추고 세션에 다른 줄의 테이블 이름과 두 숫자를 알린다(되돌리기 9단계).

## 6. 백업과 덤프 파일 지우기

```sh
gcloud sql backups create --instance="${CONN##*:}" --location=asia-northeast3 --description="cutover #146"
gcloud sql backups list --instance="${CONN##*:}" --limit=3   # 방금 것이 SUCCESSFUL, 유형 ON_DEMAND, 위치 asia-northeast3
rm -f dump.sql && unset NEON_URL
```

백업이 실패하면 전환하지 않는다(0단계 3). **주문형 백업은 자동 백업 보관 개수(8개)에 들지 않아 지울 때까지 남는다.** 전환 뒤 자동 백업이 세 번 성공하면 콘솔 백업 탭에서 이 백업을 지우고 세션에 알린다(처리방침 #142 에 적을 '백업에 남는 기간'을 자동 백업 8일로 지키려고). `proxy.log`·`*-counts.txt` 에는 값이 없지만 끝나면 `~/cutover` 를 통째로 지운다(11단계 뒤).

> 2026-12-04 실행: 사용자 결정으로 기다리지 않고 전환 당일(Neon 삭제 뒤)에 지웠다. 그 전에 콘솔에서 전환 전 자동 백업(12/4 02:34, 서울) 성공과 시점 복원 켜짐을 확인했다 — 첫 자동 백업(12/5 새벽)까지는 그 백업 + 시점 복원 로그가 비상용이다. 새 주문형 백업을 뜨는 것은 대안이 아니다(같은 이유로 지울 때까지 남는다).

## 7. Vercel 전환

1. 값 보기(운영자 화면에만). `$TF output` 은 값에 따옴표를 붙이니 `-raw` 로 하나씩 본다:

   ```sh
   for o in cloud_sql_instance_connection_name cloud_sql_database cloud_sql_iam_user gcp_wif_audience gcp_service_account_email; do printf '%s\n  [%s]\n' "$o" "$($TF output -raw $o)"; done
   ```

   실행에서 고침: **휴대폰에서 길게 눌러 고르면 `:`·`@`·`.`·`/` 에서 끊겨 값의 일부만 복사된다.** 2026-12-04 에 두 번 `EBADCONNECTIONNAME` 으로 빌드가 실패했다(커넥터는 따옴표·공백이 있어도 받지만 `:` 가 두 개가 아니면 거부한다). 휴대폰이면 세션에 "값을 코드 블록으로" 달라고 한다 — 다섯 값은 비밀이 아닌 식별자이고, 세션이 커넥터·`infra/` 로 알아내 코드 블록으로 준다(운영자는 Cloud Shell 에서 같은지 `[ "$($TF output -raw …)" = … ]` 로 확인). 저장소에는 적지 않는다.
2. Vercel 프로젝트 → Settings → Environment Variables → 하나씩 추가. **Environment 는 Production 만, Sensitive 켬**:

   | 이름 | 값 |
   |---|---|
   | `DB_CONNECTION` | `cloudsql` |
   | `CLOUD_SQL_INSTANCE` | `cloud_sql_instance_connection_name` |
   | `CLOUD_SQL_DATABASE` | `cloud_sql_database` |
   | `CLOUD_SQL_IAM_USER` | `cloud_sql_iam_user` |
   | `GCP_WIF_AUDIENCE` | `gcp_wif_audience` |
   | `GCP_SERVICE_ACCOUNT_EMAIL` | `gcp_service_account_email` |

   Neon 통합이 넣은 `DATABASE_URL` 등은 **그대로 둔다**(`DB_CONNECTION=cloudsql` 이면 쓰이지 않는다). 되돌리기가 `DB_CONNECTION` 하나 지우기로 끝나게 하려는 것이고, 통합 해제는 24시간 뒤(10단계).
3. Deployments → **맨 위의 READY** Production 배포 → ⋯ → **Redeploy**. 세션에 "재배포 누름". 문서만 바뀐 커밋은 빌드를 건너뛰어 CANCELED 로 남는데, 그걸 Redeploy 하면 또 건너뛸 수 있다. READY 배포를 같은 커밋으로 다시 배포하면 `scripts/ignore-build.sh` 가 반드시 빌드한다.

세션 확인: 빌드 로그에 `migrate: 대상 프로덕션`·`migrate: 적용할 것 없음`, 배포 READY.
- 빌드가 실패하면 옛 배포(Neon, 읽기 전용)가 그대로 돈다. 빌드 로그의 `DB 연결 실패(code …)` 등을 세션이 읽고, 바로 고칠 수 없으면 되돌리기(9단계).

## 8. 확인 (세션 + 운영자)

- 세션: 새 배포 READY, `get_runtime_errors` 에 DB 연결 오류 없음, 통계 주소 숫자가 0단계 5 와 같음(`totals` 등. 그날 다시 계산되는 칸은 세션이 구분한다), 커넥터로 인스턴스 상태·플래그.
- 운영자(실제 앱, 프로덕션 주소): 로그아웃 → Google 로그인(쓰기: 세션 생성) → 여행 하나 열기 → 장소나 메모 하나 고쳤다 되돌리기.
- 둘 다 되면 전환 끝. 세션에 "앱 확인 끝". Neon 은 읽기 전용 그대로 둔다(되돌리기 창 동안 쓰기가 그쪽으로 새지 않게. Task 9 에서 지운다).

## 9. 되돌리기 (전환 뒤 24시간 안)

전환 뒤 Cloud SQL 에 들어간 쓰기는 잃는다. 그래서 짧게만 쓴다. 그 뒤로는 Cloud SQL 에서 고친다.

1. **앱**: 급하면 Vercel → Deployments → 전환 전 Production 배포 → **Instant Rollback**(그 배포는 Neon 설정으로 빌드돼 있다). 이어서 환경 변수 `DB_CONNECTION` 을 지운다(남겨 두면 다음 main 배포가 다시 Cloud SQL 로 간다). Instant Rollback 뒤에는 새 Production 배포가 저절로 프로덕션 주소에 붙지 않는다 — 고친 배포는 Deployments 에서 **Promote** 해야 나간다(세션은 READY 만 보고 끝났다고 하지 않는다). 빌드가 실패해 전환되지 않은 경우는 `DB_CONNECTION` 만 지운다.
2. **Neon 쓰기 풀기**(읽기 전용 세션에서는 `ALTER DATABASE` 도 막혀 먼저 그 세션만 풀어야 한다):

   ```sh
   read -rs NEON_URL
   psql "$NEON_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
   SET default_transaction_read_only = off;
   SELECT format('ALTER DATABASE %I RESET default_transaction_read_only', current_database()) \gexec
   SELECT count(pg_terminate_backend(pid)) AS terminated FROM pg_stat_activity
   WHERE datname = current_database() AND usename = current_user AND pid <> pg_backend_pid();
   SQL
   psql "$NEON_URL" -XAtc 'SHOW default_transaction_read_only'   # → off
   unset NEON_URL
   ```

3. **Cloud SQL 비우기**(회원 데이터를 두 곳에 두지 않는다. 다시 시도할 때도 이 상태에서 4단계부터). 4단계의 프록시·변수(`PGHOST`·`APP_ROLE` 등)가 있는 셸에서, 없으면 4단계 앞부분을 다시 한다:

   ```sh
   psql -X -v ON_ERROR_STOP=1 --single-transaction <<SQL
   SET ROLE "$APP_ROLE";
   DROP SCHEMA drizzle CASCADE;
   SELECT format('DROP TABLE IF EXISTS public.%I CASCADE', tablename) FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user \gexec
   SQL
   psql -XAtc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'S')"   # → 0
   psql -XAtc "SELECT extname FROM pg_extension WHERE extname = 'pgaudit'"   # → pgaudit
   ```

   `public` 스키마는 지우지 않는다. `CREATE EXTENSION pgaudit` 이 그 함수를 `public` 에 두어, 스키마를 CASCADE 로 지우면 소유자(앱 역할)가 pgaudit 까지 지워 접속기록이 조용히 끊긴다. 그래서 앱 역할 소유 테이블만 지우고(시퀀스는 테이블과 함께 지워짐) pgaudit 이 남았는지 본다. 자동 백업에는 보관 개수(8개, 하루 1번) 동안 남고, 6단계 주문형 백업은 지울 때까지 남으니 콘솔 백업 탭에서 지운다.
4. 세션에 알리고, 세션이 PR 댓글·`docs/access-rights.md` 에 남긴다.

## 10. 24시간 뒤: Neon 통합 해제

> 2026-12-04 실행: 사용자 결정으로 24시간을 기다리지 않고 전환 약 2시간 뒤에 했다(런타임 오류 없음 확인 뒤). 이 통합은 Vercel 마켓플레이스 저장소라 **Storage → Neon DB → Projects → `trip-planner` 연결 해제** 로 끊었다. "Delete Database/Store"·"Uninstall Integration" 은 Neon DB 자체를 지울 수 있어 누르지 않는다(삭제는 Task 9). Production 변수에서 Neon 변수 19개가 사라졌다.

Vercel → Integrations → Neon → Manage → 이 프로젝트 연결 해제. 세션이 환경 변수 목록에서 Neon 변수(`DATABASE_URL`·`PG*`·`POSTGRES_*`·`NEON_PROJECT_ID`)가 사라진 것을 확인하고, 다음 Production 배포(또는 Redeploy 한 번)가 READY 인지 본다. Neon 프로젝트 삭제는 Task 9(1주 뒤).

## 11. 접속기록 확인 (전환 날, 운영자)

4~5단계의 복원 접속이 첫 실제 기록이다. 로그 탐색기로는 항목이 수백 개(복원 문장마다 한 줄)라 보기 어렵다. Cloud Shell 에서 `docs/access-log-review.md` 의 '집계 스크립트' 를 돌려 개수·분류만 세션에 붙인다(값은 출력되지 않는다).

2026-12-04 결과(필수 5항목의 실제 칸은 `docs/access-log-review.md` 표에 반영):

- `postgres.log` 의 `connection authorized` 18줄 모두 `host=[local]` — 새 네트워크 구조라 DB 에는 클라이언트 주소가 오지 않는다.
- IAM 로그인(`cloudsql.instances.login`) 18건 모두 `requestMetadata.callerIp` 없음(Auth Proxy 도 Studio 와 같다).
- **접속지는 `cloudsql.instances.connect`**(Auth Proxy 가 인증서를 받는 Admin API, Admin Activity)의 `requestMetadata.callerIp`·`authenticationInfo.principalEmail` 에 남는다. 사람 11건(버킷), 앱 서비스 계정 4건(싱크에서 빠져 `_Required` 에만). 프록시가 인증서를 1시간까지 다시 써서 로그인 수보다 적다.
- 복원의 `COPY` 14문장 모두 `request.user` = 운영자(`SET ROLE` 뒤에도 접속한 사람으로 남는다). `REASSIGN OWNED` 는 필요 없었다.
- 주문형 백업: `cloudsql.backupRuns.create` 2건. `GenerateAccessToken` 4건은 앱 서비스 계정(Vercel 빌드·함수).

끝나면 `kill %1`(프록시)과 `rm -rf ~/cutover`.

## 12. Neon 삭제 (계획은 1주 뒤, Task 9)

> 2026-12-04 실행: 사용자 결정으로 전환 당일에 했다(데이터 사본은 Cloud SQL 자동·주문형 백업).

**팀** 대시보드(프로젝트 안 Storage 는 연결 해제 뒤 "Connect to a Database" 만 보인다 — 거기서 Connect 를 누르면 Neon 이 다시 연결된다) → **Storage** → `Trip-Planner` → **Settings** → **Delete Database**. Neon 프로젝트(`main`·`dev` 브랜치, Neon 쪽 백업)가 함께 지워진다. Neon 은 지운 프로젝트를 7일 동안 복구할 수 있게 보관하고, Vercel 에서 지운 것은 그 조직의 Vercel 통합이 남아 있어야 복구된다(검색 요약, 원문 미확인). 그래서 **Integrations → Neon → Uninstall 은 하지 않는다**. 같은 통합에 사용자의 다른 프로젝트 DB 2개가 있어 7일 뒤에도 하지 않는다.

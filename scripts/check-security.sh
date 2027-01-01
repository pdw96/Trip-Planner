#!/usr/bin/env bash
# Linux에서 npm run build 뒤 실행한다. 기존 DB와 외부 서비스 설정은 사용하지 않는다.
set -euo pipefail
work=$(mktemp -d)
cleanup() {
  if [[ -n ${server:-} ]]; then
    kill "$server" 2>/dev/null || true
    wait "$server" || true
  fi
  if [[ -f "$work/db/postmaster.pid" ]]; then
    pg_ctl -D "$work/db" -m fast stop
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT

# Ubuntu 러너는 PostgreSQL 서버 명령을 PATH 밖에 둔다.
if ! command -v initdb >/dev/null; then
  export PATH="$(pg_config --bindir):$PATH"
fi
password=$(openssl rand -hex 24)
initdb -D "$work/db" -U fixture -A scram-sha-256 --pwfile=<(echo "$password") --locale=C -E UTF8 >/dev/null
pg_ctl -D "$work/db" -l "$work/postgres.log" -o "-h 127.0.0.1 -p 55439 -k '$work'" start
export DATABASE_URL="postgresql://fixture:$password@127.0.0.1:55439/postgres"
export DB_CONNECTION=url
export BETTER_AUTH_URL=http://127.0.0.1:35431
export BETTER_AUTH_SECRET
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/migrate.mjs
node --conditions=react-server --import tsx scripts/check-oauth.cjs
env -i PATH="$PATH" node --conditions=react-server --import tsx scripts/check-member-records.cjs
# 실제 DB 잠금 경합에는 두 연결이 필요하다. 단일 연결 대기열은 별도로 검사한다.
TRIP_DB_POOL_MAX=2 node --conditions=react-server --import tsx scripts/check-trip-concurrency.cjs
TRIP_DB_POOL_MAX=1 node --conditions=react-server --import tsx scripts/check-trip-pool.cjs
for zone in UTC Asia/Seoul; do
  TZ=$zone node --conditions=react-server --import tsx scripts/check-inquiry-retention.cjs
  TZ=$zone node --conditions=react-server --import tsx scripts/check-trip-access.cjs
done

# CI에서는 추가 정책을 강제해 차단되는 화면 동작을 찾는다.
export TRIP_CSP_MODE="${TRIP_CSP_MODE:-enforce}"
node_modules/.bin/next start -H 127.0.0.1 -p 35431 &
server=$!
for _ in {1..30}; do
  kill -0 "$server"
  if curl --silent --fail --max-time 2 "$BETTER_AUTH_URL/" >/dev/null; then
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-local-security.mjs 35431
    node --conditions=react-server --import tsx scripts/check-trip-browser.cjs
    exit 0
  fi
  sleep 1
done
echo '로컬 서버 시작 시간 초과' >&2
exit 1

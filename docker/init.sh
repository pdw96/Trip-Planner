#!/bin/sh
# postgres 이미지가 최초 초기화 때만 실행한다.
(
  set -eu
  umask 077
  openssl rand -hex 32 > /local/db
  openssl rand -hex 32 > /local/auth
  openssl rand -hex 24 > /local/login
  psql -X -v ON_ERROR_STOP=1 --username postgres --dbname trip_local_staging <<'SQL'
\set password `cat /local/db`
CREATE ROLE trip_local LOGIN PASSWORD :'password';
ALTER DATABASE trip_local_staging OWNER TO trip_local;
SQL
)

// 마이그레이션 적용(#139, 설계 §5.4). `--deploy` 는 Vercel 프로덕션 빌드(vercel-build)에서만 적용하고,
// 인자가 없으면 개발 브랜치(dev)에서만 적용한다. 대상 판정은 src/lib/db-target.ts.
//
// Neon HTTP 트랜잭션 하나로 적용한다. 클라우드 세션의 프록시가 WebSocket 을 통과시키지 않아(HTTP 는 됨)
// drizzle-kit·neon-serverless migrator 로는 세션이 개발 브랜치에 적용해 볼 수 없기 때문이다.
// 트랜잭션 첫 문장에서 pg_advisory_xact_lock 을 잡아 두 빌드가 동시에 돌아도 차례로 들어가고, 잠금을 잡은 뒤
// 적용 기록이 읽을 때와 달라졌으면(다른 빌드가 먼저 적용) 되돌린 뒤 다시 읽는다. 적용 규칙은 drizzle migrator 와 같다
// (마지막 적용 기록의 created_at 보다 journal 의 when 이 큰 것을 한 트랜잭션에서 적용하고 기록한다).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";
import {
  migrationErrorMessage,
  resolveMigrationTarget,
} from "../src/lib/db-target.ts";

// pg_advisory_xact_lock 키. 이 앱의 마이그레이션 전용이라 다른 잠금과 겹치지 않을 임의의 고정 값이다.
const LOCK_KEY = 139_202_612;
// 어느 폴더에서 돌려도 저장소의 drizzle 폴더를 읽는다.
const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));
const STALE = "migrate-stale";
const MAX_ATTEMPTS = 3;

const mode = process.argv.includes("--deploy") ? "deploy" : "dev";

let target;
try {
  target = resolveMigrationTarget(process.env, mode);
} catch (error) {
  console.error(`migrate: ${error.message}`);
  process.exit(1);
}

if (target.kind === "skip") {
  console.log(`migrate: ${target.reason}`);
  process.exit(0);
}

console.log(`migrate: 대상 ${target.label}`);

// 드라이버는 풀 수 없는 접속 문자열을 오류 메시지에 넣으므로 neon() 부터 아래 try 안에서 만든다.
let sql;
let migrations;
let journal;
const tagOf = (millis) =>
  journal.entries.find((entry) => entry.when === millis)?.tag ?? String(millis);

async function lastAppliedMillis() {
  const [{ present }] = await sql.query(
    "select to_regclass('drizzle.__drizzle_migrations') is not null as present",
  );
  if (!present) return null;
  const [{ last }] = await sql.query(
    "select max(created_at)::text as last from drizzle.__drizzle_migrations",
  );
  return last === null ? null : Number(last);
}

// 적용했으면 그 목록, 적용할 것이 없으면 빈 목록을 돌려준다.
async function applyPending() {
  const last = await lastAppliedMillis();
  const pending = migrations.filter(
    (migration) => last === null || last < migration.folderMillis,
  );
  if (pending.length === 0) return [];
  const expected = last === null ? "null" : `${last}`;
  await sql.transaction([
    sql.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]),
    sql.query("CREATE SCHEMA IF NOT EXISTS drizzle"),
    sql.query(
      "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
    ),
    sql.query(
      `DO $$ BEGIN IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM ${expected} THEN RAISE EXCEPTION '${STALE}'; END IF; END $$`,
    ),
    ...pending.flatMap((migration) => [
      ...migration.sql
        .filter((statement) => statement.trim() !== "")
        .map((statement) => sql.query(statement)),
      sql.query(
        "insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)",
        [migration.hash, migration.folderMillis],
      ),
    ]),
  ]);
  return pending;
}

try {
  sql = neon(target.url);
  migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  journal = JSON.parse(
    readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8"),
  );
  let applied = null;
  for (let attempt = 1; applied === null; attempt += 1) {
    try {
      applied = await applyPending();
    } catch (error) {
      if (!String(error.message).includes(STALE) || attempt >= MAX_ATTEMPTS) {
        throw error;
      }
      console.log("migrate: 다른 빌드가 먼저 적용해 다시 확인함");
    }
  }
  if (applied.length === 0) {
    console.log("migrate: 적용할 것 없음");
  } else {
    for (const migration of applied) {
      console.log(`migrate: 적용 ${tagOf(migration.folderMillis)}`);
    }
  }
} catch (error) {
  // 드라이버·Postgres 메시지에는 접속 문자열이나 회원 칸의 값이 들어갈 수 있어 배포 모드는 SQLSTATE 만 낸다.
  console.error(`migrate: 실패 — ${migrationErrorMessage(error, mode)}`);
  process.exit(1);
}

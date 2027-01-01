// 마이그레이션 적용(#139, 설계 §5.4). `--deploy` 는 Vercel 프로덕션 빌드(vercel-build)에서만 적용하고,
// 인자가 없으면 세션 안 로컬 개발 DB 에서만 적용한다. 대상 판정은 src/lib/db-target.ts.
//
// pg 연결 하나에서 트랜잭션 하나로 적용한다(src/lib/db-connect.ts — 프로덕션은 Cloud SQL 커넥터,
// 개발은 세션 안 로컬 Postgres, #146). drizzle migrator 대신 직접 적용하는 것은 아래 순서 검사·잠금 때문이다.
// 트랜잭션 첫 문장에서 pg_advisory_xact_lock 을 잡아 두 빌드가 동시에 돌아도 차례로 들어가고, 잠금을 잡은 뒤
// 적용 기록이 읽을 때와 달라졌으면(다른 빌드가 먼저 적용) 되돌린 뒤 다시 읽는다. 적용 규칙은 drizzle migrator 와 같다
// (마지막 적용 기록의 created_at 보다 journal 의 when 이 큰 것을 한 트랜잭션에서 적용하고 기록한다). 다만 그보다 이른데
// 적용 기록이 없는 마이그레이션이 있으면 drizzle 처럼 건너뛰지 않고 멈춘다(planMigrations).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { createPool } from "../src/lib/db-connect.ts";
import {
  migrationErrorMessage,
  migrationsDiverged,
  planMigrations,
  resolveMigrationTarget,
} from "../src/lib/db-target.ts";
import {
  resetSchemas,
  seedStagingAccounts,
  verifyIsolatedStaging,
} from "./staging-db.mjs";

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

// 연결 오류에 접속 정보가 섞일 수 있어 pool 부터 아래 try 안에서 만든다.
let pool;
let client;
let migrations;
let journal;
const tagOf = (millis) =>
  journal.entries.find((entry) => entry.when === millis)?.tag ?? String(millis);

async function appliedRows() {
  const {
    rows: [{ present }],
  } = await client.query(
    "select to_regclass('drizzle.__drizzle_migrations') is not null as present",
  );
  if (!present) return [];
  const { rows } = await client.query(
    "select created_at::text as created, hash from drizzle.__drizzle_migrations",
  );
  return rows.map((row) => ({ millis: Number(row.created), hash: row.hash }));
}

// 이전 날짜인데 적용되지 않은 마이그레이션. 이름은 저장소의 journal 에서 오니 출력해도 된다.
class SkippedMigrationsError extends Error {}

// 적용했으면 그 목록, 적용할 것이 없으면 빈 목록을 돌려준다.
async function applyPending() {
  const applied = await appliedRows();
  const { pending, skipped } = planMigrations(migrations, applied);
  if (skipped.length > 0) {
    throw new SkippedMigrationsError(
      skipped.map((m) => tagOf(m.folderMillis)).join(", "),
    );
  }
  if (pending.length === 0) return [];
  const expected =
    applied.length === 0
      ? "null"
      : `${Math.max(...applied.map((r) => r.millis))}`;
  // 확인 문장은 잠금을 기다리는 동안 다른 빌드가 커밋한 기록을 봐야 하므로 READ COMMITTED 를 못박는다.
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  try {
    await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
    await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
    await client.query(
      "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
    );
    await client.query(
      `DO $$ BEGIN IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM ${expected} THEN RAISE EXCEPTION '${STALE}'; END IF; END $$`,
    );
    for (const migration of pending) {
      for (const statement of migration.sql) {
        if (statement.trim() !== "") await client.query(statement);
      }
      await client.query(
        "insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)",
        [migration.hash, migration.folderMillis],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
  return pending;
}

// 시험 서버 전용. 적용 기록이 저장소와 어긋나면 시험 DB 를 비운다. 적용과 같은 잠금을 잡아 동시 빌드와 섞이지 않게 한다.
async function resetStagingIfDiverged() {
  // 잠금 없이 먼저 보고(대개 어긋나지 않음), 어긋났으면 잠금을 잡은 뒤 다시 확인한다.
  if (!migrationsDiverged(migrations, await appliedRows())) return;
  let reset = false;
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  try {
    await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
    // 잠금을 기다리는 동안 다른 빌드가 이미 다시 만들었을 수 있다. 그 결과를 지우지 않는다.
    if (migrationsDiverged(migrations, await appliedRows())) {
      await resetSchemas(client);
      reset = true;
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
  if (reset) {
    console.log(
      "migrate: 시험 DB 를 비우고 다시 만듦(적용 기록이 저장소와 어긋남)",
    );
  }
}

async function seedStaging() {
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  try {
    await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
    await seedStagingAccounts(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
  console.log("migrate: 시험 계정 A·B 확인");
}

try {
  pool = createPool(target.connection, {
    max: 1,
    idleTimeoutMillis: 1000,
    connectionTimeoutMillis: 30000,
  });
  // 쿼리 사이에 연결이 끊기면 pg 가 'error' 를 낸다. 받는 곳이 없으면 원문 오류가 빌드 로그에 찍히므로 같은 문구로 보낸다.
  const onConnectionError = (error) => {
    console.error(`migrate: 실패 — ${migrationErrorMessage(error, mode)}`);
    process.exit(1);
  };
  pool.on("error", onConnectionError);
  client = await pool.connect();
  client.on("error", onConnectionError);
  if (target.staging && process.env.STAGING_DB_TARGET)
    await verifyIsolatedStaging(client, target.connection.user);
  migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  journal = JSON.parse(
    readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8"),
  );
  if (target.staging === true) await resetStagingIfDiverged();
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
  if (target.staging === true) await seedStaging();
} catch (error) {
  if (error instanceof SkippedMigrationsError) {
    console.error(
      `migrate: 실패 — 마지막 적용보다 날짜가 이른데 적용되지 않은 마이그레이션: ${error.message}. 다른 마이그레이션이 먼저 머지됐다. 그 PR 에서 마이그레이션을 지우고 npm run db:generate 로 다시 만든다.`,
    );
    process.exit(1);
  }
  // 드라이버·Postgres 메시지에는 접속 문자열이나 회원 칸의 값이 들어갈 수 있어 배포 모드는 SQLSTATE 만 낸다.
  const hint =
    mode === "dev" && error?.code === "ECONNREFUSED"
      ? " 로컬 Postgres 가 꺼져 있습니다: pg_ctlcluster 16 main start"
      : "";
  console.error(`migrate: 실패 — ${migrationErrorMessage(error, mode)}${hint}`);
  process.exitCode = 1;
} finally {
  client?.release();
  await pool?.end();
}

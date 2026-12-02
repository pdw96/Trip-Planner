// 로컬 개발 DB 를 빈 스키마로 되돌리고 마이그레이션을 처음부터 적용한다(#139, 설계 §5.4).
// 스키마를 처음부터 다시 만들 때 쓴다(적용 기록과 스키마가 어긋났을 때 등).
// 대상 판정(src/lib/db-target.ts)을 붙기 전에 해서, 로컬 DB 가 아니면 아무것도 지우지 않는다.
// 연결은 migrate.mjs 와 같이 src/lib/db-connect.ts 의 pg 한 연결(개발 DB 는 세션 안 로컬 Postgres, #146).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPool } from "../src/lib/db-connect.ts";
import { resolveMigrationTarget } from "../src/lib/db-target.ts";

let target;
try {
  target = resolveMigrationTarget(process.env, "dev");
} catch (error) {
  console.error(`db:reset:dev: ${error.message}`);
  process.exit(1);
}
if (target.kind !== "apply") {
  console.error(`db:reset:dev: ${target.reason}`);
  process.exit(1);
}

console.log(`db:reset:dev: 대상 ${target.label}`);

const pool = createPool(target.connection, {
  max: 1,
  idleTimeoutMillis: 1000,
  connectionTimeoutMillis: 30000,
});
const onConnectionError = (error) => {
  console.error(`db:reset:dev: 실패 — ${error.message}`);
  process.exit(1);
};
pool.on("error", onConnectionError);
try {
  const client = await pool.connect();
  client.on("error", onConnectionError);
  try {
    await client.query("BEGIN");
    await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public AUTHORIZATION pg_database_owner");
    await client.query("GRANT USAGE ON SCHEMA public TO PUBLIC");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  const hint =
    error?.code === "ECONNREFUSED"
      ? " 로컬 Postgres 가 꺼져 있습니다: pg_ctlcluster 16 main start"
      : "";
  console.error(`db:reset:dev: 실패 — ${error.message}${hint}`);
  process.exit(1);
} finally {
  await pool.end();
}
console.log("db:reset:dev: drizzle·public 스키마를 비움");

const result = spawnSync(
  process.execPath,
  [
    "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    fileURLToPath(new URL("./migrate.mjs", import.meta.url)),
  ],
  { stdio: "inherit", env: process.env },
);
process.exit(result.status ?? 1);

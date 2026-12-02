// 개발 브랜치(dev)를 빈 스키마로 되돌리고 마이그레이션을 처음부터 적용한다(#139, 설계 §5.4).
// schema-only 로 만든 브랜치에는 적용 기록이 없어 db:migrate 가 0000 부터 다시 돌다 실패하므로 이것을 쓴다.
// 대상 판정(src/lib/db-target.ts)을 붙기 전에 해서, 개발 브랜치가 아니면 아무것도 지우지 않는다. neon_auth 는 건드리지 않는다.
// 연결은 migrate.mjs 와 같이 Neon HTTP(세션 프록시가 WebSocket 을 통과시키지 않음).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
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

const sql = neon(target.url);
try {
  await sql.transaction([
    sql.query("DROP SCHEMA IF EXISTS drizzle CASCADE"),
    sql.query("DROP SCHEMA public CASCADE"),
    sql.query("CREATE SCHEMA public AUTHORIZATION pg_database_owner"),
    sql.query("GRANT USAGE ON SCHEMA public TO PUBLIC"),
  ]);
} catch (error) {
  console.error(`db:reset:dev: 실패 — ${error.message}`);
  process.exit(1);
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

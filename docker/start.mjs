import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { seedStagingAccounts } from "../scripts/staging-db.mjs";

const host = process.env.CODEX_PREVIEW_HOST;
if (host && !/^[a-z0-9]+--3000(?:--preview)?\.[a-z0-9.-]+$/.test(host))
  throw Error("Codex HTTP 미리보기 호스트를 확인하세요.");
const secret = (name) => readFileSync(`/local/${name}`, "utf8").trim();
const database = "trip_local_staging";
const url = `postgresql://trip_local:${secret("db")}@127.0.0.1:5432/${database}`;
const env = {
  PATH: process.env.PATH,
  HOME: "/root",
  NEXT_TELEMETRY_DISABLED: "1",
  DB_CONNECTION: "url",
  DATABASE_URL: url,
  BETTER_AUTH_SECRET: secret("auth"),
  BETTER_AUTH_URL: host ? `https://${host}` : "http://localhost:3000",
};
execFileSync(
  process.execPath,
  ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/migrate.mjs"],
  { env, stdio: "inherit" },
);
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await seedStagingAccounts(client);
} finally {
  await client.end();
}
// 로컬 마이그레이션 완료 후 앱에서만 시험 계정 로그인 화면을 사용한다.
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "-H", "0.0.0.0", "-p", "3000"],
  {
    stdio: "inherit",
    env: {
      ...env,
      CODEX_PREVIEW_HOST: host,
      VERCEL_ENV: "preview",
      VERCEL_TARGET_ENV: "staging",
      CLOUD_SQL_DATABASE: database,
      STAGING_LOGIN_PASSWORD: secret("login"),
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => server.kill(signal));
server.on("exit", (code) => (process.exitCode = code ?? 1));

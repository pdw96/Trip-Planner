import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const local = "http://127.0.0.1:3000";
const host = process.env.CODEX_PREVIEW_HOST;
const origin = host ? `https://${host}` : "http://localhost:3000";
const html = await (await fetch(local)).text();
assert.ok(html.includes("시험 계정 A"));
const client = new pg.Client({
  host: "127.0.0.1",
  port: 5432,
  user: "trip_local",
  database: "trip_local_staging",
  password: readFileSync("/local/db", "utf8").trim(),
});
await client.connect();
try {
  const { rows } = await client.query(
    "SELECT current_database() AS db, current_user AS role, current_setting('server_version_num')::int / 10000 AS major, current_setting('listen_addresses') AS listen",
  );
  assert.deepEqual(rows, [
    {
      db: "trip_local_staging",
      role: "trip_local",
      major: 18,
      listen: "127.0.0.1",
    },
  ]);
  const { entries } = JSON.parse(
    readFileSync("drizzle/meta/_journal.json", "utf8"),
  );
  assert.equal(
    (
      await client.query(
        "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
      )
    ).rows[0].n,
    entries.length,
  );
} finally {
  await client.end();
}

const login = (account, password) =>
  fetch(`${local}/api/auth/staging-login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    redirect: "error",
    body: JSON.stringify({ account, password }),
  });
assert.equal((await login("a", "incorrect")).status, 401);
for (const account of ["a", "b"]) {
  const response = await login(
    account,
    readFileSync("/local/login", "utf8").trim(),
  );
  assert.equal(response.status, 200);
  const cookie = response.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ");
  const session = await fetch(`${local}/api/auth/get-session`, {
    headers: { cookie },
  });
  assert.equal((await session.json())?.user?.id, `staging-test-${account}`);
  const logout = await fetch(`${local}/api/auth/sign-out`, {
    method: "POST",
    headers: { cookie, origin, "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(logout.status, 200);
}
console.log("격리 DB·마이그레이션·로그인 거부·시험 A/B 세션 확인 통과");

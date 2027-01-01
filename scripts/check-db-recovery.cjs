// Only a fresh cluster created in this process. No caller-supplied target or credentials.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const { once } = require("node:events");
const { test } = require("node:test");
const { join } = require("node:path");
test("임시 PostgreSQL 중단과 재시작 후 미커밋 쓰기를 폐기하고 연결을 복구한다", {
  timeout: 60000,
}, async () => {
  assert.ok(
    !process.env.DATABASE_URL && !process.env.VERCEL && !process.env.PGHOST,
  );
  const dir = fs.mkdtempSync(join("/tmp", "trip-pg-"));
  const data = join(dir, "db");
  const password = randomBytes(24).toString("hex");
  const pg = (...args) =>
    execFileSync("pg_ctl", ["-D", data, "-w", "-t", "15", ...args]);
  const start = () =>
    pg(
      "-o",
      `-h 127.0.0.1 -p 55449 -k ${dir}`,
      "-l",
      join(dir, "pg.log"),
      "start",
    );
  let pool;
  try {
    fs.writeFileSync(join(dir, "password"), password, { mode: 0o600 });
    execFileSync("initdb", [
      "-D",
      data,
      "-A",
      "scram-sha-256",
      "-U",
      "fixture",
      "--locale=C",
      "-E",
      "UTF8",
      `--pwfile=${join(dir, "password")}`,
    ]);
    start();
    Object.assign(process.env, {
      DB_CONNECTION: "url",
      DATABASE_URL: `postgresql://fixture:${password}@127.0.0.1:55449/postgres`,
      TRIP_DB_POOL_MAX: "2",
    });
    pool = require("../src/db/index.ts").db.$client;
    const actual = (await pool.query("show data_directory")).rows[0]
      .data_directory;
    assert.equal(fs.realpathSync(actual), fs.realpathSync(data));
    await pool.query("create table recovery_test(id integer primary key)");
    await pool.query("insert into recovery_test values (1)");
    const tx = await pool.connect();
    try {
      await tx.query("begin");
      await tx.query("insert into recovery_test values (2)");
      await pool.query("select 1");
      const disconnected = once(tx, "error");
      const idle = once(pool, "error");
      pg("-m", "fast", "stop");
      await Promise.all([disconnected, idle]);
    } finally {
      tx.release(true);
    }
    await assert.rejects(pool.query("select 1"), { code: "ECONNREFUSED" });
    start();
    assert.deepEqual((await pool.query("select id from recovery_test")).rows, [
      { id: 1 },
    ]);
    await Promise.all(
      Array.from({ length: 256 }, (_, i) =>
        pool.query("insert into recovery_test values ($1)", [i + 2]),
      ),
    );
    assert.equal(
      (await pool.query("select count(*)::int as n from recovery_test")).rows[0]
        .n,
      257,
    );
    assert.equal(pool.waitingCount, 0);
    assert.ok(pool.totalCount <= 2);
  } finally {
    await pool?.end();
    if (fs.existsSync(join(data, "postmaster.pid"))) pg("-m", "fast", "stop");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

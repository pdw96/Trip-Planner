// 격리된 로컬 DB에서만 실행. 연결 한 개의 대기열과 재사용을 검사한다.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55439");
assert.equal(url.username, "fixture");
assert.equal(process.env.DB_CONNECTION, "url");
assert.equal(process.env.TRIP_DB_POOL_MAX, "1");
const { db } = require("../src/db/index.ts");
test("단일 연결이 보류 중인 작업을 순서대로 처리하고 오류 후 다시 연결한다", async () => {
  const pool = db.$client;
  assert.equal(pool.options.max, 1);
  const held = await pool.connect();
  let released = false;
  try {
    const query = Object.freeze({ text: "SELECT $1::int AS n" });
    const pending = Array.from({ length: 256 }, (_, i) =>
      pool.query(query, [i]),
    );
    assert.equal(pool.waitingCount, 256);
    held.release();
    released = true;
    const rows = await Promise.all(pending);
    for (const [i, result] of rows.entries()) assert.equal(result.rows[0].n, i);
    assert.equal(pool.totalCount, 1);
    assert.equal(pool.waitingCount, 0);
    const last = await pool.connect();
    const before = last.processID;
    const retry = pool.query("SELECT pg_backend_pid() AS pid");
    assert.equal(pool.waitingCount, 1);
    last.release(true);
    assert.notEqual((await retry).rows[0].pid, before);
    assert.equal(pool.waitingCount, 0);
    await assert.rejects(pool.query(query, ["bad"]), { code: "22P02" });
    assert.equal((await pool.query(query, [123])).rows[0].n, 123);
  } finally {
    if (!released) held.release(true);
    await pool.end();
  }
});

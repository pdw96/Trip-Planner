// check-security.sh의 임시 DB에서 실제 정리 쿼리를 윤년 경계 시각에 실행한다.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { resolveMigrationTarget } = require("../src/lib/db-target.ts");

const target = resolveMigrationTarget(process.env, "dev");
const url = new URL(target.connection.url);
assert.equal(url.host, `127.0.0.1:${process.argv[2] ?? "55439"}`);
assert.equal(url.pathname, "/postgres");
assert.equal(url.username, "fixture");
assert.equal(url.search, "");
assert.equal(process.env.DB_CONNECTION, "url");
const zone = process.env.TZ;
assert.ok(["UTC", "Asia/Seoul"].includes(zone));
// 이 프로세스의 DB 연결만 고정 시계를 쓴다. 앱의 정리 함수에는 시각을 받는 인자가 없다.
process.env.PGOPTIONS = `-c timezone=${zone} -c search_path=purge_test_clock,pg_catalog,public`;
const { db } = require("../src/db/index.ts");
const { runPurge } = require("../src/db/queries/purge.ts");
const pool = db.$client;

async function check() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS purge_test_clock;
    CREATE OR REPLACE FUNCTION purge_test_clock.now() RETURNS timestamptz
      LANGUAGE sql STABLE AS $$ SELECT timestamptz '2025-02-28 00:17:00+09' $$;
  `);
  assert.equal((await pool.query("SHOW timezone")).rows[0].TimeZone, zone);
  const userId = randomUUID();
  await pool.query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)', [
    userId,
    `${userId}@example.invalid`,
  ]);
  await pool.query(
    `INSERT INTO inquiries(user_id, body, created_at, answer, answered_at)
     SELECT $1, body, timestamptz '2020-01-01 00:00:00+09',
       CASE WHEN answered_at IS NOT NULL THEN '답변' END, answered_at
     FROM (VALUES
       ('expired', timestamptz '2023-01-01 10:00:00+09'),
       ('ordinary-boundary', timestamptz '2024-02-28 00:17:00+09'),
       ('ordinary-recent', timestamptz '2024-02-28 00:17:00.000001+09'),
       ('leap-boundary', timestamptz '2024-02-29 00:17:00+09'),
       ('leap-recent', timestamptz '2024-02-29 00:17:00.000001+09'),
       ('unanswered', NULL)
     ) AS fixtures(body, answered_at)`,
    [userId],
  );
  // 운영 집계는 실제 DB 시계를 사용한다. 시험 사본만 같은 윤년 경계로 고정한다.
  const preview = readFileSync(
    require.resolve("./check-inquiry-expiry.sql"),
    "utf8",
  ).replace("now()", "purge_test_clock.now()");
  async function countExpired() {
    const results = await pool.query(preview);
    return Number(
      results.find((r) => r.command === "SELECT").rows[0].expired_inquiries,
    );
  }
  assert.equal(await countExpired(), 3);
  assert.equal((await runPurge()).inquiriesDeleted, 3);
  assert.equal(await countExpired(), 0);
  const remaining = await pool.query(
    "SELECT body FROM inquiries WHERE user_id=$1 ORDER BY body",
    [userId],
  );
  assert.deepEqual(
    remaining.rows.map((row) => row.body),
    ["leap-recent", "ordinary-recent", "unanswered"],
  );
  assert.equal((await runPurge()).inquiriesDeleted, 0);
  console.log(zone, "문의 보유 기간 및 정리 재실행 검사 통과");
}

check().finally(() => pool.end());

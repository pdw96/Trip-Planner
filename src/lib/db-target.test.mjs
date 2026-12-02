import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEV_ENDPOINT_IDS,
  endpointId,
  isDevDatabase,
  migrationErrorMessage,
  planMigrations,
  resolveMigrationTarget,
  unpooledUrl,
} from "./db-target.ts";

const DEV_POOLED =
  "postgres://u:pw@ep-floral-tooth-a1iadxpy-pooler.x.neon.tech/db";
const DEV_DIRECT = "postgres://u:pw@ep-floral-tooth-a1iadxpy.x.neon.tech/db";
const PROD_POOLED = "postgres://u:pw@ep-prod-0000-pooler.x.neon.tech/db";
const PROD_DIRECT = "postgres://u:pw@ep-prod-0000.x.neon.tech/db";

test("DEV_ENDPOINT_IDS lists the dev branch endpoint", () => {
  assert.deepEqual([...DEV_ENDPOINT_IDS], ["ep-floral-tooth-a1iadxpy"]);
});

test("endpointId strips -pooler", () => {
  assert.equal(endpointId(DEV_POOLED), "ep-floral-tooth-a1iadxpy");
  assert.equal(endpointId(DEV_DIRECT), "ep-floral-tooth-a1iadxpy");
  assert.equal(endpointId(PROD_POOLED), "ep-prod-0000");
});

test("isDevDatabase accepts dev pooled and direct host", () => {
  assert.equal(isDevDatabase(DEV_POOLED), true);
  assert.equal(isDevDatabase(DEV_DIRECT), true);
});

test("isDevDatabase rejects other host", () => {
  assert.equal(isDevDatabase(PROD_POOLED), false);
  assert.equal(isDevDatabase(PROD_DIRECT), false);
  assert.equal(
    isDevDatabase("postgres://u:pw@ep-floral-tooth-a1iadxpy-x.x.neon.tech/db"),
    false,
  );
  assert.equal(isDevDatabase("not a url"), false);
});

test("unpooledUrl removes -pooler only from the host", () => {
  const url =
    "postgres://u-pooler:pw@ep-floral-tooth-a1iadxpy-pooler.x.neon.tech/db-pooler?sslmode=require";
  assert.equal(
    unpooledUrl(url),
    "postgres://u-pooler:pw@ep-floral-tooth-a1iadxpy.x.neon.tech/db-pooler?sslmode=require",
  );
  assert.equal(unpooledUrl(DEV_DIRECT), DEV_DIRECT);
});

test("deploy mode skips outside production", () => {
  for (const VERCEL_ENV of [undefined, "preview", "development"]) {
    const target = resolveMigrationTarget(
      { VERCEL_ENV, DATABASE_URL_UNPOOLED: PROD_DIRECT },
      "deploy",
    );
    assert.equal(target.kind, "skip", String(VERCEL_ENV));
  }
});

test("deploy mode in production requires DATABASE_URL_UNPOOLED", () => {
  assert.throws(() =>
    resolveMigrationTarget(
      { VERCEL_ENV: "production", DATABASE_URL: PROD_POOLED },
      "deploy",
    ),
  );
  assert.throws(() =>
    resolveMigrationTarget(
      { VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: "" },
      "deploy",
    ),
  );
});

test("deploy mode in production applies with label 프로덕션", () => {
  assert.deepEqual(
    resolveMigrationTarget(
      { VERCEL_ENV: "production", DATABASE_URL_UNPOOLED: PROD_DIRECT },
      "deploy",
    ),
    { kind: "apply", url: PROD_DIRECT, label: "프로덕션" },
  );
});

test("dev mode refuses non-dev host", () => {
  assert.throws(() =>
    resolveMigrationTarget({ DATABASE_URL: PROD_POOLED }, "dev"),
  );
});

test("dev mode refuses missing DATABASE_URL", () => {
  assert.throws(() => resolveMigrationTarget({}, "dev"));
  assert.throws(() => resolveMigrationTarget({ DATABASE_URL: "" }, "dev"));
});

test("dev mode ignores VERCEL_ENV and production URLs", () => {
  assert.throws(() =>
    resolveMigrationTarget(
      {
        VERCEL_ENV: "production",
        DATABASE_URL: PROD_POOLED,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
      },
      "dev",
    ),
  );
});

test("dev mode applies unpooled dev url", () => {
  assert.deepEqual(
    resolveMigrationTarget({ DATABASE_URL: DEV_POOLED }, "dev"),
    {
      kind: "apply",
      url: DEV_DIRECT,
      label: "ep-floral-tooth-a1iadxpy.x.neon.tech",
    },
  );
});

test("errors do not contain the password", () => {
  const cases = [
    () => resolveMigrationTarget({ DATABASE_URL: PROD_POOLED }, "dev"),
    () => resolveMigrationTarget({ DATABASE_URL: "postgres://u:pw@" }, "dev"),
    () =>
      resolveMigrationTarget(
        { VERCEL_ENV: "production", DATABASE_URL: PROD_POOLED },
        "deploy",
      ),
  ];
  for (const run of cases) {
    assert.throws(run, (error) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("pw"), error.message);
      assert.ok(!error.message.includes("ep-prod"), error.message);
      return true;
    });
  }
});

test("deploy mode rejects a malformed DATABASE_URL_UNPOOLED without echoing it", () => {
  for (const DATABASE_URL_UNPOOLED of [
    `"${PROD_DIRECT}"`,
    ` ${PROD_DIRECT}`,
    `${PROD_DIRECT}\n`,
    "postgres://u:p/w@ep-prod-0000.x.neon.tech/db",
    "https://u:pw@ep-prod-0000.x.neon.tech/db",
    "postgres://ep-prod-0000.x.neon.tech/db",
    "postgres://u:pw@ep-prod%0000.x.neon.tech/db",
    "postgres://u:pw@ep-prod-0000/db",
  ]) {
    assert.throws(
      () =>
        resolveMigrationTarget(
          { VERCEL_ENV: "production", DATABASE_URL_UNPOOLED },
          "deploy",
        ),
      (error) => {
        assert.ok(!error.message.includes("ep-prod"), error.message);
        assert.ok(!error.message.includes("pw"), error.message);
        return true;
      },
      JSON.stringify(DATABASE_URL_UNPOOLED),
    );
  }
});

test("migrationErrorMessage hides details in deploy mode", () => {
  const error = Object.assign(
    new Error('invalid input syntax for type integer: "회원 메모"'),
    { code: "22P02" },
  );
  const message = migrationErrorMessage(error, "deploy");
  assert.ok(message.includes("22P02"), message);
  assert.ok(!message.includes("회원 메모"), message);
});

test("migrationErrorMessage hides a connection string in deploy mode", () => {
  const error = new Error(
    `Database connection string provided to neon() is not a valid URL (connection string: ${PROD_DIRECT})`,
  );
  const message = migrationErrorMessage(error, "deploy");
  assert.ok(!message.includes("pw"), message);
  assert.ok(!message.includes("ep-prod"), message);
  assert.ok(!message.includes("connection string"), message);
});

test("migrationErrorMessage ignores a code that is not a SQLSTATE", () => {
  const error = Object.assign(new Error("x"), { code: "pw ep-prod" });
  const message = migrationErrorMessage(error, "deploy");
  assert.ok(!message.includes("pw"), message);
});

test("migrationErrorMessage keeps the message in dev mode", () => {
  assert.equal(migrationErrorMessage(new Error("boom"), "dev"), "boom");
});

const m = (folderMillis) => ({ folderMillis, hash: `h${folderMillis}` });
const row = (millis, hash = `h${millis}`) => ({ millis, hash });

test("planMigrations applies everything on an empty database", () => {
  const plan = planMigrations([m(1), m(2)], []);
  assert.deepEqual(
    plan.pending.map((x) => x.folderMillis),
    [1, 2],
  );
  assert.deepEqual(plan.skipped, []);
});

test("planMigrations applies only migrations newer than the last applied", () => {
  const plan = planMigrations([m(1), m(2), m(3)], [row(1), row(2)]);
  assert.deepEqual(
    plan.pending.map((x) => x.folderMillis),
    [3],
  );
  assert.deepEqual(plan.skipped, []);
});

test("planMigrations reports an older migration that was never applied", () => {
  // A 가 먼저 만들어졌지만 B 가 먼저 머지·적용됐다. drizzle 규칙으로는 A 가 조용히 건너뛰어진다.
  const plan = planMigrations([m(1), m(2), m(3)], [row(1), row(3)]);
  assert.deepEqual(
    plan.skipped.map((x) => x.folderMillis),
    [2],
  );
});

test("planMigrations matches an applied record by hash when its time differs", () => {
  const plan = planMigrations([m(10), m(20), m(30)], [row(10), row(21, "h20")]);
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(
    plan.pending.map((x) => x.folderMillis),
    [30],
  );
});

test("planMigrations does not stop when every older migration has a record", () => {
  // 기록의 시각·해시가 journal 과 달라도(예전 도구가 쓴 기록) 개수가 맞으면 빠진 것이 없다.
  const plan = planMigrations(
    [m(1), m(2), m(3)],
    [row(10, "x"), row(20, "y"), row(30, "z")],
  );
  assert.deepEqual(plan.skipped, []);
  assert.deepEqual(plan.pending, []);
});

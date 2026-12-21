import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isLocalDatabase,
  migrationErrorMessage,
  migrationsDiverged,
  planMigrations,
  resolveMigrationTarget,
} from "./db-target.ts";

const LOCAL = "postgres://postgres:pw@127.0.0.1:5432/trip_planner";
const PROD_POOLED = "postgres://u:pw@ep-prod-0000-pooler.x.neon.tech/db";
const PROD_DIRECT = "postgres://u:pw@ep-prod-0000.x.neon.tech/db";
const CLOUDSQL = Object.freeze({
  DB_CONNECTION: "cloudsql",
  CLOUD_SQL_INSTANCE: "proj-x:asia-northeast3:inst-x",
  CLOUD_SQL_DATABASE: "trip_planner",
  CLOUD_SQL_IAM_USER: "app-sa@proj-x.iam",
  GCP_WIF_AUDIENCE: "//iam.googleapis.com/projects/1/x",
  GCP_SERVICE_ACCOUNT_EMAIL: "app-sa@proj-x.iam.gserviceaccount.com",
});

test("dev mode accepts 127.0.0.1, localhost, ::1", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const url = `postgres://postgres:pw@${host}:5432/trip_planner`;
    assert.equal(isLocalDatabase(url), true, host);
    assert.deepEqual(resolveMigrationTarget({ DATABASE_URL: url }, "dev"), {
      kind: "apply",
      connection: { kind: "url", url },
      label: host,
    });
  }
});

test("dev mode refuses non-local host", () => {
  for (const url of [
    PROD_POOLED,
    "postgres://postgres:pw@127.0.0.2:5432/db",
    "postgres://postgres:pw@localhost.evil.com:5432/db",
    "postgres://postgres:pw@10.0.0.5:5432/db",
    "postgres://postgres:pw@[::ffff:7f00:1]:5432/db",
    "https://postgres:pw@127.0.0.1/db",
    "not a url",
    // pg 는 ?host= 쿼리 값을 실제 접속 호스트로 쓴다(code-review #167).
    "postgres://postgres:pw@127.0.0.1:5432/db?host=ep-prod-0000.x.neon.tech",
    "postgres://postgres:pw@localhost/db?sslmode=require&host=10.0.0.5",
    "postgres://postgres:pw@localhost/db?hostaddr=10.0.0.5",
  ]) {
    assert.equal(isLocalDatabase(url), false, url);
    assert.throws(
      () => resolveMigrationTarget({ DATABASE_URL: url }, "dev"),
      url,
    );
  }
});

test("dev mode refuses missing DATABASE_URL", () => {
  assert.throws(() => resolveMigrationTarget({}, "dev"));
  assert.throws(() => resolveMigrationTarget({ DATABASE_URL: "" }, "dev"));
});

test("dev mode ignores VERCEL_ENV and DB_CONNECTION=cloudsql", () => {
  assert.throws(() =>
    resolveMigrationTarget(
      {
        ...CLOUDSQL,
        VERCEL_ENV: "production",
        DATABASE_URL: PROD_POOLED,
        DATABASE_URL_UNPOOLED: PROD_DIRECT,
      },
      "dev",
    ),
  );
  assert.deepEqual(
    resolveMigrationTarget({ ...CLOUDSQL, DATABASE_URL: LOCAL }, "dev"),
    {
      kind: "apply",
      connection: { kind: "url", url: LOCAL },
      label: "127.0.0.1",
    },
  );
});

test("deploy mode skips outside production", () => {
  for (const VERCEL_ENV of [undefined, "preview", "development"]) {
    for (const env of [{ DATABASE_URL_UNPOOLED: PROD_DIRECT }, CLOUDSQL]) {
      const target = resolveMigrationTarget({ ...env, VERCEL_ENV }, "deploy");
      assert.equal(target.kind, "skip", String(VERCEL_ENV));
    }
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
    {
      kind: "apply",
      connection: { kind: "url", url: PROD_DIRECT },
      label: "프로덕션",
    },
  );
  const target = resolveMigrationTarget(
    { ...CLOUDSQL, VERCEL_ENV: "production" },
    "deploy",
  );
  assert.equal(target.kind, "apply");
  assert.equal(target.label, "프로덕션");
  assert.equal(target.connection.kind, "cloudsql");
  assert.equal(target.connection.instance, CLOUDSQL.CLOUD_SQL_INSTANCE);
});

test("deploy cloudsql missing CLOUD_SQL_INSTANCE throws without values", () => {
  assert.throws(
    () =>
      resolveMigrationTarget(
        { ...CLOUDSQL, CLOUD_SQL_INSTANCE: "", VERCEL_ENV: "production" },
        "deploy",
      ),
    (error) => {
      assert.ok(error.message.includes("CLOUD_SQL_INSTANCE"), error.message);
      assert.ok(!error.message.includes("app-sa"), error.message);
      assert.ok(!error.message.includes("trip_planner"), error.message);
      return true;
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

test("migrationErrorMessage names a connection error code in deploy mode", () => {
  const error = Object.assign(
    new Error(`인스턴스 proj-x:asia-northeast3:inst-x 를 찾지 못함`),
    {
      code: "ENOSQLADMIN",
    },
  );
  const message = migrationErrorMessage(error, "deploy");
  assert.ok(message.includes("ENOSQLADMIN"), message);
  assert.ok(!message.includes("inst-x"), message);
  assert.ok(message.includes("연결"), message);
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

const STAGING = {
  ...CLOUDSQL,
  VERCEL_ENV: "preview",
  VERCEL_TARGET_ENV: "staging",
  CLOUD_SQL_DATABASE: "trip_planner_staging",
};

test("deploy on staging targets the staging DB", () => {
  const t = resolveMigrationTarget(STAGING, "deploy");
  assert.equal(t.kind, "apply");
  assert.equal(t.label, "시험 서버");
  assert.equal(t.staging, true);
  assert.equal(t.connection.kind, "cloudsql");
});

test("deploy on staging refuses a non-staging database or url connection", () => {
  for (const db of ["trip_planner", "trip_planner_staging_x", "", undefined]) {
    assert.throws(
      () =>
        resolveMigrationTarget(
          { ...STAGING, CLOUD_SQL_DATABASE: db },
          "deploy",
        ),
      String(db),
    );
  }
  assert.throws(() =>
    resolveMigrationTarget(
      { ...STAGING, DB_CONNECTION: "url", DATABASE_URL: LOCAL },
      "deploy",
    ),
  );
});

test("other preview builds still skip", () => {
  assert.equal(
    resolveMigrationTarget({ ...CLOUDSQL, VERCEL_ENV: "preview" }, "deploy")
      .kind,
    "skip",
  );
});

test("production target has no staging flag", () => {
  const t = resolveMigrationTarget(
    { ...CLOUDSQL, VERCEL_ENV: "production", VERCEL_TARGET_ENV: "staging" },
    "deploy",
  );
  assert.equal(t.label, "프로덕션");
  assert.equal("staging" in t, false);
});

test("migrationsDiverged", () => {
  const m = [
    { folderMillis: 1, hash: "h1" },
    { folderMillis: 2, hash: "h2" },
  ];
  assert.equal(migrationsDiverged(m, []), false);
  assert.equal(migrationsDiverged(m, [{ millis: 1, hash: "h1" }]), false);
  assert.equal(migrationsDiverged(m, [{ millis: 2, hash: "h2" }]), true);
  assert.equal(
    migrationsDiverged(m, [
      { millis: 1, hash: "h1" },
      { millis: 3, hash: "hx" },
    ]),
    true,
  );
  // 다시 만든 마이그레이션: 같은 SQL(해시), 새 시각. 옛 기록 (1, h2) 은 저장소의 (3, h2) 와 다르다.
  assert.equal(
    migrationsDiverged(
      [
        { folderMillis: 2, hash: "h1" },
        { folderMillis: 3, hash: "h2" },
      ],
      [
        { millis: 1, hash: "h2" },
        { millis: 2, hash: "h1" },
      ],
    ),
    true,
  );
  // 고친 마이그레이션: 같은 시각, 다른 해시.
  assert.equal(migrationsDiverged(m, [{ millis: 1, hash: "hx" }]), true);
});

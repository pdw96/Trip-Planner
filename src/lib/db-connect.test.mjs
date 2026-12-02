import assert from "node:assert/strict";
import { test } from "node:test";
import { createPool, resolveDbConnection } from "./db-connect.ts";

const URL_POOLED = "postgres://u:pw@db.example.test/app";
const URL_DIRECT = "postgres://u:pw@direct.example.test/app";
const CLOUDSQL_ENV = Object.freeze({
  DB_CONNECTION: "cloudsql",
  CLOUD_SQL_INSTANCE: "proj-x:asia-northeast3:inst-x",
  CLOUD_SQL_DATABASE: "trip_planner",
  CLOUD_SQL_IAM_USER: "app-sa@proj-x.iam",
  GCP_WIF_AUDIENCE:
    "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/p/providers/v",
  GCP_SERVICE_ACCOUNT_EMAIL: "app-sa@proj-x.iam.gserviceaccount.com",
});

test("resolveDbConnection url runtime uses DATABASE_URL", () => {
  assert.deepEqual(
    resolveDbConnection(
      { DATABASE_URL: URL_POOLED, DATABASE_URL_UNPOOLED: URL_DIRECT },
      "runtime",
    ),
    { kind: "url", url: URL_POOLED },
  );
  assert.deepEqual(
    resolveDbConnection(
      { DB_CONNECTION: "url", DATABASE_URL: URL_POOLED },
      "runtime",
    ),
    { kind: "url", url: URL_POOLED },
  );
});

test("resolveDbConnection url deploy uses DATABASE_URL_UNPOOLED", () => {
  assert.deepEqual(
    resolveDbConnection(
      { DATABASE_URL: URL_POOLED, DATABASE_URL_UNPOOLED: URL_DIRECT },
      "deploy",
    ),
    { kind: "url", url: URL_DIRECT },
  );
});

test("resolveDbConnection runtime url mode without DATABASE_URL throws", () => {
  assert.throws(
    () => resolveDbConnection({}, "runtime"),
    /DATABASE_URL is not set/,
  );
  assert.throws(
    () => resolveDbConnection({ DATABASE_URL: "" }, "runtime"),
    /DATABASE_URL is not set/,
  );
  assert.throws(
    () => resolveDbConnection({ DATABASE_URL: URL_POOLED }, "deploy"),
    /DATABASE_URL_UNPOOLED/,
  );
});

test("resolveDbConnection cloudsql reads all five variables", () => {
  for (const purpose of ["runtime", "deploy"]) {
    assert.deepEqual(resolveDbConnection(CLOUDSQL_ENV, purpose), {
      kind: "cloudsql",
      instance: CLOUDSQL_ENV.CLOUD_SQL_INSTANCE,
      database: CLOUDSQL_ENV.CLOUD_SQL_DATABASE,
      user: CLOUDSQL_ENV.CLOUD_SQL_IAM_USER,
      audience: CLOUDSQL_ENV.GCP_WIF_AUDIENCE,
      serviceAccount: CLOUDSQL_ENV.GCP_SERVICE_ACCOUNT_EMAIL,
    });
  }
});

test("resolveDbConnection cloudsql requires all five variables", () => {
  const names = Object.keys(CLOUDSQL_ENV).filter((k) => k !== "DB_CONNECTION");
  for (const missing of names) {
    const env = { ...CLOUDSQL_ENV, [missing]: "" };
    assert.throws(
      () => resolveDbConnection(env, "runtime"),
      (error) => {
        assert.ok(error.message.includes(missing), error.message);
        for (const other of names) {
          assert.ok(
            !error.message.includes(CLOUDSQL_ENV[other]),
            error.message,
          );
        }
        return true;
      },
      missing,
    );
  }
});

test("resolveDbConnection rejects unknown DB_CONNECTION", () => {
  assert.throws(
    () =>
      resolveDbConnection(
        { DB_CONNECTION: "neon", DATABASE_URL: URL_POOLED },
        "runtime",
      ),
    (error) => {
      assert.ok(error.message.includes("DB_CONNECTION"), error.message);
      assert.ok(!error.message.includes("neon"), error.message);
      return true;
    },
  );
});

function fakeDeps() {
  const calls = { token: 0, connector: 0, getOptions: 0, close: 0 };
  const deps = {
    getToken: async () => {
      calls.token += 1;
      return "token";
    },
    createConnector: () => {
      calls.connector += 1;
      return {
        getOptions: async (opts) => {
          calls.getOptions += 1;
          calls.lastOptions = opts;
          throw new Error("fake connector: no network in tests");
        },
        close: () => {
          calls.close += 1;
        },
      };
    },
  };
  return { calls, deps };
}

test("createPool does no I/O until first connect", async () => {
  const { calls, deps } = fakeDeps();
  const conn = resolveDbConnection(CLOUDSQL_ENV, "runtime");
  const pool = createPool(conn, { max: 2, idleTimeoutMillis: 5000 }, deps);
  assert.equal(calls.connector, 0);
  assert.equal(calls.getOptions, 0);
  await assert.rejects(pool.connect(), /fake connector/);
  assert.equal(calls.getOptions, 1);
  assert.equal(
    calls.lastOptions.instanceConnectionName,
    CLOUDSQL_ENV.CLOUD_SQL_INSTANCE,
  );
  assert.equal(calls.lastOptions.authType, "IAM");
  assert.equal(calls.lastOptions.ipType, "PUBLIC");
  // 실패하면 다음 연결 때 다시 시도한다.
  await assert.rejects(pool.query("select 1"), /fake connector/);
  assert.equal(calls.getOptions, 2);
  await pool.end();
});

test("createPool url mode sets pool size and idle timeout", async () => {
  const pool = createPool(
    { kind: "url", url: URL_POOLED },
    { max: 2, idleTimeoutMillis: 5000 },
  );
  assert.equal(pool.options.max, 2);
  assert.equal(pool.options.idleTimeoutMillis, 5000);
  assert.equal(pool.options.connectionString, URL_POOLED);
  await pool.end();
});

test("createPool cloudsql end closes the connector", async () => {
  const { calls, deps } = fakeDeps();
  const conn = resolveDbConnection(CLOUDSQL_ENV, "runtime");
  const pool = createPool(conn, { max: 1, idleTimeoutMillis: 1000 }, deps);
  await assert.rejects(pool.connect(), /fake connector/);
  await pool.end();
  assert.equal(calls.close, 1);
});

test("createPool callback connect reports a load error to the callback", async () => {
  const { deps } = fakeDeps();
  const conn = resolveDbConnection(CLOUDSQL_ENV, "runtime");
  const pool = createPool(conn, { max: 1, idleTimeoutMillis: 1000 }, deps);
  const error = await new Promise((resolve) => pool.connect(resolve));
  assert.match(String(error), /fake connector/);
  await pool.end();
});

test("createPool attaches an idle error listener and a connect timeout", async () => {
  const { deps } = fakeDeps();
  const opts = {
    max: 2,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
  };
  for (const pool of [
    createPool({ kind: "url", url: URL_POOLED }, opts),
    createPool(resolveDbConnection(CLOUDSQL_ENV, "runtime"), opts, deps),
  ]) {
    assert.ok(pool.listenerCount("error") >= 1);
    assert.equal(pool.options.connectionTimeoutMillis, 10000);
    // 쉬는 연결 오류가 와도 프로세스가 죽지 않는다(리스너가 받는다).
    pool.emit(
      "error",
      Object.assign(new Error("idle reset"), { code: "ECONNRESET" }),
    );
    await pool.end();
  }
});

import assert from "node:assert/strict";
import net from "node:net";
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

// #214: 쉬다 깨어난 함수는 커넥터가 들고 있는 만료된 인증서·IAM 토큰으로 붙어 28000 이나 연결 오류를 받는다.
// 그때 커넥터를 닫고 새로 만들어 한 번 다시 붙는지 본다. DB 대신 정한 오류만 돌려주는 가짜 서버를 쓴다.

// 시작 패킷을 받으면 Postgres ErrorResponse(FATAL, code)를 보내고 끊는다.
async function errorServer(code) {
  const server = net.createServer((socket) => {
    socket.once("data", () => {
      const fields = [
        ["S", "FATAL"],
        ["V", "FATAL"],
        ["C", code],
        ["M", `fake ${code}`],
      ]
        .map(([k, v]) => `${k}${v}\0`)
        .join("");
      const body = Buffer.from(`${fields}\0`);
      const head = Buffer.alloc(5);
      head.write("E", 0);
      head.writeInt32BE(body.length + 4, 1);
      socket.end(Buffer.concat([head, body]));
    });
    socket.on("error", () => {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: server.address().port, close: () => server.close() };
}

// 아무도 듣지 않는 포트(연결 거부).
async function refusedPort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

// n 번째로 만든 커넥터는 ports[n] 으로 붙는 stream 을 준다(커넥터의 이미 연결 중인 소켓처럼).
function portDeps(ports) {
  const calls = { connector: 0, getOptions: 0, close: [] };
  const deps = {
    getToken: async () => "token",
    createConnector: () => {
      const index = calls.connector;
      calls.connector += 1;
      return {
        getOptions: async () => {
          calls.getOptions += 1;
          return {
            stream: () => {
              const socket = net.connect(ports[index], "127.0.0.1");
              socket.connect = () => socket;
              return socket;
            },
          };
        },
        close: () => {
          calls.close.push(index);
        },
      };
    },
  };
  return { calls, deps };
}

const RETRY_OPTS = {
  max: 4,
  idleTimeoutMillis: 1000,
  connectionTimeoutMillis: 5000,
};

test("createPool cloudsql retries once with a new connector after 28000", async () => {
  const first = await errorServer("28000");
  const second = await errorServer("53300");
  const { calls, deps } = portDeps([first.port, second.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    // 두 번째 커넥터의 서버가 돌려준 오류가 나오면 다시 붙은 것이다.
    await assert.rejects(pool.query("select 1"), { code: "53300" });
    assert.equal(calls.connector, 2);
    assert.deepEqual(calls.close, [0]);
  } finally {
    await pool.end();
    first.close();
    second.close();
  }
});

test("createPool cloudsql retries once after a connection error", async () => {
  const second = await errorServer("53300");
  const { calls, deps } = portDeps([await refusedPort(), second.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    await assert.rejects(pool.connect(), { code: "53300" });
    assert.equal(calls.connector, 2);
  } finally {
    await pool.end();
    second.close();
  }
});

test("createPool cloudsql retries only once", async () => {
  const first = await errorServer("28000");
  const second = await errorServer("28000");
  const { calls, deps } = portDeps([first.port, second.port, second.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    await assert.rejects(pool.query("select 1"), { code: "28000" });
    assert.equal(calls.connector, 2);
  } finally {
    await pool.end();
    first.close();
    second.close();
  }
});

test("createPool cloudsql does not retry other Postgres errors", async () => {
  const first = await errorServer("53300");
  const { calls, deps } = portDeps([first.port, first.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    await assert.rejects(pool.query("select 1"), { code: "53300" });
    assert.equal(calls.connector, 1);
    assert.deepEqual(calls.close, []);
  } finally {
    await pool.end();
    first.close();
  }
});

test("createPool cloudsql concurrent failures make one new connector", async () => {
  const first = await errorServer("28000");
  const second = await errorServer("53300");
  const { calls, deps } = portDeps([first.port, second.port, second.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    const results = await Promise.allSettled([
      pool.query("select 1"),
      pool.query("select 1"),
      pool.connect(),
    ]);
    for (const r of results) {
      assert.equal(r.status, "rejected");
      assert.equal(r.reason.code, "53300");
    }
    assert.equal(calls.connector, 2);
    assert.deepEqual(calls.close, [0]);
  } finally {
    await pool.end();
    first.close();
    second.close();
  }
});

// 시작 패킷에 AuthenticationOk·ReadyForQuery 로 답하는 가짜 서버(연결 성공까지만).
async function okServer() {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("data", () => {
      const auth = Buffer.alloc(9);
      auth.write("R", 0);
      auth.writeInt32BE(8, 1);
      auth.writeInt32BE(0, 5);
      const ready = Buffer.alloc(6);
      ready.write("Z", 0);
      ready.writeInt32BE(5, 1);
      ready.write("I", 5);
      socket.write(Buffer.concat([auth, ready]));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: server.address().port,
    close: () => {
      for (const s of sockets) s.destroy();
      server.close();
    },
  };
}

test("createPool cloudsql retry succeeds on promise and callback connect", async () => {
  const first = await errorServer("28000");
  const ok = await okServer();
  const { calls, deps } = portDeps([first.port, ok.port, ok.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    const client = await pool.connect();
    client.release();
    const [error, cbClient, done] = await new Promise((resolve) =>
      pool.connect((...args) => resolve(args)),
    );
    assert.equal(error, undefined);
    assert.equal(typeof cbClient.query, "function");
    assert.equal(done, cbClient.release);
    done();
    assert.equal(calls.connector, 2);
    assert.deepEqual(calls.close, [0]);
  } finally {
    await pool.end();
    first.close();
    ok.close();
  }
});

test("createPool cloudsql concurrent failures share one slow reload", async () => {
  const first = await errorServer("28000");
  const ok = await okServer();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const { calls, deps } = portDeps([first.port, ok.port, ok.port]);
  const create = deps.createConnector;
  deps.createConnector = (auth) => {
    const connector = create(auth);
    if (calls.connector !== 2) return connector;
    // 새 커넥터의 옵션 구하기가 늦게 끝난다.
    return {
      ...connector,
      getOptions: async (opts) => {
        await gate;
        return connector.getOptions(opts);
      },
    };
  };
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    const pending = [pool.connect(), pool.connect(), pool.connect()];
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    const clients = await Promise.all(pending);
    for (const c of clients) c.release();
    assert.equal(calls.connector, 2);
    assert.deepEqual(calls.close, [0]);
  } finally {
    await pool.end();
    first.close();
    ok.close();
  }
});

test("createPool cloudsql does not make a connector after end", async () => {
  const first = await errorServer("28000");
  const { calls, deps } = portDeps([first.port, first.port]);
  const pool = createPool(
    resolveDbConnection(CLOUDSQL_ENV, "runtime"),
    RETRY_OPTS,
    deps,
  );
  try {
    await assert.rejects(pool.connect(), { code: "28000" });
    const before = calls.connector;
    await pool.end();
    await assert.rejects(pool.connect(), /end/);
    assert.equal(calls.connector, before);
  } finally {
    first.close();
  }
});

// 앱(src/db/index.ts)과 마이그레이션 스크립트(scripts/*.mjs)가 함께 쓰는 DB 연결(#146).
// DB_CONNECTION=url(기본)이면 접속 문자열로, cloudsql 이면 Cloud SQL 커넥터 + Vercel OIDC 로 붙는다.
// 프로덕션은 cloudsql(2026-12-04 Neon 에서 환경 변수만 바꿔 전환), 개발은 url(세션 안 로컬 Postgres).
// 스크립트가 Node 타입 지우기로 직접 import 하므로 지울 수 없는 TS 문법과 server-only 를 쓰지 않는다.
// 오류 메시지에는 변수 이름만 넣고 값(URL·연결 이름)은 넣지 않는다.
import { Connector } from "@google-cloud/cloud-sql-connector";
import { getVercelOidcToken } from "@vercel/oidc";
import type { AuthClient } from "google-auth-library";
import pg from "pg";
import { gcpAuthClient } from "./gcp-auth.ts";
import { logServerError } from "./server-error.ts";

export type DbConnection =
  | { kind: "url"; url: string }
  | {
      kind: "cloudsql";
      instance: string;
      database: string;
      user: string;
      audience: string;
      serviceAccount: string;
    };

const CLOUDSQL_VARS = [
  ["CLOUD_SQL_INSTANCE", "instance"],
  ["CLOUD_SQL_DATABASE", "database"],
  ["CLOUD_SQL_IAM_USER", "user"],
  ["GCP_WIF_AUDIENCE", "audience"],
  ["GCP_SERVICE_ACCOUNT_EMAIL", "serviceAccount"],
] as const;

// 전환 중 일부 설정만 바뀐 배포에서 기존 인스턴스로 연결하지 않는다.
function checkIsolatedTarget(env: Record<string, string | undefined>) {
  const target = env.STAGING_DB_TARGET;
  if (
    target === undefined &&
    !env.CLOUD_SQL_INSTANCE?.endsWith(":trip-planner-staging") &&
    !env.CLOUD_SQL_IAM_USER?.startsWith("trip-isolated-staging@") &&
    !env.GCP_SERVICE_ACCOUNT_EMAIL?.startsWith("trip-isolated-staging@") &&
    !env.GCP_WIF_AUDIENCE?.includes("/workloadIdentityPools/trip-staging/")
  )
    return;
  const match = /^([a-z][a-z0-9-]{4,28}[a-z0-9]):([1-9][0-9]{5,19})$/.exec(
    target ?? "",
  );
  const user = `trip-isolated-staging@${match?.[1]}.iam`;
  if (
    !match ||
    env.VERCEL_ENV !== "preview" ||
    env.VERCEL_TARGET_ENV !== "staging" ||
    env.DB_CONNECTION !== "cloudsql" ||
    env.CLOUD_SQL_INSTANCE !==
      `${match[1]}:asia-northeast3:trip-planner-staging` ||
    env.CLOUD_SQL_DATABASE !== "trip_planner_staging" ||
    env.CLOUD_SQL_IAM_USER !== user ||
    env.GCP_SERVICE_ACCOUNT_EMAIL !== `${user}.gserviceaccount.com` ||
    env.GCP_WIF_AUDIENCE !==
      `//iam.googleapis.com/projects/${match[2]}/locations/global/workloadIdentityPools/trip-staging/providers/vercel-staging`
  )
    throw new Error("독립 시험 DB 연결 설정이 일치하지 않습니다.");
}

export function resolveDbConnection(
  env: Record<string, string | undefined>,
  purpose: "runtime" | "deploy",
): DbConnection {
  checkIsolatedTarget(env);
  const mode = env.DB_CONNECTION || "url";
  if (mode === "url") {
    const name =
      purpose === "runtime" ? "DATABASE_URL" : "DATABASE_URL_UNPOOLED";
    const url = env[name];
    if (!url) throw new Error(`${name} is not set`);
    return { kind: "url", url };
  }
  if (mode === "cloudsql") {
    const missing = CLOUDSQL_VARS.filter(([name]) => !env[name]).map(
      ([name]) => name,
    );
    if (missing.length > 0) {
      throw new Error(
        `DB_CONNECTION=cloudsql 에 필요한 환경 변수가 없습니다: ${missing.join(", ")}`,
      );
    }
    const value = (name: (typeof CLOUDSQL_VARS)[number][0]): string =>
      env[name] as string;
    return {
      kind: "cloudsql",
      instance: value("CLOUD_SQL_INSTANCE"),
      database: value("CLOUD_SQL_DATABASE"),
      user: value("CLOUD_SQL_IAM_USER"),
      audience: value("GCP_WIF_AUDIENCE"),
      serviceAccount: value("GCP_SERVICE_ACCOUNT_EMAIL"),
    };
  }
  throw new Error("DB_CONNECTION 값이 올바르지 않습니다(url 또는 cloudsql).");
}

type ConnectorLike = {
  getOptions(opts: {
    instanceConnectionName: string;
    authType: "IAM";
    ipType: "PUBLIC";
  }): Promise<Partial<pg.PoolConfig>>;
  close(): void;
};

export type PoolDeps = {
  getToken: (audience: string) => Promise<string>;
  createConnector: (auth: AuthClient) => ConnectorLike;
};

const defaultDeps: PoolDeps = {
  getToken: (audience) => getVercelOidcToken({ audience }),
  createConnector: (auth) =>
    new Connector({ auth }) as unknown as ConnectorLike,
};

function cloudSqlAuth(
  conn: Extract<DbConnection, { kind: "cloudsql" }>,
  deps: PoolDeps,
): AuthClient {
  return gcpAuthClient(
    { audience: conn.audience, serviceAccount: conn.serviceAccount },
    deps.getToken,
  );
}

// 커넥터의 짧게 사는 인증서·IAM 토큰이 낡아 실패한 연결인지 본다(#214).
// 커넥터는 이것들을 타이머로 갱신하는데, Vercel 함수는 요청이 없으면 얼어 타이머가 돌지 않는다.
// 깨어난 첫 연결은 만료된 것으로 붙어 인증 실패(Postgres 28000)나 TLS·소켓 오류를 받는다.
// 서버가 보낸 다른 Postgres 오류(severity 칸이 있다)와 연결 시간 초과는 낡은 인증 때문이 아니므로 다시 붙지 않는다.
// 소켓 오류는 진짜 네트워크 장애와 가를 수 없어 함께 다시 붙는다. 장애 중에는 요청마다 커넥터를 한 번 더 만들지만 한 번뿐이다.
export function isStaleConnectorError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const e = error as Error & { code?: unknown; severity?: unknown };
  if (e.code === "28000") return true;
  if (typeof e.severity === "string") return false;
  return !/timeout/i.test(e.message);
}

// 첫 연결 때 한 번 연결 옵션(커넥터의 stream 등)을 구해 pool 설정에 더한다. 실패하면 다음 연결 때 다시 구한다.
// 연결이 낡은 인증으로 실패하면(isStaleConnectorError) 커넥터를 닫고 새로 만들어 한 번 다시 붙는다(#214).
// end() 때 커넥터도 닫는다(커넥터의 인증서 갱신 타이머가 남으면 마이그레이션 스크립트가 끝나지 않는다).
class DeferredPool extends pg.Pool {
  #load: () => Promise<Partial<pg.PoolConfig>>;
  #close: () => void;
  #ready: Promise<void> | null = null;
  // 커넥터를 새로 만들 때마다 오른다. 동시에 실패한 연결들이 커넥터를 한 번만 새로 만들게 한다.
  #generation = 0;
  // 지금 options 에 든 stream 을 준 커넥터의 세대. 실패한 연결이 어느 커넥터를 썼는지 가른다.
  #optionsGeneration = -1;

  constructor(
    config: pg.PoolConfig,
    load: () => Promise<Partial<pg.PoolConfig>>,
    close: () => void,
  ) {
    super(config);
    this.#load = load;
    this.#close = close;
  }

  #prepare(): Promise<void> {
    if (this.#ready) return this.#ready;
    const generation = this.#generation;
    const ready: Promise<void> = this.#load().then(
      (extra) => {
        // 그사이 커넥터를 다시 만들었으면(renew) 낡은 결과로 새 stream 을 덮지 않는다.
        if (generation !== this.#generation) return;
        Object.assign(this.options, extra);
        this.#optionsGeneration = generation;
      },
      (error: unknown) => {
        if (this.#ready === ready) this.#ready = null;
        throw error;
      },
    );
    this.#ready = ready;
    return ready;
  }

  // generation 의 커넥터로 붙다 실패했을 때, 아직 그 커넥터를 쓰고 있으면 닫고 다음 연결 때 새로 만들게 한다.
  #renew(generation: number): void {
    if (generation !== this.#generation) return;
    this.#generation += 1;
    this.#ready = null;
    try {
      this.#close();
    } catch {
      // 낡은 커넥터 닫기 실패는 새로 붙기를 막지 않는다.
    }
  }

  async #checkout(): Promise<pg.PoolClient> {
    await this.#prepare();
    // super.connect 가 쓰는 stream 의 세대를 같은 틱에서 잡는다.
    const generation = this.#optionsGeneration;
    try {
      return await super.connect();
    } catch (error) {
      // 닫힌 pool 에 커넥터를 새로 만들면 갱신 타이머가 남아 스크립트가 끝나지 않는다.
      if (this.ending || this.ended || !isStaleConnectorError(error)) {
        throw error;
      }
      // 오류는 거르개(src/lib/log-scrub.ts)를 지나 이름과 code 만 남는다.
      console.warn("[db] 연결 실패 — 커넥터를 새로 만들어 다시 붙는다", error);
      this.#renew(generation);
      await this.#prepare();
      return super.connect();
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: pg.Pool.connect 의 두 오버로드(콜백·Promise)를 함께 받는다.
  connect(callback?: any): any {
    const client = this.#checkout();
    if (typeof callback === "function") {
      // 콜백이 던져도 처리되지 않은 Promise 거부가 되지 않게 Promise 체인 밖에서 부른다.
      client.then(
        (c) => queueMicrotask(() => callback(undefined, c, c.release)),
        (error: unknown) => queueMicrotask(() => callback(error)),
      );
      return undefined;
    }
    return client;
  }

  // biome-ignore lint/suspicious/noExplicitAny: pg.Pool.end 의 두 오버로드(콜백·Promise)를 함께 받는다.
  end(callback?: any): any {
    try {
      this.#close();
    } catch {
      // 커넥터 닫기 실패는 pool 닫기를 막지 않는다.
    }
    return typeof callback === "function" ? super.end(callback) : super.end();
  }
}

export type PoolOptions = {
  max: number;
  idleTimeoutMillis: number;
  // pg 기본값 0 은 끝없이 기다린다. DB 에 닿지 못하면 함수 최대 시간까지 매달리지 않고 실패하게 한다.
  connectionTimeoutMillis: number;
};

// 쉬는 연결이 서버 쪽에서 끊기면 pg 는 pool 에 'error' 를 낸다. 받는 곳이 없으면 프로세스가 죽는다.
// 앱에서는 console 거르개(src/lib/log-scrub.ts)를 거쳐 정한 칸만 남는다. 스크립트는 자기 리스너를 더 단다.
function onIdleError(error: unknown): void {
  logServerError("[db] 쉬는 연결 오류", error);
}

export function createPool(
  conn: DbConnection,
  options: PoolOptions,
  deps: PoolDeps = defaultDeps,
): pg.Pool {
  if (conn.kind === "url") {
    const pool = new pg.Pool({ connectionString: conn.url, ...options });
    pool.on("error", onIdleError);
    return pool;
  }
  let connector: ConnectorLike | null = null;
  const pool = new DeferredPool(
    { user: conn.user, database: conn.database, ...options },
    async () => {
      connector ??= deps.createConnector(cloudSqlAuth(conn, deps));
      return connector.getOptions({
        instanceConnectionName: conn.instance,
        authType: "IAM",
        ipType: "PUBLIC",
      });
    },
    () => {
      // 다음 load 가 새 커넥터(새 인증서·토큰)를 만들게 비운다(#214).
      const old = connector;
      connector = null;
      old?.close();
    },
  );
  pool.on("error", onIdleError);
  return pool;
}

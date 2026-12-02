// 앱(src/db/index.ts)과 마이그레이션 스크립트(scripts/*.mjs)가 함께 쓰는 DB 연결(#146).
// DB_CONNECTION=url(기본)이면 접속 문자열로, cloudsql 이면 Cloud SQL 커넥터 + Vercel OIDC 로 붙는다.
// 그래서 코드를 먼저 머지하고 Vercel 환경 변수만 바꿔 Neon → Cloud SQL 로 전환한다.
// 스크립트가 Node 타입 지우기로 직접 import 하므로 지울 수 없는 TS 문법과 server-only 를 쓰지 않는다.
// 오류 메시지에는 변수 이름만 넣고 값(URL·연결 이름)은 넣지 않는다.
import { Connector } from "@google-cloud/cloud-sql-connector";
import { getVercelOidcToken } from "@vercel/oidc";
import { type AuthClient, ExternalAccountClient } from "google-auth-library";
import pg from "pg";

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

export function resolveDbConnection(
  env: Record<string, string | undefined>,
  purpose: "runtime" | "deploy",
): DbConnection {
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
  const client = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: conn.audience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${conn.serviceAccount}:generateAccessToken`,
    subject_token_supplier: {
      getSubjectToken: () => deps.getToken(conn.audience),
    },
  });
  if (!client) throw new Error("Cloud SQL 인증을 만들 수 없습니다.");
  return client;
}

// 첫 연결 때 한 번 연결 옵션(커넥터의 stream 등)을 구해 pool 설정에 더한다. 실패하면 다음 연결 때 다시 구한다.
// end() 때 커넥터도 닫는다(커넥터의 인증서 갱신 타이머가 남으면 마이그레이션 스크립트가 끝나지 않는다).
class DeferredPool extends pg.Pool {
  #load: () => Promise<Partial<pg.PoolConfig>>;
  #close: () => void;
  #ready: Promise<void> | null = null;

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
    this.#ready ??= this.#load().then(
      (extra) => {
        Object.assign(this.options, extra);
      },
      (error: unknown) => {
        this.#ready = null;
        throw error;
      },
    );
    return this.#ready;
  }

  // biome-ignore lint/suspicious/noExplicitAny: pg.Pool.connect 의 두 오버로드(콜백·Promise)를 함께 받는다.
  connect(callback?: any): any {
    const ready = this.#prepare();
    if (typeof callback === "function") {
      // 콜백이 던져도 처리되지 않은 Promise 거부가 되지 않게 Promise 체인 밖에서 부른다.
      ready.then(
        () => super.connect(callback),
        (error: unknown) => queueMicrotask(() => callback(error)),
      );
      return undefined;
    }
    return ready.then(() => super.connect());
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
  console.error("[db] 쉬는 연결 오류", error);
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
    () => connector?.close(),
  );
  pool.on("error", onIdleError);
  return pool;
}

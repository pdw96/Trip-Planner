// 마이그레이션 스크립트(scripts/migrate.mjs·db-reset-dev.mjs)가 어느 DB 에 붙을지 정한다(#139 설계 §5.4, #146).
// 배포는 Vercel 프로덕션 빌드에서만(연결은 src/lib/db-connect.ts — 지금은 Cloud SQL 커넥터),
// 개발 명령은 세션 컨테이너 안 로컬 Postgres 에서만 돈다.
// 스크립트가 Node 타입 지우기로 직접 import 하므로 지울 수 없는 TS 문법과 server-only 를 쓰지 않는다.
// 오류 메시지에는 URL 을 넣지 않는다(비밀번호·프로덕션 호스트가 빌드 로그에 남지 않게).
import { type DbConnection, resolveDbConnection } from "./db-connect.ts";
import { isStaging, STAGING_DB_SUFFIX } from "./staging.ts";

const LOCAL_HOSTS: readonly string[] = Object.freeze([
  "127.0.0.1",
  "localhost",
  "[::1]",
]);

function isPostgresProtocol(protocol: string): boolean {
  return protocol === "postgres:" || protocol === "postgresql:";
}

// pg(pg-connection-string)는 ?host=·?hostaddr= 쿼리 값을 실제 접속 대상으로 쓰므로, 있으면 로컬로 보지 않는다.
const TARGET_PARAMS: readonly string[] = Object.freeze(["host", "hostaddr"]);

export function isLocalDatabase(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      isPostgresProtocol(parsed.protocol) &&
      LOCAL_HOSTS.includes(parsed.hostname) &&
      ![...parsed.searchParams.keys()].some((key) =>
        TARGET_PARAMS.includes(key.toLowerCase()),
      )
    );
  } catch {
    return false;
  }
}

// 풀 수 없는 접속 문자열은 붙기 전에 막는다(드라이버가 오류 메시지에 통째로 넣을 수 있다).
function isWellFormedPostgresUrl(url: string): boolean {
  if (url !== url.trim()) return false;
  try {
    const { protocol } = new URL(url);
    if (!isPostgresProtocol(protocol)) return false;
    const parsed = new URL(`http:${url.slice(protocol.length)}`);
    return (
      parsed.hostname.includes(".") &&
      parsed.username !== "" &&
      parsed.password !== ""
    );
  } catch {
    return false;
  }
}

export type MigrationTarget =
  | { kind: "skip"; reason: string }
  | {
      kind: "apply";
      connection: DbConnection;
      label: string;
      // 시험 서버 빌드에서만 붙는다. 프로덕션·dev 결과에는 이 키가 없다.
      staging?: true;
    };

export function resolveMigrationTarget(
  env: Record<string, string | undefined>,
  mode: "deploy" | "dev",
): MigrationTarget {
  if (mode === "deploy") {
    if (isStaging(env)) {
      const db = env.CLOUD_SQL_DATABASE ?? "";
      if (
        env.DB_CONNECTION !== "cloudsql" ||
        !db.endsWith(STAGING_DB_SUFFIX) ||
        db.length <= STAGING_DB_SUFFIX.length
      ) {
        throw new Error(
          `시험 서버 빌드의 DB 가 시험 DB(…${STAGING_DB_SUFFIX})가 아니라 멈춥니다.`,
        );
      }
      let connection: DbConnection;
      try {
        connection = resolveDbConnection(env, "deploy");
      } catch (error) {
        const detail = error instanceof Error ? error.message : "";
        throw new Error(
          `시험 서버 빌드의 DB 연결 설정이 없어 마이그레이션을 적용할 수 없습니다(${detail}).`,
        );
      }
      return { kind: "apply", connection, label: "시험 서버", staging: true };
    }
    if (env.VERCEL_ENV !== "production") {
      return {
        kind: "skip",
        reason: "프로덕션 빌드가 아니라 마이그레이션을 건너뜀",
      };
    }
    let connection: DbConnection;
    try {
      connection = resolveDbConnection(env, "deploy");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      throw new Error(
        `프로덕션 빌드의 DB 연결 설정이 없어 마이그레이션을 적용할 수 없습니다(${detail}).`,
      );
    }
    if (connection.kind === "url" && !isWellFormedPostgresUrl(connection.url)) {
      throw new Error(
        "프로덕션 빌드의 DATABASE_URL_UNPOOLED 모양이 올바르지 않아 마이그레이션을 적용할 수 없습니다(따옴표·공백·특수 문자를 확인).",
      );
    }
    return { kind: "apply", connection, label: "프로덕션" };
  }

  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL 이 없습니다.");
  }
  if (!isLocalDatabase(url)) {
    throw new Error(
      "DATABASE_URL 이 세션 안 로컬 Postgres(127.0.0.1·localhost)가 아니라 멈춥니다. 이 명령은 로컬 개발 DB 에서만 돕니다.",
    );
  }
  return {
    kind: "apply",
    connection: { kind: "url", url },
    label: new URL(url).hostname,
  };
}

// 마이그레이션 스크립트가 출력할 오류 문구. 배포 모드는 빌드 로그(세션이 읽음)에 남으므로 드라이버·Postgres 메시지를
// 그대로 내지 않는다. 메시지에는 접속 문자열(비밀번호 포함)이나 회원 칸의 값이 들어갈 수 있다. SQLSTATE 만 남긴다.
export function migrationErrorMessage(
  error: unknown,
  mode: "deploy" | "dev",
): string {
  if (mode === "dev") {
    return error instanceof Error ? error.message : String(error);
  }
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  if (/^[0-9A-Z]{5}$/.test(code)) {
    return `마이그레이션 실패(SQLSTATE ${code}). 내용은 로컬 개발 DB 에서 같은 마이그레이션을 돌려 확인합니다.`;
  }
  // 연결 단계 오류(커넥터·OIDC·네트워크)의 code 는 E 로 시작하는 고정 이름이라 값이 섞이지 않는다.
  if (/^E[A-Z0-9_]{2,40}$/.test(code)) {
    return `DB 연결 실패(code ${code}). Cloud SQL·Workload Identity·Vercel 환경 변수 설정을 확인합니다.`;
  }
  return "마이그레이션 실패(SQLSTATE 알 수 없음). 내용은 로컬 개발 DB 에서 같은 마이그레이션을 돌려 확인합니다.";
}

// 적용할 마이그레이션. 규칙은 drizzle migrator 와 같다(마지막 적용 기록보다 journal 날짜가 늦은 것).
// skipped: 마지막 적용보다 날짜가 이른데 적용 기록이 없는 것. 따로 만든 두 마이그레이션 PR 이 만든 순서와 다르게
// 머지되면 생긴다. drizzle 은 조용히 건너뛰지만 머지 = 적용이라 빌드를 멈춰야 한다.
// 기록은 시각(created_at)이나 해시로 맞춘다. 예전 도구가 쓴 기록은 시각이 journal 과 다를 수 있어, 그보다 이른
// 마이그레이션 수만큼 기록이 있으면 빠진 것이 없다고 본다(시각만 보고 멈추면 멀쩡한 배포가 막힌다).
export function planMigrations<
  T extends { folderMillis: number; hash: string },
>(
  migrations: readonly T[],
  appliedRows: readonly { millis: number; hash: string }[],
): { pending: T[]; skipped: T[] } {
  if (appliedRows.length === 0) {
    return { pending: [...migrations], skipped: [] };
  }
  const last = Math.max(...appliedRows.map((r) => r.millis));
  const millis = new Set(appliedRows.map((r) => r.millis));
  const hashes = new Set(appliedRows.map((r) => r.hash));
  const older = migrations.filter((m) => m.folderMillis <= last);
  const unmatched = older.filter(
    (m) => !millis.has(m.folderMillis) && !hashes.has(m.hash),
  );
  return {
    pending: migrations.filter((m) => m.folderMillis > last),
    skipped: appliedRows.length < older.length ? unmatched : [],
  };
}

// 시험 DB 의 적용 기록이 저장소와 어긋났는지(건너뛴 것이 있거나, 저장소에 시각·해시가 모두 같은 마이그레이션이 없는 기록이 있음).
// 어긋나면 시험 DB 를 비우고 다시 만든다. 시험 DB 기록은 이 스크립트만 쓰므로 시각과 해시가 함께 맞아야 한다:
// 지우고 db:generate 로 다시 만든 마이그레이션은 SQL 이 같아 해시는 같고 시각만 새것이라, 둘 중 하나만 보면 같은 SQL 을 두 번 적용한다.
export function migrationsDiverged(
  migrations: readonly { folderMillis: number; hash: string }[],
  appliedRows: readonly { millis: number; hash: string }[],
): boolean {
  if (planMigrations(migrations, appliedRows).skipped.length > 0) return true;
  const known = new Set(migrations.map((m) => `${m.folderMillis}:${m.hash}`));
  return appliedRows.some((r) => !known.has(`${r.millis}:${r.hash}`));
}

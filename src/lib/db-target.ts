// 마이그레이션 스크립트(scripts/migrate.mjs·db-reset-dev.mjs)가 어느 DB 에 붙을지 정한다(#139, 설계 §5.4).
// 배포는 Vercel 프로덕션 빌드에서만, 개발 명령은 개발 브랜치(dev)에서만 돈다.
// 스크립트가 Node 타입 지우기로 직접 import 하므로 지울 수 없는 TS 문법과 server-only 를 쓰지 않는다.
// 오류 메시지에는 URL 을 넣지 않는다(비밀번호·프로덕션 호스트가 빌드 로그에 남지 않게).

// 개발 브랜치 엔드포인트. 회원 데이터가 없어 저장소에 적어도 된다. 브랜치를 다시 만들면 바꾼다.
export const DEV_ENDPOINT_IDS: readonly string[] = Object.freeze([
  "ep-floral-tooth-a1iadxpy",
]);

const POOLER_SUFFIX = "-pooler";

function stripPooler(label: string): string {
  return label.endsWith(POOLER_SUFFIX)
    ? label.slice(0, -POOLER_SUFFIX.length)
    : label;
}

export function endpointId(url: string): string {
  return stripPooler(new URL(url).hostname.split(".")[0]);
}

export function isDevDatabase(url: string): boolean {
  try {
    return DEV_ENDPOINT_IDS.includes(endpointId(url));
  } catch {
    return false;
  }
}

export function unpooledUrl(url: string): string {
  const parsed = new URL(url);
  const [first, ...rest] = parsed.hostname.split(".");
  parsed.hostname = [stripPooler(first), ...rest].join(".");
  return parsed.toString();
}

// 드라이버(@neondatabase/serverless)와 같은 방법으로 푼다: 스킴을 http: 로 바꿔 다시 읽는다.
function isWellFormedPostgresUrl(url: string): boolean {
  if (url !== url.trim()) return false;
  try {
    const { protocol } = new URL(url);
    if (protocol !== "postgres:" && protocol !== "postgresql:") return false;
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
  | { kind: "apply"; url: string; label: string };

export function resolveMigrationTarget(
  env: Record<string, string | undefined>,
  mode: "deploy" | "dev",
): MigrationTarget {
  if (mode === "deploy") {
    if (env.VERCEL_ENV !== "production") {
      return {
        kind: "skip",
        reason: "프로덕션 빌드가 아니라 마이그레이션을 건너뜀",
      };
    }
    const url = env.DATABASE_URL_UNPOOLED;
    if (!url) {
      throw new Error(
        "프로덕션 빌드에 DATABASE_URL_UNPOOLED 가 없어 마이그레이션을 적용할 수 없습니다.",
      );
    }
    // 드라이버는 풀 수 없는 접속 문자열을 오류 메시지에 통째로 넣는다. 붙기 전에 여기서 막는다.
    if (!isWellFormedPostgresUrl(url)) {
      throw new Error(
        "프로덕션 빌드의 DATABASE_URL_UNPOOLED 모양이 올바르지 않아 마이그레이션을 적용할 수 없습니다(따옴표·공백·특수 문자를 확인).",
      );
    }
    return { kind: "apply", url, label: "프로덕션" };
  }

  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL 이 없습니다.");
  }
  if (!isDevDatabase(url)) {
    throw new Error(
      "DATABASE_URL 이 개발 브랜치가 아니라 멈춥니다. 이 명령은 개발 브랜치(src/lib/db-target.ts 의 DEV_ENDPOINT_IDS)에서만 돕니다.",
    );
  }
  const direct = unpooledUrl(url);
  return { kind: "apply", url: direct, label: new URL(direct).hostname };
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
  const sqlstate = /^[0-9A-Z]{5}$/.test(code) ? code : "알 수 없음";
  return `마이그레이션 실패(SQLSTATE ${sqlstate}). 내용은 개발 브랜치에서 같은 마이그레이션을 돌려 확인합니다.`;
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

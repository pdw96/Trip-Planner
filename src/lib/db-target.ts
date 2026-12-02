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

// 시험 서버(Vercel 사용자 지정 환경 `staging`) 판단과 시험 계정 상수(#292).
// 앱·scripts/migrate.mjs·로그인 플러그인이 함께 쓴다. 스크립트가 Node 타입 지우기로 직접 import 하므로
// 지울 수 없는 TS 문법(enum, namespace, 매개변수 속성)과 server-only 를 쓰지 않는다.

export type Env = Record<string, string | undefined>;

export const STAGING_DB_SUFFIX = "_staging";
const MIN_LOGIN_PASSWORD_LENGTH = 32;

export function isStaging(env: Env): boolean {
  return env.VERCEL_ENV === "preview" && env.VERCEL_TARGET_ENV === "staging";
}

// 시험 계정 로그인은 시험 서버 + 충분히 긴 비밀번호 + Cloud SQL 연결 + 시험 DB 이름이 모두 맞을 때만.
// 연결·DB 이름 조건은 마이그레이션의 시험 서버 판정(db-target.ts resolveMigrationTarget)과 같다.
export function stagingLoginEnabled(env: Env): boolean {
  const db = env.CLOUD_SQL_DATABASE ?? "";
  return (
    isStaging(env) &&
    (env.STAGING_LOGIN_PASSWORD?.length ?? 0) >= MIN_LOGIN_PASSWORD_LENGTH &&
    env.DB_CONNECTION === "cloudsql" &&
    db.endsWith(STAGING_DB_SUFFIX) &&
    db.length > STAGING_DB_SUFFIX.length
  );
}

export const STAGING_ACCOUNTS: readonly {
  key: "a" | "b";
  id: string;
  email: string;
  name: string;
}[] = Object.freeze([
  {
    key: "a",
    id: "staging-test-a",
    email: "staging-a@example.invalid",
    name: "시험 A",
  },
  {
    key: "b",
    id: "staging-test-b",
    email: "staging-b@example.invalid",
    name: "시험 B",
  },
]);

export function stagingAccount(
  key: unknown,
): (typeof STAGING_ACCOUNTS)[number] | null {
  return STAGING_ACCOUNTS.find((account) => account.key === key) ?? null;
}

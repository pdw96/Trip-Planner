// 사람 확인이 필요한 PR 의 기준. 이 파일의 목록이 위험 경로·통제면의 유일한 기준이다. CLAUDE.md 는 목록을 옮기지 않고 여기를 가리킨다.
// 설계: docs/superpowers/specs/2026-11-17-ai-native-workflow-design.md (6.4),
//       docs/superpowers/specs/2026-12-18-staging-server-design.md (5.2, #292)
//
// PR 의 기준 브랜치에 따라 판정한다(gatePolicy).
// - `main`(출시·급한 수정, release): 바뀐 파일과 상관없이 늘 승인이 필요하다. 문구에는 위험 경로 목록을 보인다.
// - `dev`(control): 통제면(isControlPlane — .github/·.claude/·CLAUDE(.local).md·AGENTS(.override).md·.mcp.json·.gitattributes)을 건드렸을 때만 필요하다.
//   세션이 기본 브랜치(dev)의 설정·규칙으로 일하고, dev 의 게이트가 다음 PR 을 판정하기 때문이다.
//   그 밖의 위험 경로는 dev 에서는 시험 서버에만 닿으므로 출시 PR 에서 본다.
// - 그 밖(risky): 위험 경로 목록만 고른다(확인 명령용). 브랜치 규칙이 없고, 게이트도 판정하지 않는다.
//
// 승인을 받고 통과를 알리는 일은 human-gate-app.mjs 가 한다(#203).
import { execFileSync } from "node:child_process";

export const RISKY_FILES = Object.freeze([
  "src/db/schema.ts",
  "src/db/index.ts",
  "drizzle.config.ts",
  "src/lib/auth.ts",
  "src/lib/auth-client.ts",
  "src/lib/session.ts",
  "next.config.ts",
  ".env.example",
  "package.json",
  "package-lock.json",
  "vercel.json",
  "proxy.ts",
  "src/proxy.ts",
  "CLAUDE.md",
  "AGENTS.md",
  ".mcp.json",
  "biome.json",
  "tsconfig.json",
  // #139: 프로덕션 마이그레이션·DB 대상 판정·통계 주소(열쇠 확인, 집계가 원본을 내보내지 않는지)는 사람이 본다.
  "scripts/migrate.mjs",
  "scripts/db-reset-dev.mjs",
  "src/lib/db-target.ts",
  // #146: 앱·마이그레이션의 DB 연결(Neon 접속 문자열 / Cloud SQL 커넥터 + OIDC)을 고른다. 프로덕션 접속 대상을 정한다.
  "src/lib/db-connect.ts",
  "src/lib/stats-guard.ts",
  "src/db/queries/stats.ts",
  // #194: 만료 세션 정리 쿼리. 조건을 잘못 고치면 쓰던 회원 세션이 지워지거나 IP 가 남는다.
  "src/db/queries/purge.ts",
  // #153: vercel.json 의 ignoreCommand 가 부르는 스크립트. 프로덕션 빌드에서 가장 먼저 돌고 배포 여부를 정한다.
  "scripts/ignore-build.sh",
  // #159: 서버 로그 거르개. 처리방침의 "로그에 회원 내용이 남지 않는다"를 지키고, instrumentation 은 외부 오류 수집(위탁·국외 이전)이 붙는 자리다.
  "src/instrumentation.ts",
  "src/lib/log-scrub.ts",
  // #164: 프로덕션 Cloud SQL 의 OIDC 인증(db-connect.ts 에서 옮김). 프로덕션이 어떻게 접속하는지 정한다.
  "src/lib/gcp-auth.ts",
  // #164: 회원 접속기록. memberAccessLog 시행일이 IP 수집을 시작하고, 기록 칸·파일 이름·버킷 쓰기·탈퇴 순서(기록 뒤 삭제)를 정한다.
  "src/lib/member-access.ts",
  "src/lib/member-access-store.ts",
  "src/lib/member-access-gate.ts",
  "src/lib/member-access-record.ts",
  "src/lib/privacy-versions.ts",
  "src/app/account/actions.ts",
  // #144: 운영자 판정. OPERATOR_EMAIL 과 같은 계정에게 모든 회원의 앱 안 문의를 보이고 답하게 한다.
  "src/lib/operator.ts",
  "src/lib/inquiry-input.ts",
  "src/db/queries/inquiries.ts",
  "src/app/account/inquiries/actions.ts",
  "src/app/operator/page.tsx",
  // #292: 시험 서버 판단과 시험 계정 로그인. 판단이 틀리면 프로덕션에 비밀번호 로그인이 열린다.
  "src/lib/staging.ts",
  "src/lib/staging-login-plugin.ts",
  // #292: 프로덕션 마이그레이션(migrate.mjs --deploy)이 불러오는 모듈이고, 시험 DB 를 비우는 DROP SCHEMA 를 가진다.
  "scripts/staging-db.mjs",
]);

export const RISKY_PREFIXES = Object.freeze([
  "drizzle/",
  "src/app/api/auth/",
  ".github/",
  ".claude/",
  "src/app/api/internal/",
  // #146: GCP 자원(Cloud SQL, 접속기록 버킷·잠금, IAM, Workload Identity)을 정하는 Terraform. 운영자가 적용한다.
  "infra/",
]);

// 저장소 루트의 vercel.* (vercel.json·vercel.ts·vercel.js·vercel.mjs·vercel.cjs·vercel.mts 등)는 빌드 명령을 바꿀 수 있다(#139).
const VERCEL_CONFIG = /^vercel\.[^/]+$/;

export function isRisky(file) {
  return (
    RISKY_FILES.includes(file) ||
    VERCEL_CONFIG.test(file) ||
    RISKY_PREFIXES.some((prefix) => file.startsWith(prefix))
  );
}

// #292: 통제면 — 세션·리뷰어의 권한·규칙과 게이트 자신. `dev` 로 가는 PR 은 이것만 사람이 본다.
// 기준은 여기 한 곳이다.
// - 이름이 .gitattributes 인 파일은 깊이와 상관없이: 체크아웃할 때 게이트 스크립트의 글자를 바꿀 수 있다(#203).
// - 이름이 CLAUDE.md·CLAUDE.local.md·AGENTS.md·AGENTS.override.md 인 파일은 깊이와 상관없이: Claude Code 는 하위 폴더의 CLAUDE.md 를,
//   Codex 는 하위 폴더의 AGENTS.md 와, 같은 폴더에서 그보다 먼저 찾는 AGENTS.override.md 를 지시로 읽는다.
// - 어느 깊이든 `.claude/` 폴더 안: Claude Code 가 하위 폴더의 `.claude/skills/` 등도 찾아 쓴다.
// - 저장소 루트의 `.github/`(워크플로·게이트 스크립트)와 `.mcp.json`(MCP 서버 설정).
// 이것들이 사람 확인 없이 dev 에 들어가면 다음 세션이나 다음 dev PR 의 판정을 리뷰 전 코드가 바꿀 수 있다.
export const CONTROL_PLANE_NAMES = Object.freeze([
  "CLAUDE.md",
  // Claude Code 가 CLAUDE.md 와 함께 읽는 개인 지시 파일. .gitignore 에 없어 커밋될 수 있다.
  "CLAUDE.local.md",
  "AGENTS.md",
  "AGENTS.override.md",
  // #203: working-tree-encoding 등은 체크아웃할 때 파일의 글자를 바꾼다. 게이트 스크립트를 아무 일도 하지 않게 만들 수 있다.
  ".gitattributes",
]);
export const CONTROL_PLANE_DIRS = Object.freeze([".claude"]);
export const CONTROL_PLANE_FILES = Object.freeze([".mcp.json"]);
export const CONTROL_PLANE_PREFIXES = Object.freeze([".github/"]);

export function isControlPlane(file) {
  const segments = file.split("/");
  return (
    CONTROL_PLANE_NAMES.includes(segments.at(-1)) ||
    // 마지막 칸도 본다: `.claude` 라는 이름의 링크는 다른 폴더를 설정 폴더로 만든다(#203).
    segments.some((name) => CONTROL_PLANE_DIRS.includes(name)) ||
    CONTROL_PLANE_FILES.includes(file) ||
    CONTROL_PLANE_PREFIXES.some((prefix) => file.startsWith(prefix))
  );
}

// PR 기준 브랜치에 따른 판정 방식. "release" | "control" | "risky".
export function gatePolicy(baseBranch) {
  if (baseBranch === "main") return "release";
  if (baseBranch === "dev") return "control";
  return "risky";
}

// 판정 방식에 따라 사람이 볼 파일. release·risky 는 위험 경로, control 은 통제면.
export function gatedFiles(policy, files) {
  return files.filter(policy === "control" ? isControlPlane : isRisky);
}

const git = (args, cwd) =>
  execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 << 20 });

// 기준 브랜치의 ref. 줄여 쓰면(`origin/dev`) git 이 같은 이름의 태그(refs/tags/origin/dev)를 먼저 골라,
// 태그를 올릴 수 있는 쪽이 비교 기준을 바꿔 변경을 숨길 수 있다(#203). checkout 은 태그도 모두 받는다.
export const baseRefOf = (base) => `refs/remotes/origin/${base}`;

const mergeBase = (baseRef, sha, cwd) =>
  git(["merge-base", baseRef, sha], cwd).trim();

// PR 쪽에서 바뀐 파일. rename 은 옛 경로와 새 경로를 모두 센다(--no-renames).
// -z: 한글 등 non-ASCII 파일명을 git 이 따옴표로 감싸 바꾸지 않도록 NUL 로 구분해 받는다.
export function changedFiles(baseRef, sha, cwd) {
  const base = mergeBase(baseRef, sha, cwd);
  return git(["diff", "--name-only", "-z", "--no-renames", base, sha], cwd)
    .split("\0")
    .filter(Boolean);
}

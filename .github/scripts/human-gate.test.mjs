import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  baseRefOf,
  changedFiles,
  gatedFiles,
  gatePolicy,
  isControlPlane,
  isRisky,
} from "./human-gate.mjs";

// 임시 git 저장소를 만들고, 그 안에서 git 명령과 파일 쓰기를 하는 도우미.
function makeRepo() {
  const dir = mkdtempSync(path.join(tmpdir(), "human-gate-"));
  const git = (...args) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  const write = (file, content) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  };
  const commit = (message) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  write("CLAUDE.md", "rule\n");
  write("README.md", "readme\n");
  write("src/app/page.tsx", "page\n");
  write("src/lib/session.ts", "session\n");
  write("src/db/index.ts", "db\n");
  commit("base");
  git("checkout", "-q", "-b", "feature");
  return { dir, git, write, commit };
}

test("isRisky: 목록의 파일과 접두어는 위험", () => {
  for (const f of [
    "src/db/schema.ts",
    "drizzle/0002_x.sql",
    "drizzle/meta/_journal.json",
    "src/app/api/auth/[...all]/route.ts",
    ".github/workflows/ci.yml",
    ".claude/settings.json",
    "CLAUDE.md",
    "package-lock.json",
    "src/proxy.ts",
  ])
    assert.equal(isRisky(f), true, f);
});

test("isRisky: 마이그레이션·DB 대상·통계 주소는 위험 (#139)", () => {
  for (const f of [
    "scripts/migrate.mjs",
    "scripts/db-reset-dev.mjs",
    "src/lib/db-target.ts",
    "src/lib/stats-guard.ts",
    "src/db/queries/stats.ts",
    "src/app/api/internal/stats/route.ts",
    "src/app/api/internal/other/route.ts",
    "vercel.ts",
    "vercel.mjs",
    "vercel.js",
    "vercel.cjs",
    "vercel.mts",
  ])
    assert.equal(isRisky(f), true, f);
});

test("isRisky: Vercel 빌드 건너뛰기 스크립트는 위험 (#153)", () => {
  assert.equal(isRisky("scripts/ignore-build.sh"), true);
});

test("isRisky: 로그 거르개는 위험, 그 시험은 아니다 (#159)", () => {
  assert.equal(isRisky("src/instrumentation.ts"), true);
  assert.equal(isRisky("src/lib/log-scrub.ts"), true);
  assert.equal(isRisky("src/lib/log-scrub.test.mjs"), false);
});

test("isRisky: 접속기록·탈퇴 순서·프로덕션 OIDC 는 위험, 그 시험은 아니다 (#164)", () => {
  for (const f of [
    "src/lib/gcp-auth.ts",
    "src/lib/member-access.ts",
    "src/lib/member-access-store.ts",
    "src/lib/member-access-gate.ts",
    "src/lib/member-access-record.ts",
    "src/lib/privacy-versions.ts",
    "src/app/account/actions.ts",
  ])
    assert.equal(isRisky(f), true, f);
  assert.equal(isRisky("src/lib/member-access-gate.test.mjs"), false);
  assert.equal(isRisky("src/app/account/messages.ts"), false);
});

test("isRisky: 만료 세션 정리 쿼리는 위험 (#194)", () => {
  assert.equal(isRisky("src/db/queries/purge.ts"), true);
  assert.equal(isRisky("src/app/api/internal/purge/route.ts"), true);
});

test("isRisky: infra/ 의 Terraform 은 위험 (#146)", () => {
  for (const f of [
    "infra/sql.tf",
    "infra/README.md",
    "infra/modules/x/main.tf",
  ]) {
    assert.equal(isRisky(f), true, f);
  }
  assert.equal(isRisky("docs/infra.md"), false);
  assert.equal(isRisky("src/infra/x.ts"), false);
});

test("isRisky: DB 연결 모듈은 위험, 그 시험은 아니다 (#146)", () => {
  assert.equal(isRisky("src/lib/db-connect.ts"), true);
  assert.equal(isRisky("src/lib/db-connect.test.mjs"), false);
});

test("isRisky: 통계 가공과 권한 기록은 위험이 아니다 (#139)", () => {
  for (const f of [
    "src/lib/stats-shape.ts",
    "docs/access-rights.md",
    "src/app/api/internalx/route.ts",
    "src/vercel.ts",
  ])
    assert.equal(isRisky(f), false, f);
});

test("isRisky: 비슷한 이름은 위험이 아니다", () => {
  for (const f of [
    "src/lib/authz.ts",
    "drizzle-notes.md",
    "src/app/api/authors/x.ts",
    "docs/.github/x",
    "src/app/page.tsx",
    "docs/CLAUDE.md",
  ])
    assert.equal(isRisky(f), false, f);
});

test("changedFiles: 한글 등 non-ASCII 위험 파일명도 센다", () => {
  const { dir, write, commit } = makeRepo();
  write(".github/workflows/승인.yml", "on: push\n");
  write("drizzle/0003_한글.sql", "select 1;\n");
  commit("non-ascii risky files");
  assert.deepEqual(changedFiles("main", "HEAD", dir).sort(), [
    ".github/workflows/승인.yml",
    "drizzle/0003_한글.sql",
  ]);
});

test("changedFiles: rename 의 옛 경로와 삭제도 센다", () => {
  const { dir, git, commit } = makeRepo();
  git("mv", "src/lib/session.ts", "src/lib/sess.ts");
  git("rm", "-q", "src/db/index.ts");
  commit("rename and delete");
  assert.deepEqual(changedFiles("main", "HEAD", dir).sort(), [
    "src/db/index.ts",
    "src/lib/sess.ts",
    "src/lib/session.ts",
  ]);
});

test("isRisky: 시험 서버 판단·시험 계정 로그인은 위험, 그 시험은 아니다 (#292)", () => {
  assert.equal(isRisky("src/lib/staging.ts"), true);
  assert.equal(isRisky("src/lib/staging-login-plugin.ts"), true);
  assert.equal(isRisky("src/lib/staging.test.mjs"), false);
  // 프로덕션 마이그레이션이 불러오고 DROP SCHEMA 를 가진다.
  assert.equal(isRisky("scripts/staging-db.mjs"), true);
});

test("gatePolicy: 기준 브랜치별 판정 (#292)", () => {
  assert.equal(gatePolicy("main"), "release");
  assert.equal(gatePolicy("dev"), "control");
  assert.equal(gatePolicy("feature/x"), "risky");
  assert.equal(gatePolicy("main-old"), "risky");
  assert.equal(gatePolicy("develop"), "risky");
});

test("isControlPlane: dev 에서 사람 승인이 필요한 통제면 (#292)", () => {
  for (const f of [
    ".github/workflows/ci.yml",
    ".github/scripts/human-gate.mjs",
    ".claude/settings.json",
    "CLAUDE.md",
    "AGENTS.md",
    ".mcp.json",
    // 하위 폴더의 지시 파일도 세션(CLAUDE.md·.claude/skills)과 Codex(AGENTS.md)가 읽는다.
    "docs/CLAUDE.md",
    "src/AGENTS.md",
    // Codex 는 같은 폴더에서 AGENTS.override.md 를 AGENTS.md 보다 먼저 찾는다.
    "AGENTS.override.md",
    "src/AGENTS.override.md",
    "src/.claude/skills/x/SKILL.md",
    "src/app/.claude/settings.json",
    "CLAUDE.local.md",
    "src/CLAUDE.local.md",
  ])
    assert.equal(isControlPlane(f), true, f);
  for (const f of [
    "src/lib/auth.ts",
    "drizzle/0001.sql",
    "infra/sql.tf",
    "vercel.json",
    "package.json",
    "docs/.github/x",
    "docs/.mcp.json",
    ".claude-notes.md",
    "src/.claude-notes/x.md",
    "CLAUDE.md.bak",
    "notCLAUDE.md",
    "docs/notAGENTS.md",
    "AGENTS.override.md.bak",
    "CLAUDE.local.md.bak",
  ])
    assert.equal(isControlPlane(f), false, f);
});

test("gatedFiles: release·risky 는 위험 경로, control 은 통제면 (#292)", () => {
  const files = ["src/lib/auth.ts", "CLAUDE.md", "src/app/page.tsx"];
  assert.deepEqual(gatedFiles("control", files), ["CLAUDE.md"]);
  assert.deepEqual(gatedFiles("release", files), [
    "src/lib/auth.ts",
    "CLAUDE.md",
  ]);
  assert.deepEqual(gatedFiles("risky", files), [
    "src/lib/auth.ts",
    "CLAUDE.md",
  ]);
});

test("baseRefOf: 같은 이름의 태그가 기준 브랜치를 가로채지 못한다 (#203)", () => {
  const { dir, git, write, commit } = makeRepo();
  git("update-ref", "refs/remotes/origin/dev", "main");
  write("CLAUDE.md", "evil\n");
  const sha = commit("evil");
  // git 은 `origin/dev` 를 refs/tags/origin/dev 에서 먼저 찾는다.
  git("tag", "origin/dev", sha);
  assert.deepEqual(changedFiles(baseRefOf("dev"), sha, dir), ["CLAUDE.md"]);
});

test("isControlPlane: 체크아웃한 게이트를 바꾸는 .gitattributes, .claude 라는 링크 (#203)", () => {
  // .gitattributes 의 working-tree-encoding 은 체크아웃할 때 스크립트의 글자를 바꾼다.
  for (const f of [
    ".gitattributes",
    "src/.gitattributes",
    ".claude",
    "src/.claude",
  ])
    assert.equal(isControlPlane(f), true, f);
  for (const f of [".gitignore", "docs/gitattributes.md", "src/claude"])
    assert.equal(isControlPlane(f), false, f);
});

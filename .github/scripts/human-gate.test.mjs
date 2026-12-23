import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  approvalMarker,
  baseRefOf,
  changedFiles,
  decide,
  findApprovalHash,
  gatedFiles,
  gatePolicy,
  isBotActor,
  isControlPlane,
  isHumanApprovalEvent,
  isRisky,
  lastLabeledAt,
  patchHash,
  releaseHash,
  riskyFiles,
  riskyPatchHash,
  waitForApprovalHash,
} from "./human-gate.mjs";

const pick = ({ pass, removeLabel, recordApproval }) => ({
  pass,
  removeLabel,
  recordApproval,
});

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
  const lines = (prefix) =>
    `${Array.from({ length: 40 }, (_, i) => `${prefix} ${i}`).join("\n")}\n`;
  git("init", "-q", "-b", "main");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  write("CLAUDE.md", lines("rule"));
  write("README.md", "readme\n");
  write("src/app/page.tsx", "page\n");
  write("src/lib/session.ts", "session\n");
  write("src/db/index.ts", "db\n");
  commit("base");
  git("checkout", "-q", "-b", "feature");
  return { dir, git, write, commit, lines };
}

// CLAUDE.md 의 n 번째 줄만 바꾼 내용.
const editLine = (lines, n, text) =>
  lines
    .split("\n")
    .map((l, i) => (i === n ? text : l))
    .join("\n");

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

test("decide: 위험 파일이 없으면 라벨과 무관하게 통과, 아무것도 하지 않는다", () => {
  for (const hasLabel of [true, false])
    assert.deepEqual(
      pick(
        decide({
          required: false,
          risky: [],
          hasLabel,
          labeledNow: hasLabel,
          approvedHash: null,
          currentHash: "h1",
        }),
      ),
      { pass: true, removeLabel: false, recordApproval: false },
    );
});

test("decide: 위험 파일이 있고 라벨이 없으면 실패, 메시지에 파일 목록", () => {
  const r = decide({
    required: true,
    risky: ["CLAUDE.md"],
    hasLabel: false,
    labeledNow: false,
    approvedHash: null,
    currentHash: "h1",
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: false,
    recordApproval: false,
  });
  assert.match(r.message, /CLAUDE\.md/);
  assert.match(r.message, /human-approved/);
});

test("decide: 방금 라벨이 붙었으면 지금 상태를 승인으로 기록하고 통과", () => {
  assert.deepEqual(
    pick(
      decide({
        required: true,
        risky: ["CLAUDE.md"],
        hasLabel: true,
        labeledNow: true,
        approvedHash: "old",
        currentHash: "h1",
      }),
    ),
    { pass: true, removeLabel: false, recordApproval: true },
  );
});

test("decide: 라벨이 있고 승인 기록과 지금이 같으면 통과", () => {
  assert.deepEqual(
    pick(
      decide({
        required: true,
        risky: ["CLAUDE.md"],
        hasLabel: true,
        labeledNow: false,
        approvedHash: "h1",
        currentHash: "h1",
      }),
    ),
    { pass: true, removeLabel: false, recordApproval: false },
  );
});

test("decide: 라벨이 있지만 승인 기록과 다르면 실패 + 라벨 제거", () => {
  const r = decide({
    required: true,
    risky: ["CLAUDE.md"],
    hasLabel: true,
    labeledNow: false,
    approvedHash: "h0",
    currentHash: "h1",
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: true,
    recordApproval: false,
  });
  assert.match(r.message, /승인을 해제/);
});

test("decide: 라벨이 있지만 승인 기록이 아직 없으면 실패하되 라벨은 남긴다 (labeled 실행이 기록할 수 있게)", () => {
  const r = decide({
    required: true,
    risky: ["CLAUDE.md"],
    hasLabel: true,
    labeledNow: false,
    approvedHash: null,
    currentHash: "h1",
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: false,
    recordApproval: false,
  });
  assert.match(r.message, /다시 붙이세요/);
});

test("riskyFiles: 한글 등 non-ASCII 위험 파일명도 센다", () => {
  const { dir, write, commit } = makeRepo();
  write(".github/workflows/승인.yml", "on: push\n");
  write("drizzle/0003_한글.sql", "select 1;\n");
  commit("non-ascii risky files");
  assert.deepEqual(riskyFiles("main", "HEAD", dir).sort(), [
    ".github/workflows/승인.yml",
    "drizzle/0003_한글.sql",
  ]);
});

test("riskyPatchHash: 같은 줄 변경이라도 위치(주변 코드)가 다르면 다르다", () => {
  const { dir, git, write, commit } = makeRepo();
  const src = (displayRet, authRet) =>
    [
      "export function display() {",
      "  const label = 'x';",
      `  return ${displayRet};`,
      "}",
      "",
      "// spacer 1",
      "// spacer 2",
      "// spacer 3",
      "// spacer 4",
      "",
      "export function authorize() {",
      "  const role = 'y';",
      `  return ${authRet};`,
      "}",
      "",
    ].join("\n");
  git("checkout", "-q", "main");
  write("src/lib/auth.ts", src("false", "false"));
  commit("base auth");
  git("checkout", "-q", "-B", "feature");
  write("src/lib/auth.ts", src("true", "false"));
  const approved = commit("display returns true");
  write("src/lib/auth.ts", src("false", "true"));
  commit("move the change into authorize");
  assert.notEqual(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("findApprovalHash: github-actions[bot] 의 마지막 기록만 읽는다", () => {
  const bot = { login: "github-actions[bot]" };
  const comments = [
    { user: bot, body: approvalMarker("a0") },
    { user: { login: "pdw96" }, body: "평범한 코멘트" },
    { user: bot, body: `승인 기록\n${approvalMarker("b1")}` },
    { user: { login: "pdw96" }, body: approvalMarker("cc") },
  ];
  assert.equal(findApprovalHash(comments), "b1");
  assert.equal(findApprovalHash([]), null);
});

test("riskyFiles: rename 의 옛 경로와 삭제도 센다", () => {
  const { dir, git, commit } = makeRepo();
  git("mv", "src/lib/session.ts", "src/lib/sess.ts");
  git("rm", "-q", "src/db/index.ts");
  commit("rename and delete");
  assert.deepEqual(riskyFiles("main", "HEAD", dir).sort(), [
    "src/db/index.ts",
    "src/lib/session.ts",
  ]);
});

test("riskyPatchHash: main 병합만으로는 바뀌지 않는다", () => {
  const { dir, git, write, commit, lines } = makeRepo();
  write("CLAUDE.md", editLine(lines("rule"), 30, "branch edit"));
  const approved = commit("branch edits CLAUDE.md");
  git("checkout", "-q", "main");
  write("README.md", "readme v2\n");
  commit("main edits README");
  git("checkout", "-q", "feature");
  git("merge", "-q", "--no-edit", "main");
  assert.equal(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("riskyPatchHash: main 이 같은 위험 파일의 다른 줄을 고친 뒤 병합해도 바뀌지 않는다", () => {
  const { dir, git, write, commit, lines } = makeRepo();
  write("CLAUDE.md", editLine(lines("rule"), 30, "branch edit"));
  const approved = commit("branch edits line 30");
  git("checkout", "-q", "main");
  write("CLAUDE.md", editLine(lines("rule"), 2, "main edit"));
  commit("main edits line 2");
  git("checkout", "-q", "feature");
  git("merge", "-q", "--no-edit", "main");
  assert.equal(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("riskyPatchHash: 승인 뒤 위험 변경 → 안전한 변경 순서여도 승인 때와 다르다", () => {
  const { dir, write, commit, lines } = makeRepo();
  write("CLAUDE.md", editLine(lines("rule"), 30, "approved edit"));
  const approved = commit("approved state");
  write("src/lib/session.ts", "session v2\n");
  commit("risky change after approval");
  write("src/app/page.tsx", "page v2\n");
  commit("safe change on top");
  assert.notEqual(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("riskyPatchHash: 브랜치가 안전한 파일만 고치면 바뀌지 않는다", () => {
  const { dir, write, commit, lines } = makeRepo();
  write("CLAUDE.md", editLine(lines("rule"), 30, "approved edit"));
  const approved = commit("approved state");
  write("src/app/page.tsx", "page v2\n");
  commit("safe edit");
  assert.equal(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("waitForApprovalHash: 기록이 늦게 생기면 다시 읽어 찾는다", async () => {
  const bot = { login: "github-actions[bot]" };
  let calls = 0;
  const fetchComments = async () => {
    calls++;
    return calls < 3 ? [] : [{ user: bot, body: approvalMarker("ab12") }];
  };
  const hash = await waitForApprovalHash(fetchComments, {
    tries: 5,
    delayMs: 0,
  });
  assert.equal(hash, "ab12");
  assert.equal(calls, 3);
});

test("waitForApprovalHash: 끝내 없으면 정해진 횟수만 읽고 null", async () => {
  let calls = 0;
  const hash = await waitForApprovalHash(
    async () => {
      calls++;
      return [];
    },
    { tries: 4, delayMs: 0 },
  );
  assert.equal(hash, null);
  assert.equal(calls, 4);
});

test("findApprovalHash: notBefore 보다 이전 기록은 무시한다 (재승인 대기)", () => {
  const bot = { login: "github-actions[bot]" };
  const comments = [
    {
      user: bot,
      created_at: "2026-11-17T10:00:00Z",
      body: approvalMarker("aa"),
    },
  ];
  assert.equal(findApprovalHash(comments, "2026-11-17T11:00:00Z"), null);
  assert.equal(findApprovalHash(comments, "2026-11-17T09:00:00Z"), "aa");
  assert.equal(findApprovalHash(comments), "aa");
});

test("waitForApprovalHash: 라벨이 다시 붙은 뒤의 새 기록이 생길 때까지 기다린다", async () => {
  const bot = { login: "github-actions[bot]" };
  const old = {
    user: bot,
    created_at: "2026-11-17T10:00:00Z",
    body: approvalMarker("aa"),
  };
  const fresh = {
    user: bot,
    created_at: "2026-11-17T11:00:05Z",
    body: approvalMarker("bb"),
  };
  let calls = 0;
  const hash = await waitForApprovalHash(
    async () => (++calls < 2 ? [old] : [old, fresh]),
    { tries: 5, delayMs: 0, notBefore: "2026-11-17T11:00:00Z" },
  );
  assert.equal(hash, "bb");
  assert.equal(calls, 2);
});

test("riskyPatchHash: NUL 바이트가 있는 위험 파일도 내용 변경을 구분한다", () => {
  const { dir, write, commit } = makeRepo();
  write("src/lib/auth.ts", "// \0 marker\nexport const ok = () => false;\n");
  const approved = commit("approved binary-ish auth");
  write("src/lib/auth.ts", "// \0 marker\nexport const ok = () => true;\n");
  commit("flip auth");
  assert.notEqual(
    riskyPatchHash("main", "HEAD", dir),
    riskyPatchHash("main", approved, dir),
  );
});

test("lastLabeledAt: human-approved 가 마지막으로 붙은 시각만 고른다", () => {
  const events = [
    { event: "labeled", label: { name: "human-approved" }, created_at: "T1" },
    { event: "unlabeled", label: { name: "human-approved" }, created_at: "T2" },
    { event: "labeled", label: { name: "bug" }, created_at: "T3" },
    { event: "labeled", label: { name: "human-approved" }, created_at: "T4" },
    { event: "committed", created_at: "T5" },
  ];
  assert.equal(lastLabeledAt(events), "T4");
  assert.equal(lastLabeledAt([]), null);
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

test("decide: 출시 PR 은 위험 경로가 없어도 라벨이 있어야 한다 (#292)", () => {
  const r = decide({
    required: true,
    risky: [],
    hasLabel: false,
    labeledNow: false,
    approvedHash: null,
    currentHash: releaseHash("a"),
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: false,
    recordApproval: false,
  });
  assert.match(r.message, /human-approved/);
  assert.match(r.message, /- \(위험 경로 없음\)/);
});

test("decide: 출시 PR 승인은 머리 커밋에 묶인다 — 머리가 바뀌면 라벨을 뗀다 (#292)", () => {
  const r = decide({
    required: true,
    risky: [],
    hasLabel: true,
    labeledNow: false,
    approvedHash: releaseHash("a"),
    currentHash: releaseHash("b"),
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: true,
    recordApproval: false,
  });
  assert.equal(
    decide({
      required: true,
      risky: [],
      hasLabel: true,
      labeledNow: false,
      approvedHash: releaseHash("a"),
      currentHash: releaseHash("a"),
    }).pass,
    true,
  );
});

test("releaseHash: 머리 커밋마다 다르고, 같은 커밋이면 같다 (#292)", () => {
  assert.equal(releaseHash("abc"), releaseHash("abc"));
  assert.notEqual(releaseHash("abc"), releaseHash("abd"));
  assert.match(releaseHash("abc"), /^[0-9a-f]{64}$/);
});

test("decide: dev PR 이 통제면을 건드리지 않으면 라벨 없이 통과 (#292)", () => {
  assert.equal(
    decide({
      required: false,
      risky: [],
      hasLabel: false,
      labeledNow: false,
      approvedHash: null,
      currentHash: "x",
    }).pass,
    true,
  );
});

test("isBotActor: [bot] 계정과 Bot 유형은 봇 (#292)", () => {
  assert.equal(isBotActor({ login: "github-actions[bot]", type: "Bot" }), true);
  assert.equal(isBotActor({ login: "dependabot[bot]" }), true);
  assert.equal(isBotActor({ login: "some-app", type: "Bot" }), true);
  assert.equal(isBotActor({ login: "pdw96", type: "User" }), false);
  assert.equal(isBotActor(undefined), false);
  assert.equal(isBotActor(null), false);
});

test("isHumanApprovalEvent: 사람이 human-approved 를 붙인 labeled 이벤트만 (#292)", () => {
  const label = { name: "human-approved" };
  const human = { login: "pdw96", type: "User" };
  assert.equal(
    isHumanApprovalEvent({ action: "labeled", label, sender: human }),
    true,
  );
  assert.equal(
    isHumanApprovalEvent({
      action: "labeled",
      label,
      sender: { login: "github-actions[bot]", type: "Bot" },
    }),
    false,
  );
  assert.equal(
    isHumanApprovalEvent({
      action: "labeled",
      label: { name: "bug" },
      sender: human,
    }),
    false,
  );
  assert.equal(
    isHumanApprovalEvent({ action: "synchronize", label, sender: human }),
    false,
  );
});

test("decide: 봇이 라벨을 붙이면 승인을 기록하지 않고 통과하지 않는다 (#292)", () => {
  const labeledNow = isHumanApprovalEvent({
    action: "labeled",
    label: { name: "human-approved" },
    sender: { login: "github-actions[bot]", type: "Bot" },
  });
  // 봇 라벨 시각이 notBefore 가 되어 그 전 승인 기록은 읽히지 않는다 → approvedHash null.
  const r = decide({
    required: true,
    risky: [],
    hasLabel: true,
    labeledNow,
    approvedHash: null,
    currentHash: releaseHash("a"),
  });
  assert.deepEqual(pick(r), {
    pass: false,
    removeLabel: false,
    recordApproval: false,
  });
});

test("changedFiles·patchHash: dev 기준 통제면 해시는 통제면 밖 변경에 흔들리지 않는다 (#292)", () => {
  const { dir, write, commit, lines } = makeRepo();
  write("CLAUDE.md", editLine(lines("rule"), 30, "approved edit"));
  const approved = commit("control plane edit");
  write("src/lib/session.ts", "session v2\n");
  commit("risky but not control plane");
  assert.deepEqual(changedFiles("main", "HEAD", dir).sort(), [
    "CLAUDE.md",
    "src/lib/session.ts",
  ]);
  const controlHash = (sha) =>
    patchHash(
      "main",
      sha,
      gatedFiles("control", changedFiles("main", sha, dir)),
      dir,
    );
  assert.equal(controlHash("HEAD"), controlHash(approved));
  assert.equal(
    patchHash("main", "HEAD", riskyFiles("main", "HEAD", dir), dir),
    riskyPatchHash("main", "HEAD", dir),
  );
  write("CLAUDE.md", editLine(lines("rule"), 31, "later edit"));
  commit("control plane edited again");
  assert.notEqual(controlHash("HEAD"), controlHash(approved));
});

test("patchHash: git 특수 경로처럼 보이는 파일 이름이 다른 파일의 변경을 숨기지 않는다 (#203)", () => {
  const { dir, git, write, commit } = makeRepo();
  // 이름이 CLAUDE.md 로 끝나 통제면이고, pathspec 으로 읽히면 모든 CLAUDE.md 를 뺀다.
  write(":(exclude,glob)**/CLAUDE.md", "x\n");
  write("CLAUDE.md", "one\n");
  const first = commit("one");
  write("CLAUDE.md", "two\n");
  const second = commit("two");
  const hash = (sha) =>
    patchHash(
      "main",
      sha,
      gatedFiles("control", changedFiles("main", sha, dir)),
      dir,
    );
  assert.equal(git("rev-parse", "HEAD"), second);
  assert.notEqual(hash(first), hash(second));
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

#!/usr/bin/env node
// human-gate: 사람 확인이 필요한 PR 은 사람이 `human-approved` 라벨을 붙여야 통과한다.
// 설계: docs/superpowers/specs/2026-11-17-ai-native-workflow-design.md (6.4),
//       docs/superpowers/specs/2026-12-18-staging-server-design.md (5.2, #292)
// 이 파일의 목록이 위험 경로·통제면의 유일한 기준이다. CLAUDE.md 는 목록을 옮기지 않고 여기를 가리킨다.
//
// PR 의 기준 브랜치에 따라 판정한다(gatePolicy).
// - `main`(출시·급한 수정, release): 바뀐 파일과 상관없이 늘 라벨이 필요하다. 승인은 PR 머리 커밋에 묶인다.
//   승인 뒤 머리 커밋이 바뀌면(`dev` 에 새 머지 등) 승인이 풀린다. 문구에는 위험 경로 목록을 보인다.
// - `dev`(control): 통제면(isControlPlane — .github/·.claude/·CLAUDE(.local).md·AGENTS(.override).md·.mcp.json)을 건드렸을 때만 라벨이 필요하다.
//   세션이 기본 브랜치(dev)의 설정·규칙으로 일하고, dev 의 게이트가 다음 dev PR 을 판정하기 때문이다.
//   그 밖의 위험 경로는 dev 에서는 시험 서버에만 닿으므로 출시 PR 에서 본다.
// - 그 밖(risky): 위험 경로를 건드렸을 때만 라벨이 필요하다(#292 이전과 같다).
//
// 승인은 "라벨이 붙은 순간의 변경"에 묶인다. 라벨이 붙을 때 그 변경의 해시(release 는 머리 커밋,
// 나머지는 판정 대상 파일의 변경 내용)를 github-actions[bot] 코멘트로 남기고, 이후 모든 실행은
// 지금의 해시를 그 기록과 비교한다. 다르면 라벨을 떼고 실패한다. 중간 실행이 취소·생략돼도 결과는 같다.
// 봇(`[bot]` 계정, Bot 유형)이 붙인 라벨은 승인이 아니다. 기록을 남기지 않으므로 통과하지 않는다
// (워크플로가 GITHUB_TOKEN 으로 라벨을 붙여 관문을 넘는 길을 막는다).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LABEL = "human-approved";
const BOT = "github-actions[bot]";
const MARKER = /<!-- human-gate-approval sha256=([0-9a-f]+) -->/;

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

// 출시 PR 의 승인 해시. 머리 커밋에 묶는다.
export const releaseHash = (sha) =>
  createHash("sha256").update(`head:${sha}`).digest("hex");

export function isBotActor(sender) {
  if (!sender) return false;
  return sender.type === "Bot" || (sender.login ?? "").endsWith("[bot]");
}

// 사람이 `human-approved` 를 붙인 labeled 이벤트인가. 봇이 붙인 것은 승인으로 치지 않는다.
export function isHumanApprovalEvent(event) {
  return (
    event?.action === "labeled" &&
    event.label?.name === LABEL &&
    !isBotActor(event.sender)
  );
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

// PR 쪽에서 바뀐 위험 파일.
export function riskyFiles(baseRef, sha, cwd) {
  return changedFiles(baseRef, sha, cwd).filter(isRisky);
}

// PR 쪽에서 files 의 변경 내용 해시. merge-base 기준이라 기준 브랜치 병합으로 들어온 변경은 빠진다.
// 기준 브랜치가 같은 파일의 떨어진 줄을 고쳐도 같게 나오도록 blob 해시(index 줄)와 줄 번호(@@ … @@)를 지운다.
// --text: NUL 바이트가 있어 바이너리로 판정되는 파일도 내용이 해시에 들어가게 한다.
// 문맥 3줄과 @@ 뒤 함수 이름은 남겨, 같은 문장이라도 다른 위치의 변경이면 다르게 나온다.
// (기준 브랜치가 PR 변경 바로 근처를 고치면 승인이 풀린다. 안전한 쪽으로 틀리는 것이다.)
export function patchHash(baseRef, sha, files, cwd) {
  const patch =
    files.length === 0
      ? ""
      : git(
          [
            // 파일 이름을 글자 그대로 읽는다. 없으면 `:(exclude,glob)**/CLAUDE.md` 같은 이름의 파일이
            // 다른 파일의 변경을 해시에서 빼, 승인 뒤의 변경이 같은 내용으로 보인다(#203).
            "--literal-pathspecs",
            "diff",
            "--text",
            "--no-renames",
            mergeBase(baseRef, sha, cwd),
            sha,
            "--",
            ...files,
          ],
          cwd,
        )
          .split("\n")
          .filter((line) => !line.startsWith("index "))
          .map((line) => line.replace(/^@@ [^@]* @@/, "@@ @@"))
          .join("\n");
  return createHash("sha256").update(patch).digest("hex");
}

// PR 쪽 위험 변경 내용의 해시.
export function riskyPatchHash(baseRef, sha, cwd) {
  return patchHash(baseRef, sha, riskyFiles(baseRef, sha, cwd), cwd);
}

export const approvalMarker = (hash) =>
  `<!-- human-gate-approval sha256=${hash} -->`;

// 승인 기록은 github-actions[bot] 이 남긴 코멘트만 믿는다. 사람이나 Claude(사용자 계정)가 쓴 것은 무시한다.
// notBefore(라벨이 마지막으로 붙은 시각)보다 이전 기록은 무시한다. 라벨을 다시 붙였다면 그 뒤의 기록만 유효하다.
export function findApprovalHash(comments, notBefore = null) {
  for (const comment of [...comments].reverse()) {
    if (comment.user?.login !== BOT) continue;
    if (notBefore && (comment.created_at ?? "") < notBefore) continue;
    const match = comment.body?.match(MARKER);
    if (match) return match[1];
  }
  return null;
}

// 이슈 이벤트에서 `human-approved` 가 마지막으로 붙은 시각. 없으면 null.
export function lastLabeledAt(events) {
  const labeled = events.filter(
    (e) => e.event === "labeled" && e.label?.name === LABEL,
  );
  return labeled.at(-1)?.created_at ?? null;
}

// 라벨은 있는데 기록이 없을 때, 동시에 돌고 있는 labeled 실행이 기록을 남길 때까지 잠시 기다리며 다시 읽는다.
export async function waitForApprovalHash(
  fetchComments,
  { tries = 6, delayMs = 10_000, notBefore = null } = {},
) {
  for (let i = 0; i < tries; i++) {
    const hash = findApprovalHash(await fetchComments(), notBefore);
    if (hash !== null || i === tries - 1) return hash;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return null;
}

// required: 이 PR 에 사람 승인이 필요한가(release 는 늘, 그 밖은 판정 대상 파일이 있을 때).
// risky: 문구에 보일 파일 목록(release·risky 는 위험 경로, control 은 통제면).
export function decide({
  required,
  risky,
  hasLabel,
  labeledNow,
  approvedHash,
  currentHash,
}) {
  const result = (pass, message, extra = {}) => ({
    pass,
    removeLabel: false,
    recordApproval: false,
    message,
    ...extra,
  });
  if (!required)
    return result(
      true,
      "사람 승인이 필요한 변경이 없습니다. 라벨 없이 통과합니다.",
    );
  const list =
    risky.length === 0
      ? "- (위험 경로 없음)"
      : risky.map((f) => `- ${f}`).join("\n");
  if (!hasLabel)
    return result(
      false,
      `사람 승인이 필요한 PR 입니다. 사람이 확인한 뒤 \`${LABEL}\` 라벨을 붙이세요.\n\n${list}`,
    );
  if (labeledNow)
    return result(
      true,
      `\`${LABEL}\` 라벨로 지금의 변경을 승인으로 기록했습니다.\n\n${list}`,
      { recordApproval: true },
    );
  if (approvedHash === currentHash)
    return result(true, `\`${LABEL}\` 라벨로 승인된 변경입니다.\n\n${list}`);
  // 기록이 없으면 라벨은 그대로 둔다. 방금 붙은 라벨의 labeled 실행이 아직 기록하지 못했을 수 있다.
  if (approvedHash === null)
    return result(
      false,
      `\`${LABEL}\` 라벨은 있지만 승인 기록이 아직 없습니다. 라벨이 방금 붙었다면 곧 다시 실행됩니다. 봇이 붙인 라벨은 승인이 아닙니다. 계속 실패하면 사람이 라벨을 떼었다가 다시 붙이세요.\n\n${list}`,
    );
  return result(
    false,
    `승인 이후 변경이 바뀌어 승인을 해제했습니다. 다시 확인한 뒤 \`${LABEL}\` 라벨을 붙이세요.\n\n${list}`,
    { removeLabel: true },
  );
}

async function github(method, url, body) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const res = await fetch(
    `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${url}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (method === "DELETE" && res.status === 404) return null;
  if (!res.ok) throw new Error(`${method} ${url}: HTTP ${res.status}`);
  return res.status === 204 ? null : res.json();
}

// 목록 API 를 마지막 페이지까지 읽는다(코멘트가 100개를 넘어도 최신 승인 기록을 찾도록).
async function githubAll(url) {
  const all = [];
  for (let page = 1; ; page++) {
    const items = await github("GET", `${url}?per_page=100&page=${page}`);
    all.push(...items);
    if (items.length < 100) return all;
  }
}

const POLICY_NOTE = {
  release: () =>
    "기준 브랜치 `main`: 출시 PR 은 늘 사람 승인이 필요하고, 승인은 머리 커밋에 묶입니다.",
  control: () =>
    "기준 브랜치 `dev`: 통제면(.github/·.mcp.json, 어느 폴더든 .claude/·CLAUDE.md·CLAUDE.local.md·AGENTS.md·AGENTS.override.md·.gitattributes)을 건드렸을 때만 사람 승인이 필요합니다.",
  risky: (base) =>
    `기준 브랜치 \`${base}\`: 위험 경로를 건드렸을 때만 사람 승인이 필요합니다.`,
};

const APPROVAL_NOTE = {
  release:
    "머리 커밋을 사람 승인으로 기록했습니다. 이후 머리 커밋이 바뀌면 승인이 해제됩니다.",
  control:
    "통제면 변경을 사람 승인으로 기록했습니다. 이후 통제면이 바뀌면 승인이 해제됩니다.",
  risky:
    "위험 경로 변경을 사람 승인으로 기록했습니다. 이후 위험 경로가 바뀌면 승인이 해제됩니다.",
};

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const pr = event.pull_request;
  const n = pr.number;
  const baseRef = baseRefOf(pr.base.ref);
  // 워크플로가 refs/remotes/pr/head 로 PR head 를 가져온다. 이벤트의 head.sha 와 같아야 한다.
  const sha = pr.head.sha;

  // 이벤트 payload 의 라벨은 오래됐을 수 있어 지금 라벨을 API 로 읽는다.
  const labels = await githubAll(`issues/${n}/labels`);
  const hasLabel = labels.some((l) => l.name === LABEL);
  const labeledNow = isHumanApprovalEvent(event);
  // 봇이 방금 붙인 라벨이면 이전 기록도 읽지 않는다(이벤트 목록이 늦어 notBefore 가 옛 시각이어도 통과하지 않게).
  const botLabeledNow =
    event.action === "labeled" &&
    event.label?.name === LABEL &&
    isBotActor(event.sender);
  const policy = gatePolicy(pr.base.ref);
  const changed = changedFiles(baseRef, sha);
  const gated = gatedFiles(policy, changed);
  const required = policy === "release" || gated.length > 0;
  // release: 문구에는 위험 경로 목록, 해시는 머리 커밋. control·risky: 판정 대상 파일의 변경 내용.
  const currentHash =
    policy === "release" ? releaseHash(sha) : patchHash(baseRef, sha, gated);
  const approvedHash =
    required && hasLabel && !labeledNow && !botLabeledNow
      ? await waitForApprovalHash(() => githubAll(`issues/${n}/comments`), {
          notBefore: lastLabeledAt(await githubAll(`issues/${n}/events`)),
        })
      : null;
  const result = decide({
    required,
    risky: gated,
    hasLabel,
    labeledNow,
    approvedHash,
    currentHash,
  });

  const message = `${POLICY_NOTE[policy](pr.base.ref)}\n\n${result.message}`;
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## human-gate\n\n${message}\n`,
    );
  if (result.recordApproval)
    await github("POST", `issues/${n}/comments`, {
      body: `human-gate: \`${sha.slice(0, 7)}\` 시점의 ${APPROVAL_NOTE[policy]}\n\n${approvalMarker(currentHash)}`,
    });
  if (result.removeLabel) await github("DELETE", `issues/${n}/labels/${LABEL}`);
  if (!result.pass) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();

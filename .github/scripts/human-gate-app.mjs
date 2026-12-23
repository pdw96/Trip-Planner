#!/usr/bin/env node
// 버튼 승인과 전용 앱 게이트(#203). 설계: docs/superpowers/specs/2026-12-22-human-gate-approval-design.md
//
// 사람 승인은 Environment `human-approval` 의 승인 버튼으로만 받고, 통과 신호(커밋 상태)는 전용 GitHub 앱의
// 토큰으로만 보낸다. 브랜치 규칙이 그 앱이 보낸 신호만 인정한다. 승인이 필요한 PR 의 기준(위험 경로·통제면)은
// human-gate.mjs 에 있다.
//
// 승인 기록은 GitHub 이 실행마다 남기는 것(actions/runs/{id}/approvals)을 읽는다. 세션·워크플로가 써 넣을 수 없다.
// 승인받은 내용(`main` 은 머리 커밋, `dev` 는 통제면 파일의 앞뒤 내용)이 그대로면 다시 묻지 않는다.
// 모르거나 실패하면 신호를 보내지 않거나 다시 묻는다(막는 쪽으로 틀린다).
//
// 워크플로(.github/workflows/human-gate.yml)가 부른다:
//   judge   판정하고 작업 출력(needed·state·description)을 남긴다
//   report  이 실행에 사용자의 승인 기록이 있는지 확인하고 출력을 남긴다
//   status  STATE·DESCRIPTION 을 PR 머리 커밋의 상태로 보낸다(APP_TOKEN = 앱 토큰)
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  baseRefOf,
  changedFiles,
  gatedFiles,
  gatePolicy,
  isControlPlane,
} from "./human-gate.mjs";

// 승인할 수 있는 사람(저장소 소유자)의 GitHub 번호. infra/github/environments.tf 의 승인자와 같다.
export const APPROVER_ID = 222007398;
export const APPROVAL_ENVIRONMENT = "human-approval";
// 워크플로에서 승인을 기다리는 작업의 이름.
const APPROVE_JOB = "approve";

// 상태 이름은 이 둘뿐이고, 브랜치 이름이 글자까지 같을 때만 쓴다. 상태는 PR 이 아니라 커밋에 붙고 이름의
// 대소문자를 구분하지 않아서, 이름을 이어 붙여 만들면 `MAIN` 행 PR 의 통과가 `main` 출시의 통과로 쓰인다.
const CONTEXTS = new Map([
  ["main", "human-gate/main"],
  ["dev", "human-gate/dev"],
]);

export const statusContext = (base) => CONTEXTS.get(base) ?? null;

// 워크플로의 run-name 과 같다. 지난 실행이 어느 PR·기준 브랜치의 것인지 이것으로 가린다.
export const runTitle = (n, base) => `human-gate #${n} → ${base}`;

// 한 실행의 승인 기록에 사용자가 `human-approval` 을 승인한 것이 있는가.
export function hasUserApproval(approvals) {
  return approvals.some(
    (a) =>
      a.state === "approved" &&
      a.user?.id === APPROVER_ID &&
      a.environments?.some((e) => e.name === APPROVAL_ENVIRONMENT),
  );
}

// 사람의 결정으로 치는 끝맺음. 취소·건너뜀·진행 중은 결정이 아니다.
const DECIDED = ["success", "failure", "timed_out"];

// 같은 PR·기준 브랜치·내용의 지난 실행에서 마지막 결정이 사용자의 승인이었는가.
// 승인 기록에는 시각이 없어 순서는 approve 작업이 끝난 시각으로 정한다. 같으면 거절 쪽을 따른다.
export async function findApproval({
  runs,
  title,
  sameContent,
  jobsOf,
  approvalsOf,
}) {
  let last = null;
  // 한 커밋에 실행이 여러 번 쌓이므로 비교는 커밋마다 한 번만 한다.
  const same = new Map();
  for (const run of runs) {
    if (run.event !== "pull_request_target" || run.display_title !== title)
      continue;
    if (!same.has(run.head_sha))
      same.set(run.head_sha, sameContent(run.head_sha));
    if (!same.get(run.head_sha)) continue;
    for (const job of await jobsOf(run.id)) {
      if (job.name !== APPROVE_JOB || !DECIDED.includes(job.conclusion))
        continue;
      const approved = job.conclusion === "success";
      if (
        last === null ||
        job.completed_at > last.at ||
        (job.completed_at === last.at && !approved)
      )
        last = { at: job.completed_at, approved, runId: run.id };
    }
  }
  if (!last?.approved) return false;
  return hasUserApproval(await approvalsOf(last.runId));
}

// 요약에 보일 파일 이름. PR 이 정하는 글자라 코드로 감싸, 승인 화면에 링크나 굵은 글씨를 꾸며 넣지 못하게 한다.
// 줄바꿈 등 제어 문자와 `##[`(로그에 워크플로 명령을 끼워 넣을 수 있다), 보이지 않는 글자, 백틱은 바꾼다.
const printable = (file) =>
  `\`${file.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}`]/gu, "?").replaceAll("##[", "#?[")}\``;

// policy: human-gate.mjs 의 gatePolicy(여기서는 release·control 만). gated: 사람이 볼 파일.
export function decide({ policy, gated, approved }) {
  const release = policy === "release";
  const list =
    gated.length === 0
      ? "- (위험 경로 없음)"
      : gated.map((f) => `- ${printable(f)}`).join("\n");
  const what = release
    ? "출시 PR 은 늘 사람 승인이 필요합니다. 승인은 이 머리 커밋에만 쓰입니다."
    : "통제면을 건드린 PR 은 사람 승인이 필요합니다. 승인은 지금의 통제면 변경에만 쓰입니다.";
  if (!release && gated.length === 0)
    return {
      needed: false,
      state: "success",
      description: "사람 승인이 필요한 변경이 없습니다",
      message:
        "통제면(.github/·.claude/·CLAUDE.md 등)을 건드리지 않아 사람 승인 없이 통과합니다.",
    };
  if (approved)
    return {
      needed: false,
      state: "success",
      description: "이미 승인한 내용입니다",
      message: `${what}\n\n이 내용은 이미 승인받아 다시 묻지 않습니다.\n\n${list}`,
    };
  return {
    needed: true,
    state: "pending",
    description: "사람 승인을 기다립니다. Details → Review deployments",
    message: `${what}\n\n확인한 뒤 이 화면 위쪽의 **Review deployments** → \`${APPROVAL_ENVIRONMENT}\` → **Approve and deploy** 를 누르세요.\n\n${list}`,
  };
}

const git = (args, cwd) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

// 객체만 가져온다. 작업 폴더의 파일은 바뀌지 않는다(PR 의 코드를 실행하지 않는다).
const fetchObjects = (repoUrl, ref, cwd) =>
  git(["fetch", "--no-tags", "--no-write-fetch-head", repoUrl, ref], cwd);

// PR 쪽에서 바뀐 통제면 파일의 앞뒤 내용(파일마다 모드·blob 번호·이름). 승인은 이것에 묶인다.
// 변경한 줄이 아니라 내용 전체를 비교한다: 줄만 비교하면 같은 변경을 다른 자리로 옮겨도 같게 보인다.
// 기준 브랜치가 고친 같은 파일을 합치면 다시 묻는다(안전한 쪽으로 틀린다).
// 파일 이름을 git 에 넘기지 않고 전체 목록에서 고른다. latin1: 어떤 바이트든 서로 다르게 읽는다.
function controlContent(baseRef, sha, cwd) {
  const raw = execFileSync(
    "git",
    [
      "diff",
      "--raw",
      "-z",
      "--no-abbrev",
      "--no-renames",
      `${baseRef}...${sha}`,
    ],
    { cwd, encoding: "latin1", maxBuffer: 64 << 20, stdio: "pipe" },
  );
  // `:모드 모드 blob blob 상태`, 이름, …
  const parts = raw.split("\0");
  const entries = [];
  for (let i = 0; i + 1 < parts.length; i += 2)
    if (isControlPlane(parts[i + 1])) entries.push(parts[i], parts[i + 1]);
  return entries.join("\0");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TRIES = 3;

// 이 이벤트가 지금도 PR 의 머리 커밋·기준 브랜치인가. 방금 올린 커밋이 API 에 늦게 보일 수 있어 잠시 다시 읽는다.
async function isCurrent({ pr, api, delayMs }) {
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await sleep(delayMs);
    const now = await api(`pulls/${pr.number}`);
    if (now.head.sha === pr.head.sha && now.base.ref === pr.base.ref)
      return true;
  }
  return false;
}

// 이 PR 일 수 있는 지난 실행. 좁혀서 5쪽(500개)까지만 본다. 못 찾으면 다시 묻는다.
async function pastRuns({ pr, policy, api }) {
  const query = new URLSearchParams({
    event: "pull_request_target",
    per_page: "100",
    ...(policy === "release"
      ? { head_sha: pr.head.sha }
      : { branch: pr.head.ref }),
  });
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const { workflow_runs: runs } = await api(
      `actions/workflows/human-gate.yml/runs?${query}&page=${page}`,
    );
    all.push(...runs);
    if (runs.length < 100) break;
  }
  return all;
}

const NO_STATUS = { needed: "false" };

// PR 을 판정한다. outputs 에 state 가 없으면 상태를 남기지 않는다.
export async function runJudge({ event, api, repoUrl, cwd, delayMs = 5_000 }) {
  const pr = event.pull_request;
  const base = pr.base.ref;
  const sha = pr.head.sha;
  if (statusContext(base) === null)
    return {
      outputs: NO_STATUS,
      message: "기준 브랜치가 `main`·`dev` 가 아니라 판정하지 않습니다.",
    };
  const stale = {
    outputs: NO_STATUS,
    message:
      "PR 에 더 새 커밋이 있거나 기준 브랜치가 바뀌었습니다. 이 실행은 그만두고 새 실행이 판정합니다.",
  };
  if (!(await isCurrent({ pr, api, delayMs }))) return stale;
  const headRef = "refs/remotes/pr/head";
  fetchObjects(repoUrl, `+refs/pull/${pr.number}/head:${headRef}`, cwd);
  if (git(["rev-parse", headRef], cwd) !== sha) return stale;

  const policy = gatePolicy(base);
  const baseRef = baseRefOf(base);
  const gated = gatedFiles(policy, changedFiles(baseRef, sha, cwd));
  let approved = false;
  if (policy === "release" || gated.length > 0) {
    const current =
      policy === "control" ? controlContent(baseRef, sha, cwd) : null;
    const sameContent = (old) => {
      if (old === sha) return true;
      // main 의 승인은 머리 커밋에만 쓴다.
      if (policy !== "control" || !/^[0-9a-f]{40}$/.test(old)) return false;
      try {
        fetchObjects(repoUrl, old, cwd);
        return controlContent(baseRef, old, cwd) === current;
      } catch {
        // 강제 push 로 사라진 커밋 등. 비교할 수 없으면 다시 묻는다.
        return false;
      }
    };
    approved = await findApproval({
      runs: await pastRuns({ pr, policy, api }),
      title: runTitle(pr.number, base),
      sameContent,
      // filter=all: 다시 돌린 실행의 앞 시도까지.
      jobsOf: async (id) =>
        (await api(`actions/runs/${id}/jobs?filter=all&per_page=100`)).jobs,
      approvalsOf: (id) => api(`actions/runs/${id}/approvals`),
    });
  }
  const { needed, state, description, message } = decide({
    policy,
    gated,
    approved,
  });
  return { outputs: { needed: String(needed), state, description }, message };
}

// approve 작업이 끝난 뒤. 작업이 성공했다는 것만 믿지 않는다: Environment 가 승인자 없이 만들어지면 저절로 성공한다.
export async function runReport({ api, runId, delayMs = 5_000 }) {
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await sleep(delayMs);
    if (hasUserApproval(await api(`actions/runs/${runId}/approvals`)))
      return {
        outputs: { state: "success", description: "사람이 승인했습니다" },
        message: "사람의 승인을 확인했습니다.",
      };
  }
  throw new Error(
    `이 실행에 사용자의 ${APPROVAL_ENVIRONMENT} 승인 기록이 없습니다. Environment 의 승인자를 확인하세요.`,
  );
}

export async function sendStatus({ event, state, description, runUrl, post }) {
  const { base, head } = event.pull_request;
  const context = statusContext(base.ref);
  if (context === null) throw new Error("main·dev 행 PR 이 아닙니다.");
  if (!["success", "pending"].includes(state))
    throw new Error("보낼 수 없는 상태입니다.");
  await post(`statuses/${head.sha}`, {
    state,
    context,
    description,
    target_url: runUrl,
  });
}

// GITHUB_OUTPUT 의 `이름=값` 줄. 값에 줄바꿈이 있으면 다른 출력을 끼워 넣을 수 있어 던진다.
export function formatOutputs(outputs) {
  return Object.entries(outputs)
    .map(([name, value]) => {
      if (/[\r\n]/.test(value)) throw new Error(`${name}: 줄바꿈이 있습니다.`);
      return `${name}=${value}\n`;
    })
    .join("");
}

async function github(token, method, url, body) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY } = process.env;
  const res = await fetch(
    `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${url}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (!res.ok) throw new Error(`${method} ${url}: HTTP ${res.status}`);
  return res.json();
}

async function main(command) {
  const { env } = process;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  const repoUrl = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}`;
  if (command === "status")
    return sendStatus({
      event,
      state: env.STATE,
      description: env.DESCRIPTION,
      runUrl: `${repoUrl}/actions/runs/${env.GITHUB_RUN_ID}`,
      post: (url, body) => github(env.APP_TOKEN, "POST", url, body),
    });
  const api = (url) => github(env.GITHUB_TOKEN, "GET", url);
  let result;
  if (command === "judge")
    result = await runJudge({ event, api, repoUrl, cwd: process.cwd() });
  else if (command === "report")
    result = await runReport({ api, runId: env.GITHUB_RUN_ID });
  else throw new Error("쓰는 법: human-gate-app.mjs judge|report|status");
  console.log(result.message);
  appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    `## human-gate\n\n${result.message}\n`,
  );
  appendFileSync(env.GITHUB_OUTPUT, formatOutputs(result.outputs));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv[2]);

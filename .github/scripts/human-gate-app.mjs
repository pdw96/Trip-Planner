#!/usr/bin/env node
// 버튼 승인과 전용 앱 게이트(#203). 설계: docs/superpowers/specs/2026-12-22-human-gate-approval-design.md
//
// 사람 승인은 Environment `human-approval` 의 승인 버튼으로만 받고, 통과 신호(커밋 상태)는 전용 GitHub 앱의
// 토큰으로만 보낸다. 브랜치 규칙이 그 앱이 보낸 신호만 인정한다. 승인이 필요한 PR 의 기준(위험 경로·통제면)은
// human-gate.mjs 에 있다.
//
// 승인 기록은 GitHub 이 실행마다 남기는 것(actions/runs/{id}/approvals)을 읽는다. 세션·워크플로가 써 넣을 수 없다.
// 승인받은 내용(`main` 은 머리 커밋, `dev` 는 통제면의 변경 내용)이 그대로면 다시 묻지 않는다.
// 모르거나 실패하면 신호를 보내지 않거나 다시 묻는다(막는 쪽으로 틀린다).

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
  for (const run of runs) {
    if (run.event !== "pull_request_target" || run.display_title !== title)
      continue;
    if (!sameContent(run.head_sha)) continue;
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
  return (
    last !== null &&
    last.approved &&
    hasUserApproval(await approvalsOf(last.runId))
  );
}

// 파일 이름의 제어 문자를 지운다. 이름에 줄바꿈이 있으면 로그에 워크플로 명령(`::…`)을 끼워 넣을 수 있다.
const printable = (file) => file.replace(/\p{Cc}/gu, "?");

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

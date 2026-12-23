// 버튼 승인과 전용 앱 게이트(human-gate-app.mjs, #203)의 시험.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APPROVAL_ENVIRONMENT,
  APPROVER_ID,
  decide,
  findApproval,
  hasUserApproval,
  runTitle,
  statusContext,
} from "./human-gate-app.mjs";

const approval = (over = {}) => ({
  state: "approved",
  comment: "",
  environments: [{ id: 1, name: APPROVAL_ENVIRONMENT }],
  user: { id: APPROVER_ID, login: "owner" },
  ...over,
});

// 지난 실행들을 흉내 낸다. 하나는 { id, sha, title, event, jobs: [[conclusion, completed_at]…], approvals }.
function history(...entries) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const read = [];
  return {
    read,
    runs: entries.map((e) => ({
      id: e.id,
      head_sha: e.sha ?? "same",
      display_title: e.title ?? "human-gate #12 → dev",
      event: e.event ?? "pull_request_target",
    })),
    title: "human-gate #12 → dev",
    sameContent: (sha) => sha === "same",
    jobsOf: async (id) => {
      read.push(id);
      return [
        { name: "judge", conclusion: "success", completed_at: "2026-12-31" },
        ...byId.get(id).jobs.map(([conclusion, completed_at]) => ({
          name: "approve",
          conclusion,
          completed_at,
        })),
      ];
    },
    approvalsOf: async (id) => byId.get(id).approvals ?? [approval()],
  };
}

test("statusContext: 정확히 main·dev 일 때만 이름이 있다", () => {
  assert.equal(statusContext("main"), "human-gate/main");
  assert.equal(statusContext("dev"), "human-gate/dev");
  // 상태 이름은 대소문자를 구분하지 않는다. MAIN 행 PR 의 통과가 main 출시에 쓰이면 안 된다.
  for (const base of [
    "MAIN",
    "Main",
    "Dev",
    "main ",
    "feature",
    "",
    "constructor",
    undefined,
  ])
    assert.equal(statusContext(base), null, String(base));
});

test("runTitle: PR 번호와 기준 브랜치만 담는다", () => {
  assert.equal(runTitle(12, "dev"), "human-gate #12 → dev");
});

test("hasUserApproval: 사용자가 human-approval 을 승인한 기록만 인정한다", () => {
  assert.equal(hasUserApproval([approval()]), true);
  assert.equal(
    hasUserApproval([approval({ state: "rejected" }), approval()]),
    true,
  );
  for (const [why, over] of [
    ["다른 사람", { user: { id: 1, login: "owner" } }],
    ["사람 없음", { user: null }],
    ["거절", { state: "rejected" }],
    ["대기", { state: "pending" }],
    [
      "다른 Environment",
      { environments: [{ name: "terraform-staging-apply" }] },
    ],
    ["Environment 없음", { environments: [] }],
  ])
    assert.equal(hasUserApproval([approval(over)]), false, why);
  assert.equal(hasUserApproval([]), false);
});

test("findApproval: 같은 내용의 승인이 있으면 참", async () => {
  assert.equal(
    await findApproval(history({ id: 1, jobs: [["success", "2026-12-23"]] })),
    true,
  );
  assert.equal(await findApproval(history()), false);
});

test("findApproval: 다른 PR·기준 브랜치·이벤트·내용의 실행은 읽지 않는다", async () => {
  const jobs = [["success", "2026-12-23"]];
  const h = history(
    { id: 1, jobs, title: "human-gate #13 → dev" },
    { id: 2, jobs, title: "human-gate #12 → main" },
    { id: 3, jobs, title: "human-gate #12 → Dev" },
    { id: 4, jobs, event: "pull_request" },
    { id: 5, jobs, sha: "other" },
  );
  assert.equal(await findApproval(h), false);
  assert.deepEqual(h.read, []);
});

test("findApproval: 가장 늦게 끝난 결정을 따른다", async () => {
  const cases = [
    ["승인 뒤 거절", [["success", "2026-12-23T01"]], "failure", false],
    ["거절 뒤 승인", [["failure", "2026-12-23T01"]], "success", true],
  ];
  for (const [why, first, second, expected] of cases) {
    const last = [second, "2026-12-23T02"];
    // 다른 실행이어도, 같은 실행의 재시도여도 같다. 목록 순서에 기대지 않는다.
    for (const entries of [
      [
        { id: 1, jobs: first },
        { id: 2, jobs: [last] },
      ],
      [
        { id: 2, jobs: [last] },
        { id: 1, jobs: first },
      ],
      [{ id: 1, jobs: [...first, last] }],
      [{ id: 1, jobs: [last, ...first] }],
    ])
      assert.equal(await findApproval(history(...entries)), expected, why);
  }
});

test("findApproval: 취소·건너뜀·진행 중은 결정으로 치지 않는다", async () => {
  for (const conclusion of ["cancelled", "skipped", null])
    assert.equal(
      await findApproval(
        history(
          { id: 1, jobs: [["success", "2026-12-23T01"]] },
          { id: 2, jobs: [[conclusion, "2026-12-23T02"]] },
        ),
      ),
      true,
      String(conclusion),
    );
});

test("findApproval: 끝난 시각이 같으면 거절 쪽", async () => {
  const at = "2026-12-23T01";
  for (const pair of [
    ["success", "failure"],
    ["failure", "success"],
  ])
    assert.equal(
      await findApproval(history({ id: 1, jobs: pair.map((c) => [c, at]) })),
      false,
    );
});

test("findApproval: 작업이 성공했어도 사용자의 승인 기록이 없으면 거짓", async () => {
  // Environment 가 승인자 없이 만들어지면 approve 가 저절로 성공한다.
  assert.equal(
    await findApproval(
      history({ id: 1, jobs: [["success", "2026-12-23"]], approvals: [] }),
    ),
    false,
  );
});

test("decide: 필요 없음·필요함·이미 승인", () => {
  const pick = ({ needed, state }) => ({ needed, state });
  const none = { needed: false, state: "success" };
  const ask = { needed: true, state: "pending" };
  assert.deepEqual(
    pick(decide({ policy: "control", gated: [], approved: false })),
    none,
  );
  assert.deepEqual(
    pick(decide({ policy: "control", gated: ["CLAUDE.md"], approved: false })),
    ask,
  );
  // 출시는 위험 경로가 없어도 늘 묻는다.
  assert.deepEqual(
    pick(decide({ policy: "release", gated: [], approved: false })),
    ask,
  );
  for (const policy of ["release", "control"])
    assert.deepEqual(
      pick(decide({ policy, gated: ["CLAUDE.md"], approved: true })),
      none,
    );
});

test("decide: 설명은 GitHub 한도 안이고 문구에 파일 목록이 있다", () => {
  for (const policy of ["release", "control"])
    for (const approved of [true, false])
      for (const gated of [[], ["CLAUDE.md"]]) {
        const { description, message } = decide({ policy, gated, approved });
        assert.ok(description.length > 0 && description.length <= 140);
        for (const file of gated) assert.match(message, /- CLAUDE\.md/, file);
      }
});

// 버튼 승인과 전용 앱 게이트(human-gate-app.mjs, #203)의 시험.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  APPROVAL_ENVIRONMENT,
  APPROVER_ID,
  decide,
  findApproval,
  formatOutputs,
  hasUserApproval,
  runJudge,
  runReport,
  runTitle,
  sendStatus,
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
        for (const file of gated) assert.match(message, /- `CLAUDE\.md`/, file);
      }
});

// GitHub 쪽 저장소(remote)와, 워크플로처럼 기본 브랜치만 체크아웃한 복제본(cwd).
// PR #12 의 머리는 refs/pull/12/head 로만 보인다. commitPr 이 커밋을 올리고 그 번호를 돌려준다.
function makePr({ base = "dev" } = {}) {
  const remote = mkdtempSync(path.join(tmpdir(), "human-gate-remote-"));
  const cwd = mkdtempSync(path.join(tmpdir(), "human-gate-cwd-"));
  const git = (...args) =>
    execFileSync("git", args, { cwd: remote, encoding: "utf8" }).trim();
  const commit = (files) => {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(remote, file)), { recursive: true });
      writeFileSync(path.join(remote, file), content);
    }
    git("--literal-pathspecs", "add", "-A");
    git("commit", "-q", "-m", "c");
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  // GitHub 처럼 커밋 번호로 가져올 수 있게 한다.
  git("config", "uploadpack.allowAnySHA1InWant", "true");
  commit({ "CLAUDE.md": "rule\n", "README.md": "readme\n" });
  git("branch", "dev");
  execFileSync("git", ["clone", "-q", "-b", "dev", remote, cwd]);
  git("checkout", "-q", "--detach");
  return {
    remote,
    cwd,
    git,
    // dev 를 앞으로 옮긴다. 복제본에도 받아 둔다.
    commitDev(files) {
      git("update-ref", "refs/heads/dev", commit(files));
      execFileSync("git", ["fetch", "-q", "origin"], { cwd });
    },
    commitPr(files) {
      const sha = commit(files);
      git("update-ref", "refs/pull/12/head", sha);
      return sha;
    },
    event: (sha) => ({
      action: "synchronize",
      pull_request: {
        number: 12,
        base: { ref: base },
        head: { sha, ref: "claude/work" },
      },
    }),
  };
}

// 읽기 API 흉내. runs: { id: { sha, jobs, approvals } }. 부른 주소를 calls 에 남긴다.
function makeApi(sha, { base = "dev", runs = {}, pulls } = {}) {
  const calls = [];
  const api = async (url) => {
    calls.push(url);
    if (url === "pulls/12")
      return pulls ?? { head: { sha }, base: { ref: base } };
    if (url.startsWith("actions/workflows/human-gate.yml/runs?"))
      return {
        workflow_runs: Object.entries(runs).map(([id, r]) => ({
          id: Number(id),
          head_sha: r.sha,
          display_title: `human-gate #12 → ${base}`,
          event: "pull_request_target",
        })),
      };
    const [, id, kind] = url.match(/^actions\/runs\/(\d+)\/(\w+)/);
    if (kind === "approvals") return runs[id].approvals ?? [approval()];
    return {
      jobs: [
        {
          name: "approve",
          conclusion: runs[id].conclusion ?? "success",
          completed_at: "2026-12-23T00:00:00Z",
        },
      ],
    };
  };
  return { api, calls };
}

const judge = (pr, event, api) =>
  runJudge({ event, api, repoUrl: pr.remote, cwd: pr.cwd, delayMs: 0 });

test("runJudge: main·dev 가 아닌 기준 브랜치에는 상태를 남기지 않는다", async () => {
  for (const base of ["MAIN", "Dev", "feature"]) {
    const pr = makePr({ base });
    const sha = pr.commitPr({ "CLAUDE.md": "changed\n" });
    const { api, calls } = makeApi(sha, { base });
    const { outputs } = await judge(pr, pr.event(sha), api);
    assert.deepEqual(outputs, { needed: "false" }, base);
    assert.deepEqual(calls, []);
  }
});

test("runJudge: 머리 커밋이나 기준 브랜치가 바뀐 옛 이벤트는 그만둔다", async () => {
  const pr = makePr();
  const old = pr.commitPr({ "CLAUDE.md": "one\n" });
  const now = pr.commitPr({ "CLAUDE.md": "two\n" });
  for (const pulls of [
    { head: { sha: now }, base: { ref: "dev" } },
    { head: { sha: old }, base: { ref: "main" } },
  ]) {
    const { api } = makeApi(old, { pulls });
    const { outputs } = await judge(pr, pr.event(old), api);
    assert.deepEqual(outputs, { needed: "false" });
  }
  // API 가 옛 값을 돌려줘도 가져온 PR 머리가 다르면 그만둔다.
  const { api } = makeApi(old);
  assert.deepEqual((await judge(pr, pr.event(old), api)).outputs, {
    needed: "false",
  });
});

test("runJudge: PR 정보가 늦게 바뀌면 다시 읽어 판정한다", async () => {
  const pr = makePr();
  const old = pr.commitPr({ "README.md": "one\n" });
  const sha = pr.commitPr({ "README.md": "two\n" });
  const { api } = makeApi(sha);
  let reads = 0;
  const { outputs } = await judge(pr, pr.event(sha), (url) =>
    url === "pulls/12" && reads++ === 0
      ? { head: { sha: old }, base: { ref: "dev" } }
      : api(url),
  );
  assert.equal(outputs.state, "success");
});

test("runJudge: dev 행 PR 이 통제면을 건드리지 않으면 지난 실행도 보지 않고 통과", async () => {
  const pr = makePr();
  const sha = pr.commitPr({ "src/lib/auth.ts": "x\n" });
  const { api, calls } = makeApi(sha);
  const { outputs } = await judge(pr, pr.event(sha), api);
  assert.equal(outputs.state, "success");
  assert.equal(outputs.needed, "false");
  assert.deepEqual(calls, ["pulls/12"]);
});

test("runJudge: dev 는 통제면이 그대로면 다시 묻지 않고, 바뀌면 묻는다", async () => {
  const pr = makePr();
  const approved = pr.commitPr({ "CLAUDE.md": "one\n" });
  const runs = { 7: { sha: approved } };
  const first = makeApi(approved);
  const asked = await judge(pr, pr.event(approved), first.api);
  assert.equal(asked.outputs.state, "pending");
  assert.equal(asked.outputs.needed, "true");
  assert.match(asked.message, /- `CLAUDE\.md`/);
  // 브랜치 이름으로 좁혀 찾는다.
  assert.ok(first.calls.some((url) => url.includes("branch=claude%2Fwork")));

  const safe = pr.commitPr({ "README.md": "safe\n" });
  const passed = await judge(pr, pr.event(safe), makeApi(safe, { runs }).api);
  assert.equal(passed.outputs.state, "success");
  assert.equal(passed.outputs.needed, "false");

  const again = pr.commitPr({ "CLAUDE.md": "two\n" });
  const { outputs } = await judge(
    pr,
    pr.event(again),
    makeApi(again, { runs }).api,
  );
  assert.equal(outputs.state, "pending");
});

test("runJudge: main 은 같은 머리 커밋의 승인만 인정한다", async () => {
  const pr = makePr({ base: "main" });
  const approved = pr.commitPr({ "README.md": "one\n" });
  const runs = { 7: { sha: approved } };
  const same = makeApi(approved, { base: "main", runs });
  assert.equal(
    (await judge(pr, pr.event(approved), same.api)).outputs.state,
    "success",
  );
  assert.ok(same.calls.some((url) => url.includes(`head_sha=${approved}`)));
  // 바뀐 파일이 위험 경로가 아니어도 새 커밋이면 묻는다.
  const next = pr.commitPr({ "README.md": "two\n" });
  const { outputs } = await judge(
    pr,
    pr.event(next),
    makeApi(next, { base: "main", runs }).api,
  );
  assert.equal(outputs.state, "pending");
  assert.equal(outputs.needed, "true");
});

test("runJudge: 옛 커밋을 가져올 수 없으면 오류 없이 다시 묻는다", async () => {
  const pr = makePr();
  const sha = pr.commitPr({ "CLAUDE.md": "one\n" });
  for (const gone of ["1".repeat(40), "--upload-pack=x", ""]) {
    const { api } = makeApi(sha, { runs: { 7: { sha: gone } } });
    const { outputs } = await judge(pr, pr.event(sha), api);
    assert.equal(outputs.state, "pending", gone);
  }
});

test("runJudge: 파일 이름의 줄바꿈은 출력과 문구에 새지 않는다", async () => {
  const pr = makePr();
  const sha = pr.commitPr({ ".claude/a\n::error::x\nstate=success": "x\n" });
  const { outputs, message } = await judge(pr, pr.event(sha), makeApi(sha).api);
  assert.equal(outputs.state, "pending");
  assert.doesNotMatch(message, /^::/m);
  assert.doesNotMatch(formatOutputs(outputs), /success/);
});

// 작업 둘에 같은 단계가 되풀이되는 워크플로. dropAt 번째 작업에서 persist-credentials 를 뺀다.
const workflow = (dropAt) =>
  `jobs:\n${[0, 1]
    .map((i) =>
      [
        `  j${i}:`,
        "    steps:",
        "      - uses: checkout",
        "        with:",
        "          fetch-depth: 0",
        ...(i === dropAt ? [] : ["          persist-credentials: false"]),
        "      - uses: setup-node",
        "        with:",
        "          node-version: 26",
      ].join("\n"),
    )
    .join("\n")}\n`;

test("runJudge: 승인 뒤 통제면의 내용이 조금이라도 다르면 다시 묻는다", async () => {
  const cases = [
    [
      "같은 변경을 다른 자리로",
      { ".github/workflows/w.yml": workflow(0) },
      { ".github/workflows/w.yml": workflow(1) },
    ],
    [
      "UTF-8 이 아닌 바이트",
      { ".github/x": Buffer.from([0xff]) },
      { ".github/x": Buffer.from([0xfe]) },
    ],
    [
      "git 특수 경로 이름",
      { ":(exclude,glob)**/CLAUDE.md": "x\n", "CLAUDE.md": "one\n" },
      { "CLAUDE.md": "two\n" },
    ],
  ];
  for (const [why, before, after] of cases) {
    const pr = makePr();
    pr.commitDev({ ".github/workflows/w.yml": workflow() });
    const approved = pr.commitPr(before);
    const runs = { 7: { sha: approved } };
    const same = pr.commitPr({ "README.md": "safe\n" });
    assert.equal(
      (await judge(pr, pr.event(same), makeApi(same, { runs }).api)).outputs
        .state,
      "success",
      why,
    );
    const next = pr.commitPr(after);
    assert.equal(
      (await judge(pr, pr.event(next), makeApi(next, { runs }).api)).outputs
        .state,
      "pending",
      why,
    );
  }
});

test("runJudge: dev 의 다른 통제면 변경을 합쳐도 다시 묻지 않는다", async () => {
  const pr = makePr();
  const approved = pr.commitPr({ "CLAUDE.md": "one\n" });
  const work = pr.git("rev-parse", "HEAD");
  pr.git("checkout", "-q", "dev");
  pr.git("checkout", "-q", "--detach");
  pr.commitDev({ ".github/other.yml": "x\n" });
  pr.git("checkout", "-q", work);
  pr.git("merge", "-q", "-m", "m", "dev");
  const sha = pr.commitPr({ "README.md": "safe\n" });
  const { outputs } = await judge(
    pr,
    pr.event(sha),
    makeApi(sha, { runs: { 7: { sha: approved } } }).api,
  );
  assert.equal(outputs.state, "success");
});

test("runJudge: 기준 브랜치와 같은 이름의 태그가 변경을 숨기지 못한다", async () => {
  const pr = makePr();
  const sha = pr.commitPr({ "CLAUDE.md": "evil\n" });
  // checkout 은 fetch-depth: 0 이면 태그도 모두 받는다.
  pr.git("tag", "origin/dev", sha);
  execFileSync("git", ["fetch", "-q", "--tags", "origin"], { cwd: pr.cwd });
  const { outputs } = await judge(pr, pr.event(sha), makeApi(sha).api);
  assert.equal(outputs.state, "pending");
});

test("runJudge: 이미 받은 커밋은 다시 가져오지 않는다", async () => {
  const pr = makePr();
  const approved = pr.commitPr({ "CLAUDE.md": "one\n" });
  const sha = pr.commitPr({ "README.md": "safe\n" });
  // 커밋 번호로 가져오는 것을 막는다. PR 머리를 받을 때 그 앞 커밋도 함께 온다.
  pr.git("config", "uploadpack.allowAnySHA1InWant", "false");
  const { outputs } = await judge(
    pr,
    pr.event(sha),
    makeApi(sha, { runs: { 7: { sha: approved } } }).api,
  );
  assert.equal(outputs.state, "success");
});

test("runJudge: 강제 push 로 머리에서 떨어진 커밋은 가져와 비교한다", async () => {
  const pr = makePr();
  const approved = pr.commitPr({ "CLAUDE.md": "one\n" });
  pr.git("reset", "-q", "--hard", "HEAD~1");
  const sha = pr.commitPr({ "CLAUDE.md": "one\n", "README.md": "safe\n" });
  const { outputs } = await judge(
    pr,
    pr.event(sha),
    makeApi(sha, { runs: { 7: { sha: approved } } }).api,
  );
  assert.equal(outputs.state, "success");
});

test("findApproval: 같은 커밋의 내용은 한 번만 비교한다", async () => {
  const jobs = [["cancelled", "2026-12-23"]];
  const h = history(...Array.from({ length: 50 }, (_, id) => ({ id, jobs })));
  let compared = 0;
  h.sameContent = () => {
    compared++;
    return true;
  };
  assert.equal(await findApproval(h), false);
  assert.equal(compared, 1);
});

test("decide: 파일 이름은 코드로 보이고 마크다운으로 읽히지 않는다", () => {
  const { message } = decide({
    policy: "control",
    gated: [".github/`**확인 끝** [승인](x)`\u202e\u200b", ".github/##[x]"],
    approved: false,
  });
  // `##[…]` 는 줄 가운데에 있어도 러너가 명령으로 읽는다.
  assert.ok(
    message.endsWith(
      "\n- `.github/?**확인 끝** [승인](x)???`\n- `.github/#?[x]`",
    ),
    message,
  );
});

test("formatOutputs: 한 줄에 하나, 값에 줄바꿈이 있으면 던진다", () => {
  assert.equal(formatOutputs({ a: "1", b: "x y" }), "a=1\nb=x y\n");
  for (const value of ["1\nneeded=false", "1\r2"])
    assert.throws(() => formatOutputs({ a: value }));
});

test("runReport: 이 실행에 사용자의 승인 기록이 있을 때만 통과", async () => {
  const report = (approvals) =>
    runReport({
      api: async (url) => {
        assert.equal(url, "actions/runs/99/approvals");
        return approvals;
      },
      runId: "99",
      delayMs: 0,
    });
  assert.equal((await report([approval()])).outputs.state, "success");
  await assert.rejects(report([]), /승인 기록/);
  await assert.rejects(report([approval({ user: { id: 1 } })]), /승인 기록/);
});

test("sendStatus: 이벤트의 머리 커밋에 정해진 이름으로 보낸다", async () => {
  const sent = [];
  const event = {
    pull_request: { base: { ref: "main" }, head: { sha: "a".repeat(40) } },
  };
  const args = {
    event,
    state: "pending",
    description: "기다림",
    runUrl: "https://example.com/run",
    post: async (...a) => sent.push(a),
  };
  await sendStatus(args);
  assert.deepEqual(sent, [
    [
      `statuses/${"a".repeat(40)}`,
      {
        state: "pending",
        context: "human-gate/main",
        description: "기다림",
        target_url: "https://example.com/run",
      },
    ],
  ]);
  event.pull_request.base.ref = "MAIN";
  await assert.rejects(sendStatus(args));
  event.pull_request.base.ref = "main";
  await assert.rejects(sendStatus({ ...args, state: "" }));
  assert.equal(sent.length, 1);
});

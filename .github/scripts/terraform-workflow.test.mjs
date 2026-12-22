// 워크플로(.github/workflows/terraform.yml)의 약속과 실행 스크립트(terraform-run.sh)를 본다(#300).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const REPO = new URL("../../", import.meta.url).pathname;
const RUN = ".github/scripts/terraform-run.sh";
const read = (path) => readFileSync(join(REPO, path), "utf8");
const code = read(".github/workflows/terraform.yml")
  .split("\n")
  .filter((line) => !/^\s*#/.test(line))
  .join("\n");

// 작업 하나의 글자(들여쓰기 2칸 이름부터 다음 이름 앞까지).
function job(name) {
  const [, rest] = code.split(`\n  ${name}:\n`);
  assert.ok(rest, `${name} 작업이 없다`);
  return rest.split(/\n {2}\w+:\n/)[0];
}

test("PR 로 시작하지 않고, 산출물·npm 을 쓰지 않는다", () => {
  assert.doesNotMatch(code, /pull_request|upload-artifact|\bnpm\b|\bnpx\b/);
  assert.match(code, /branches: \[main, dev\]/);
});

test("외부 액션은 모두 커밋 SHA 로 고정한다", () => {
  const uses = [...code.matchAll(/uses: (\S+)(.*)/g)];
  assert.ok(uses.length >= 8);
  for (const [line, action] of uses)
    assert.match(line, /uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d/, action);
});

test("체크아웃은 자격을 남기지 않는다", () => {
  assert.equal(
    code.split("actions/checkout@").length,
    code.split("persist-credentials: false").length,
  );
});

test("권한은 읽기뿐이고 id-token 은 plan·apply 에만 있다", () => {
  assert.match(code, /\npermissions:\n {2}contents: read\n\n/);
  assert.doesNotMatch(code, /write-all|contents: write/);
  assert.doesNotMatch(job("prepare"), /id-token|environment:|secrets\./);
  for (const name of ["plan", "apply"])
    assert.match(
      job(name),
      /\n {4}permissions:\n {6}contents: read\n {6}id-token: write\n {4}\w/,
    );
  assert.equal(code.split(": write").length, 3);
});

test("스위치와 승인을 지난다", () => {
  assert.match(job("prepare"), /if: vars\.TERRAFORM_ACTIONS == 'on'/);
  assert.match(job("plan"), /needs: prepare\n/);
  assert.match(job("plan"), /if: needs\.prepare\.outputs\.needed == 'true'/);
  assert.match(
    job("plan"),
    /environment: terraform-\$\{\{ needs\.prepare\.outputs\.root \}\}-plan\n/,
  );
  assert.match(job("apply"), /needs: \[prepare, plan\]\n/);
  assert.match(job("apply"), /if: needs\.plan\.outputs\.status == 'apply'/);
  assert.match(
    job("apply"),
    /environment: terraform-\$\{\{ needs\.prepare\.outputs\.root \}\}-apply\n/,
  );
  // always()·failure() 가 있으면 앞 작업이 막혀도 돈다.
  assert.doesNotMatch(code, /always\(\)|failure\(\)|cancelled\(\)|continue-on/);
});

test("열쇠를 받기 전에 최신인지와 코드 검사를 지난다", () => {
  for (const name of ["plan", "apply"]) {
    const text = job(name);
    const order = [
      "terraform-run.sh fresh",
      "terraform-code.mjs",
      "google-github-actions/auth@",
      "terraform-run.sh init",
      `terraform-run.sh ${name}`,
    ].map((step) => text.indexOf(step));
    assert.ok(!order.includes(-1), `${name}: ${order}`);
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
  }
});

test("run 줄에 Actions 식을 바로 끼우지 않는다", () => {
  for (const [line] of code.matchAll(/^\s*(- )?run:.*$/gm))
    assert.doesNotMatch(line, /\$\{\{/);
  assert.doesNotMatch(code, /run: [|>]/);
});

// --- terraform-run.sh ---

const git = (cwd, ...args) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ).trim();

function write(dir, path, text) {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), text);
}

function commit(dir, message, files) {
  for (const [path, text] of Object.entries(files)) write(dir, path, text);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", message);
  return git(dir, "rev-parse", "HEAD");
}

// origin(원격)과 checkout(실행 폴더) 한 쌍.
function sandbox(branch) {
  const base = mkdtempSync(join(tmpdir(), "terraform-run-"));
  const origin = join(base, "origin");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", branch);
  cpSync(join(REPO, ".github/scripts"), join(origin, ".github/scripts"), {
    recursive: true,
  });
  const first = commit(origin, "처음", {
    "infra/vercel/a.tf": "1\n",
    "infra/staging/a.tf": "1\n",
  });
  const clone = () => {
    const dir = join(base, "checkout");
    git(base, "clone", "-q", origin, dir);
    return dir;
  };
  return { base, origin, first, clone };
}

function run(dir, base, command, env = {}) {
  const files = { out: join(base, "output"), sum: join(base, "summary") };
  writeFileSync(files.out, "");
  writeFileSync(files.sum, "");
  const result = spawnSync("bash", [RUN, command], {
    cwd: dir,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      HOME: base,
      RUNNER_TEMP: base,
      GITHUB_OUTPUT: files.out,
      GITHUB_STEP_SUMMARY: files.sum,
      ...env,
    },
  });
  return {
    code: result.status,
    log: result.stdout + result.stderr,
    output: readFileSync(files.out, "utf8"),
    summary: readFileSync(files.sum, "utf8"),
  };
}

test("prepare: 브랜치가 루트를 정하고, 그 루트가 바뀐 push 만 돈다", () => {
  for (const [branch, root, other] of [
    ["main", "vercel", "staging"],
    ["dev", "staging", "vercel"],
  ]) {
    const box = sandbox(branch);
    const mine = commit(box.origin, "고침 `코드` <b>", {
      [`infra/${root}/a.tf`]: "2\n",
    });
    const others = commit(box.origin, "다른 것", {
      [`infra/${other}/a.tf`]: "2\n",
      [`infra/${root}/x.example`]: "설명\n",
    });
    const dir = box.clone();
    const push = (before, sha) => {
      git(dir, "checkout", "-q", sha);
      return run(dir, box.base, "prepare", {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: `refs/heads/${branch}`,
        GITHUB_SHA: sha,
        BEFORE: before,
      });
    };
    const changed = push(box.first, mine);
    assert.equal(changed.code, 0, changed.log);
    assert.equal(changed.output, `root=${root}\nneeded=true\n`);
    // 커밋 제목은 들여 쓴 코드 칸 안에만 나온다.
    assert.match(changed.summary, /\n {4}[0-9a-f]+ 고침 `코드` <b>\n/);
    assert.match(changed.summary, new RegExp(`\\n {4}infra/${root}/a\\.tf\\n`));
    assert.doesNotMatch(changed.log, /고침/);
    assert.equal(push(mine, others).output, `root=${root}\nneeded=false\n`);
    // 앞 커밋을 모르면(새 브랜치·강제 push) 건너뛰지 않는다.
    const unknown = push("0".repeat(40), others);
    assert.equal(unknown.output, `root=${root}\nneeded=true\n`);
    assert.match(unknown.summary, /무엇이 바뀌었는지 모르는 push/);
  }
});

test("prepare: 손으로 시작하면 늘 돌고, 다른 브랜치·태그는 거절한다", () => {
  const box = sandbox("main");
  const dir = box.clone();
  const start = (ref) =>
    run(dir, box.base, "prepare", {
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_REF: ref,
      GITHUB_SHA: box.first,
      BEFORE: "",
    });
  assert.equal(start("refs/heads/main").output, "root=vercel\nneeded=true\n");
  for (const ref of ["refs/heads/x", "refs/tags/main", "refs/heads/x/main"]) {
    const refused = start(ref);
    assert.equal(refused.code, 1);
    assert.equal(refused.output, "");
  }
});

test("fresh: 그 루트나 .github 가 브랜치에서 더 바뀌었으면 멈춘다", () => {
  const cases = [
    [{ "src/x.ts": "1\n", "infra/staging/a.tf": "2\n" }, 0],
    [{ "infra/vercel/a.tf": "2\n" }, 1],
    [{ ".github/workflows/x.yml": "1\n" }, 1],
  ];
  for (const [files, expected] of cases) {
    const box = sandbox("main");
    const dir = box.clone();
    const env = { ROOT: "vercel", GITHUB_REF: "refs/heads/main" };
    assert.equal(run(dir, box.base, "fresh", env).code, 0);
    commit(box.origin, "새 머지", files);
    const result = run(dir, box.base, "fresh", env);
    assert.equal(result.code, expected, result.log);
    if (expected === 1) assert.match(result.summary, /더 새 실행/);
  }
});

const TFVARS = 'project_id = "secret-project"\n';
const EMPTY = {
  format_version: "1.2",
  resource_changes: [],
  output_changes: {},
  applyable: false,
  complete: true,
  errored: false,
};
const CHANGED = {
  ...EMPTY,
  applyable: true,
  output_changes: { url: { actions: ["update"] } },
};

// 가짜 terraform 과 curl. 부른 인자와 환경을 calls 에 적는다.
function stubs(options = {}) {
  const box = sandbox("main");
  const dir = box.clone();
  const bin = join(box.base, "bin");
  const calls = join(box.base, "calls");
  const bucket = join(box.base, "bucket");
  mkdirSync(join(bucket, "vars"), { recursive: true });
  writeFileSync(join(bucket, "vars/vercel.tfvars"), TFVARS);
  writeFileSync(calls, "");
  writeFileSync(join(box.base, "options"), JSON.stringify(options));
  mkdirSync(bin);
  const header = `#!${process.execPath}
const fs = require("node:fs"), path = require("node:path");
const base = ${JSON.stringify(box.base)};
const options = JSON.parse(fs.readFileSync(path.join(base, "options"), "utf8"));
const args = process.argv.slice(2);
const log = (o) => fs.appendFileSync(path.join(base, "calls"), JSON.stringify(o) + "\\n");
`;
  writeFileSync(
    join(bin, "terraform"),
    `${header}
const command = args[1];
log({ tool: "terraform", args, token: process.env.VERCEL_TERRAFORM_OIDC_TOKEN ?? null });
if (options.fail === command) {
  console.log("x: Refreshing [id=projects/secret-project]");
  console.error("Error: secret-project 권한 없음");
  process.exit(1);
}
const out = args.find((a) => a.startsWith("-out="));
if (out) fs.writeFileSync(out.slice(5), "PLAN");
if (command === "show") console.log(JSON.stringify(options.plan));
if (args.includes("-detailed-exitcode")) process.exit(options.left ? 2 : 0);
`,
  );
  writeFileSync(
    join(bin, "curl"),
    `${header}
const url = args.at(-1);
const after = (flag) => args[args.indexOf(flag) + 1];
log({ tool: "curl", url, args });
if (url.startsWith("https://oidc.test/")) {
  console.log(JSON.stringify({ value: "oidc-token" }));
} else {
  const u = new URL(url);
  const upload = u.pathname.startsWith("/upload/");
  const name = upload ? u.searchParams.get("name") : decodeURIComponent(u.pathname.split("/o/")[1]);
  const file = path.join(base, "bucket", name);
  if (upload) {
    if (u.searchParams.get("ifGenerationMatch") !== "0" || fs.existsSync(file)) process.exit(22);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(after("--data-binary").slice(1), file);
  } else {
    if (!fs.existsSync(file)) process.exit(22);
    fs.copyFileSync(file, after("-o"));
  }
}
`,
  );
  chmodSync(join(bin, "terraform"), 0o755);
  chmodSync(join(bin, "curl"), 0o755);
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    ROOT: "vercel",
    BUCKET: "state-bucket",
    GCS_TOKEN: "gcs-token",
    GITHUB_REF: "refs/heads/main",
    GITHUB_RUN_ID: "77",
    GITHUB_RUN_ATTEMPT: "2",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://oidc.test/?v=1",
  };
  return {
    bucket,
    go: (command, more = {}) =>
      run(dir, box.base, command, { ...env, ...more }),
    calls: (tool) =>
      readFileSync(calls, "utf8")
        .split("\n")
        .filter(Boolean)
        .map(JSON.parse)
        .filter((c) => c.tool === tool),
  };
}

const PLAN_OBJECT = "plans/vercel/77-2";
const PLAN_SHA = createHash("sha256").update("PLAN").digest("hex");

test("init: 값 파일을 받아 가리고, 자기 상태로 연결한다", () => {
  const s = stubs();
  const result = s.go("init");
  assert.equal(result.code, 0, result.log);
  assert.match(result.log, /::add-mask::secret-project/);
  const [{ args, token }] = s.calls("terraform");
  assert.deepEqual(args, [
    "-chdir=infra/vercel",
    "init",
    "-input=false",
    "-no-color",
    "-lockfile=readonly",
    "-backend-config=bucket=state-bucket",
    "-backend-config=prefix=vercel",
  ]);
  assert.equal(token, null);
});

test("plan: 바뀌는 것이 있으면 plan 을 올리고 이름과 해시를 넘긴다", () => {
  const s = stubs({ plan: CHANGED });
  assert.equal(s.go("init").code, 0);
  const result = s.go("plan");
  assert.equal(result.code, 0, result.log);
  assert.equal(
    result.output,
    `status=apply\nplan_object=${PLAN_OBJECT}\nplan_sha=${PLAN_SHA}\n`,
  );
  assert.equal(readFileSync(join(s.bucket, PLAN_OBJECT), "utf8"), "PLAN");
  const call = s.calls("terraform").find((c) => c.args[1] === "plan");
  assert.ok(call.args.includes("-lock=false"));
  assert.ok(call.args.some((a) => a.startsWith("-var-file=")));
  assert.equal(call.token, "oidc-token");
  // 증명서는 필요한 명령에만 주고, 기록에서는 가린다.
  assert.equal(
    s.calls("terraform").find((c) => c.args[1] === "show").token,
    null,
  );
  assert.match(result.log, /::add-mask::oidc-token/);
});

test("plan: 바뀌는 것이 없으면 올리지 않는다", () => {
  const s = stubs({ plan: EMPTY });
  s.go("init");
  const result = s.go("plan");
  assert.equal(result.code, 0, result.log);
  assert.equal(result.output, "status=none\n");
  assert.ok(!existsSync(join(s.bucket, PLAN_OBJECT)));
});

test("plan: 멈춘 plan 은 실패하고 올리지 않는다", () => {
  const s = stubs({ plan: { ...CHANGED, errored: true } });
  s.go("init");
  const result = s.go("plan");
  assert.equal(result.code, 1);
  assert.equal(result.output, "status=blocked\n");
  assert.ok(!existsSync(join(s.bucket, PLAN_OBJECT)));
});

test("Terraform 이 실패하면 가린 오류만 보인다", () => {
  for (const fail of ["init", "plan", "apply"]) {
    const s = stubs({ plan: CHANGED, fail });
    let result = s.go("init");
    if (fail !== "init") result = s.go("plan");
    if (fail === "apply")
      result = s.go("apply", {
        PLAN_OBJECT,
        PLAN_SHA,
      });
    assert.equal(result.code, 1, fail);
    const shown = result.summary + result.log.replace(/::add-mask::.*/g, "");
    assert.match(shown, /Error: \*\*\* 권한 없음/);
    assert.doesNotMatch(shown, /secret-project|Refreshing/);
    if (fail === "apply") assert.match(result.summary, /일부만/);
  }
});

test("apply: 승인한 plan 을 적용하고 남은 차이가 없는지 본다", () => {
  const s = stubs({ plan: EMPTY });
  s.go("init");
  write(s.bucket, PLAN_OBJECT, "PLAN");
  const result = s.go("apply", { PLAN_OBJECT, PLAN_SHA });
  assert.equal(result.code, 0, result.log);
  assert.match(result.summary, /적용됨/);
  assert.match(result.summary, /Redeploy/);
  const commands = s.calls("terraform").map((c) => c.args[1]);
  assert.deepEqual(commands, ["init", "apply", "plan"]);
  const [, apply, check] = s.calls("terraform");
  assert.ok(!apply.args.includes("-lock=false"));
  assert.equal(apply.token, "oidc-token");
  assert.ok(check.args.includes("-detailed-exitcode"));
});

test("apply: 남은 차이가 있으면 실패한다", () => {
  const s = stubs({ left: true });
  s.go("init");
  write(s.bucket, PLAN_OBJECT, "PLAN");
  const result = s.go("apply", { PLAN_OBJECT, PLAN_SHA });
  assert.equal(result.code, 1);
  assert.match(result.summary, /남은 차이/);
});

test("받을 파일이 버킷에 없으면 무엇을 할지 적고 멈춘다", () => {
  const gone = stubs();
  gone.go("init");
  const result = gone.go("apply", { PLAN_OBJECT, PLAN_SHA });
  assert.equal(result.code, 1);
  assert.match(result.summary, /하루가 지나면 지워집니다.*손으로 다시 시작/);
  assert.ok(!gone.calls("terraform").some((c) => c.args[1] === "apply"));

  const empty = stubs();
  const init = empty.go("init", { ROOT: "staging" });
  assert.equal(init.code, 1);
  assert.match(init.summary, /값 파일을 받지 못했습니다/);
  assert.deepEqual(empty.calls("terraform"), []);
});

test("apply: 해시가 다르거나 비었으면 적용하지 않는다", () => {
  for (const sha of ["0".repeat(64), ""]) {
    const s = stubs();
    s.go("init");
    write(s.bucket, PLAN_OBJECT, "PLAN");
    const result = s.go("apply", { PLAN_OBJECT, PLAN_SHA: sha });
    assert.notEqual(result.code, 0);
    assert.ok(!s.calls("terraform").some((c) => c.args[1] === "apply"));
  }
});

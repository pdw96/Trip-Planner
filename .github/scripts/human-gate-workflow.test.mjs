// 워크플로(.github/workflows/human-gate.yml)의 작업 셋(judge·approve·report)이 지키는 약속(#203).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  APPROVAL_ENVIRONMENT,
  APPROVER_ID,
  runTitle,
} from "./human-gate-app.mjs";

const code = readFileSync(
  new URL("../workflows/human-gate.yml", import.meta.url),
  "utf8",
)
  .split("\n")
  .filter((line) => !/^\s*#/.test(line))
  .join("\n");

// 작업 하나의 글자(들여쓰기 2칸 이름부터 다음 이름 앞까지).
function job(name) {
  const [, rest] = code.split(`\n  ${name}:\n`);
  assert.ok(rest, `${name} 작업이 없다`);
  return `\n${rest.split(/\n {2}[\w-]+:\n/)[0]}\n`;
}
// 작업의 단계들.
const steps = (name) =>
  job(name)
    .split(/\n {6}- /)
    .slice(1);
const KEYED = ["judge", "report"];

test("실행 이름은 스크립트가 찾는 이름과 같다", () => {
  // 따옴표가 없으면 ` #` 뒤가 YAML 주석이 된다.
  const [, name] = code.match(/^run-name: "(.*)"$/m);
  assert.equal(
    name,
    runTitle(
      "$" + "{{ github.event.pull_request.number }}",
      "$" + "{{ github.event.pull_request.base.ref }}",
    ),
  );
});

test("PR 이벤트는 pull_request_target 하나뿐이다", () => {
  const on = code.split("\non:\n")[1].split(/\n\S/)[0];
  assert.deepEqual(on.match(/^ {2}\w+:/gm), ["  pull_request_target:"]);
  assert.match(on, /types: \[opened, synchronize, reopened, edited\]/);
});

test("작업은 셋뿐이고, 권한은 작업마다 따로 받는다", () => {
  const jobs = code.split("\njobs:\n")[1];
  assert.deepEqual(jobs.match(/^ {2}[\w-]+:$/gm), [
    "  judge:",
    "  approve:",
    "  report:",
  ]);
  assert.match(code, /^permissions: \{\}$/m);
  assert.doesNotMatch(code, /contents: write|issues: |pull-requests: write/);
});

test("내용이나 기준 브랜치가 바뀐 이벤트에만 돌고, 끄는 스위치가 없다", () => {
  const text = job("judge").replace(/\s+/g, " ");
  // 스위치가 있으면 변수를 지우는 것만으로 신호가 끊겨 모든 PR 이 막힌다.
  assert.doesNotMatch(code, /vars\.HUMAN_GATE_APP\b(?!_)/);
  assert.match(
    text,
    /contains\(fromJSON\('\["opened","synchronize","reopened"\]'\), github\.event\.action\)/,
  );
  assert.match(
    text,
    /github\.event\.action == 'edited' && github\.event\.changes\.base\.ref\.from != ''/,
  );
});

test("approve 는 사용자의 승인을 기다리고, 권한과 열쇠가 없다", () => {
  const text = job("approve");
  assert.match(text, /\n {4}needs: judge\n/);
  assert.match(text, /if: needs\.judge\.outputs\.needed == 'true'\n/);
  assert.ok(text.includes(`\n    environment: ${APPROVAL_ENVIRONMENT}\n`));
  assert.match(text, /\n {4}permissions: \{\}\n/);
  assert.match(
    text,
    /group: human-gate-approve-\$\{\{ github\.event\.pull_request\.number \}\}\n {6}cancel-in-progress: true/,
  );
  assert.doesNotMatch(text, /secrets\.|uses:/);
});

test("report 는 approve 가 성공했을 때만 돈다", () => {
  const text = job("report");
  assert.match(text, /\n {4}needs: \[judge, approve\]\n/);
  // 작업에 if 가 없으면 앞 작업이 모두 성공해야 돈다.
  assert.doesNotMatch(text, /^ {4}if:/m);
  assert.doesNotMatch(code, /always\(\)|failure\(\)|cancelled\(\)|continue-on/);
});

test("앱 열쇠는 Environment 에서, 토큰을 받는 단계만 읽는다", () => {
  for (const name of KEYED) {
    assert.match(
      job(name),
      /\n {4}environment:\n {6}name: human-gate-app\n {6}deployment: false\n/,
    );
    const keyed = steps(name).filter((s) => s.includes("HUMAN_GATE_APP_KEY"));
    assert.equal(keyed.length, 1);
    assert.match(
      keyed[0],
      /uses: actions\/create-github-app-token@[0-9a-f]{40} # v3/,
    );
    // 넓은 토큰을 받지 않는다: 상태 쓰기 하나, 이 저장소 하나(owner·repositories 를 비우면 지금 저장소).
    assert.deepEqual(keyed[0].match(/permission-[\w-]+: \w+/g), [
      "permission-statuses: write",
    ]);
    assert.doesNotMatch(keyed[0], /owner:|repositories:/);
    // 앱 토큰은 마지막 단계(상태 보내기)만 받는다.
    const token = steps(name).filter((s) => s.includes("outputs.token"));
    assert.equal(token.length, 1);
    assert.match(
      token[0],
      /node \.github\/scripts\/human-gate-app\.mjs status/,
    );
    assert.equal(steps(name).at(-1), token[0]);
  }
  assert.equal(code.split("HUMAN_GATE_APP_KEY").length, 3);
});

test("열쇠를 쓰는 작업의 GITHUB_TOKEN 은 읽기뿐이다", () => {
  const permissions = (name) =>
    job(name).match(/\n {4}permissions:\n((?: {6}.*\n)+)/)[1];
  assert.equal(
    permissions("judge"),
    "      actions: read\n      contents: read\n      pull-requests: read\n",
  );
  assert.equal(
    permissions("report"),
    "      actions: read\n      contents: read\n",
  );
});

test("PR 의 코드와 캐시를 쓰지 않는다", () => {
  for (const name of KEYED) {
    const text = job(name);
    const checkout = steps(name).find((s) => s.includes("actions/checkout@"));
    assert.match(checkout, /persist-credentials: false/);
    // ref 를 적지 않으면 기본 브랜치(dev)를 받는다.
    assert.doesNotMatch(checkout, /\bref:|repository:/);
    assert.match(text, /package-manager-cache: false/);
    assert.doesNotMatch(text, /(?<!manager-)\bcache: |actions\/cache/);
    for (const [, run] of text.matchAll(/\brun: (.*)/g))
      assert.match(run, /^node \.github\/scripts\/human-gate-app\.mjs \w+$/);
    // PR 이 정하는 글자(제목·브랜치 이름)를 셸이나 환경 변수로 넘기지 않는다.
    assert.doesNotMatch(text, /pull_request\.(title|body|head)|head_ref/);
  }
});

test("외부 액션은 모두 커밋 SHA 로 고정한다", () => {
  const uses = [...code.matchAll(/\buses: .*/g)].map(([line]) => line);
  assert.ok(uses.length >= 6);
  for (const line of uses)
    assert.match(line, /^uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d/);
});

test("Environment(infra/github)의 이름·승인자가 스크립트·워크플로와 같다", () => {
  const tf = readFileSync(
    new URL("../../infra/github/environments.tf", import.meta.url),
    "utf8",
  ).replace(/^\s*#.*$/gm, "");
  const block = (kind, name) =>
    tf.split(`resource "${kind}" "${name}" {\n`)[1].split("\n}\n")[0];
  const approval = block("github_repository_environment", "human_approval");
  const app = block("github_repository_environment", "human_gate_app");
  assert.ok(
    approval.includes(`environment         = "${APPROVAL_ENVIRONMENT}"`),
  );
  assert.ok(approval.includes(`users = [${APPROVER_ID}]`));
  assert.match(app, /environment +=? *"human-gate-app"/);
  // 승인자가 있으면 판정마다 승인을 기다리게 된다.
  assert.doesNotMatch(app, /reviewers/);
  for (const text of [approval, app]) {
    assert.match(text, /can_admins_bypass +=? *false/);
    assert.match(text, /custom_branch_policies += true/);
  }
  for (const name of ["human_approval", "human_gate_app"]) {
    const policy = block(
      "github_repository_environment_deployment_policy",
      name,
    );
    assert.match(policy, /branch_pattern = "dev"/);
    assert.ok(
      policy.includes(`github_repository_environment.${name}.environment`),
    );
  }
});

test("dev 의 최신을 담은 PR 만 머지된다(infra/github)", () => {
  // 판정은 PR 과 dev 의 갈라진 지점부터의 변경을 본다. PR 이 뒤처져 있으면 머지 결과가 판정한 변경과 다를 수 있다.
  const tf = readFileSync(
    new URL("../../infra/github/rulesets.tf", import.meta.url),
    "utf8",
  );
  const dev = tf.split('resource "github_repository_ruleset" "dev" {')[1];
  assert.match(dev, /\n {6}strict_required_status_checks_policy = true\n/);
});

test("필수 검사는 전용 앱이 보낸 신호만 인정한다(infra/github)", () => {
  // Actions(15368)의 신호로 되돌리면 저장소에 쓸 수 있는 누구나 승인을 흉내 낼 수 있다.
  // 이름이나 앱 번호가 다르게 틀리면 신호가 오지 않아 모든 PR 이 막힌다.
  const tf = readFileSync(
    new URL("../../infra/github/rulesets.tf", import.meta.url),
    "utf8",
  );
  const [, main, dev] = tf.split(
    /resource "github_repository_ruleset" "(?:main|dev)" \{/,
  );
  const checks = (text) =>
    [
      ...text.matchAll(
        /required_check \{\s*context += "([^"]+)"\s*integration_id = (\S+)\s*\}/g,
      ),
    ].map((m) => [m[1], m[2]]);
  assert.deepEqual(checks(main), [
    ["check", "15368"],
    ["human-gate/main", "local.human_gate_app_id"],
  ]);
  assert.deepEqual(checks(dev), [
    ["check", "15368"],
    ["human-gate/dev", "local.human_gate_app_id"],
  ]);
  assert.match(tf, /\n {2}human_gate_app_id = 6358442\n/);
});

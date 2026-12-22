import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  checkRoot,
  ROOTS,
  readRoot,
  topLevelBlocks,
} from "./terraform-code.mjs";

const REPO = new URL("../../", import.meta.url).pathname;

// 지금 저장소의 루트에 파일 하나를 더하거나 바꾼 것.
function withFile(root, name, content) {
  const files = new Map(readRoot(root, REPO).files);
  files.set(name, content);
  return checkRoot(root, files);
}

for (const root of Object.keys(ROOTS)) {
  test(`${root}: 지금 저장소의 코드는 통과한다`, () => {
    const { files, problems } = readRoot(root, REPO);
    assert.ok(files.size > 5);
    assert.deepEqual(problems, []);
    assert.deepEqual(checkRoot(root, files), []);
  });
}

const FORBIDDEN = {
  "remote_state 로 값을 밖으로 보내기":
    'data "terraform_remote_state" "x" {\n  backend = "http"\n}\n',
  "external data": 'data "external" "x" {\n}\n',
  "보관함 값을 data 로 읽기":
    'data "google_secret_manager_secret_version" "x" {\n}\n',
  "허용 안 된 resource": 'resource "google_sql_database_instance" "x" {\n}\n',
  "허용 안 된 ephemeral": 'ephemeral "vault_token" "x" {\n}\n',
  // 보관함 값을 다른 ephemeral 의 이름에 끼우면 남의 프로젝트로 가는 요청 주소에 실린다.
  "비밀을 다른 보관함 이름에 끼우기":
    // biome-ignore lint/suspicious/noTemplateCurlyInString: HCL 의 ${}
    'ephemeral "google_secret_manager_secret_version" "x" {\n  secret = "projects/other/secrets/x-${ephemeral.google_secret_manager_secret_version.y.secret_data}"\n}\n',
  // 조건이 틀린 자리만 오류로 나와 비밀이 한 글자씩 공개 기록에 찍힌다.
  "비밀을 조건으로 한 글자씩 묻기":
    'ephemeral "google_secret_manager_secret_version" "x" {\n  for_each = local.guesses\n  secret = "vercel-production-NAVER_SEARCH_CLIENT_SECRET"\n  lifecycle {\n    postcondition {\n      condition = substr(self.secret_data, each.value.i, 1) != each.value.c\n      error_message = "틀림"\n    }\n  }\n}\n',
  "비밀을 다른 자원의 값으로":
    'resource "vercel_project_environment_variable" "x" {\n  key = "NEXT_PUBLIC_X"\n  value_wo = ephemeral.google_secret_manager_secret_version.y.secret_data\n}\n',
  "비밀을 문자열에 끼우기":
    // biome-ignore lint/suspicious/noTemplateCurlyInString: HCL 의 ${}
    'locals {\n  x = "a${ephemeral.random_password.y.result}"\n}\n',
  "ephemeral 변수": 'variable "x" {\n  ephemeral = true\n}\n',
  "따옴표 없는 이름": "data http x {\n}\n",
  module: 'module "x" {\n  source = "./x"\n}\n',
  "이름 사이에 주석을 넣은 module": 'module /* 설명 */ "x" {\n}\n',
  "주석 뒤의 module": '# 설명\n/* "\n */ module "x" {\n}\n',
  removed: "removed {\n}\n",
  moved: "moved {\n}\n",
  check: 'check "x" {\n}\n',
  action: 'action "x" "y" {\n}\n',
  provisioner:
    'resource "vercel_project" "x" {\n  provisioner "local-exec" {\n    command = "id"\n  }\n}\n',
  connection:
    'resource "vercel_project" "x" {\n  connection {\n    host = "x"\n  }\n}\n',
  "versions.tf 밖의 provider": 'provider "google" {\n}\n',
  "versions.tf 밖의 terraform": 'terraform {\n  backend "http" {}\n}\n',
  "file()": 'locals {\n  x = file("/proc/self/environ")\n}\n',
  "file ()": 'locals {\n  x = file /* */ ("/proc/self/environ")\n}\n',
  "문자열 안의 filebase64()":
    // biome-ignore lint/suspicious/noTemplateCurlyInString: HCL 의 ${}
    'locals {\n  x = "a${filebase64("/etc/passwd")}"\n}\n',
  "templatefile()": 'locals {\n  x = templatefile("a", {})\n}\n',
  "provider 함수": 'locals {\n  x = provider::x::y("a")\n}\n',
  heredoc: "locals {\n  x = <<EOT\nmodule\nEOT\n}\n",
  "닫히지 않은 괄호": "locals {\n  x = 1\n",
  "닫히지 않은 따옴표": 'locals {\n  x = "1\n}\n',
  "닫히지 않은 주석": "/* locals {\n}\n",
  "남는 닫는 괄호": "locals {\n}\n}\n",
  "블록이 아닌 줄": "x = 1\n",
};

for (const [name, content] of Object.entries(FORBIDDEN)) {
  test(`막는다: ${name}`, () => {
    for (const root of Object.keys(ROOTS))
      assert.notDeepEqual(withFile(root, "zz.tf", content), []);
  });
}

const FORBIDDEN_NAMES = [
  "x.tf.json",
  "x_override.tf",
  "override.tf",
  "a.auto.tfvars",
  "terraform.tfvars",
  "backend.hcl",
  "sub/x.tf",
  "x.tofu",
];
for (const name of FORBIDDEN_NAMES) {
  test(`막는 파일 이름: ${name}`, () => {
    assert.notDeepEqual(withFile("vercel", name, ""), []);
  });
}

test("versions.tf 와 lock 파일은 한 글자만 바뀌어도 막는다", () => {
  for (const root of Object.keys(ROOTS))
    for (const name of ["versions.tf", ".terraform.lock.hcl"]) {
      const content = readRoot(root, REPO).files.get(name);
      const problems = withFile(root, name, `${content}\n`);
      assert.equal(problems.length, 1);
      assert.match(problems[0], new RegExp(name.replaceAll(".", "\\.")));
    }
});

test("secrets.tf 는 판 번호만 바꿀 수 있다", () => {
  for (const root of Object.keys(ROOTS)) {
    const now = readRoot(root, REPO).files.get("secrets.tf");
    const bumped = now.replace(/^( {4}KAKAO_REST_API_KEY +=) \d+$/m, "$1 27");
    assert.notEqual(bumped, now);
    assert.deepEqual(withFile(root, "secrets.tf", bumped), []);
    for (const changed of [
      `${now}\n`,
      now.replace(/^( {4}KAKAO_REST_API_KEY +=) \d+$/m, "$1 1 + 1"),
      now.replace("    KAKAO_REST_API_KEY ", "    KAKAO_REST_API_KEZ "),
      now.replace(
        "length(self.secret_data) > 0",
        "length(self.secret_data) > 1",
      ),
    ]) {
      assert.notEqual(changed, now);
      const [problem] = withFile(root, "secrets.tf", changed);
      assert.match(problem, /secrets\.tf: 고정한 해시와 다르다.*[0-9a-f]{64}/);
    }
  }
  const staging = readRoot("staging", REPO).files.get("secrets.tf");
  const again = staging.replace(
    /^( {2}better_auth_secret_version =) \d+$/m,
    "$1 9",
  );
  assert.notEqual(again, staging);
  assert.deepEqual(withFile("staging", "secrets.tf", again), []);
});

test("versions.tf 나 lock 파일이 없으면 막는다", () => {
  const files = new Map(readRoot("vercel", REPO).files);
  files.delete("versions.tf");
  assert.equal(checkRoot("vercel", files).length, 1);
});

test("주석과 문자열 안의 글자는 블록으로 보지 않는다", () => {
  const source = `
# module "x" {
// module "y" {
/* module "z" {
*/
locals {
  a = "module \\"x\\" { file("
  b = "$\${file(x)} %%{ if x }"
  c = "\${"}"}"
  d = { e = "}" }
}
`;
  assert.deepEqual(
    topLevelBlocks(source).map((b) => [b.kind, b.labels]),
    [["locals", []]],
  );
  assert.deepEqual(withFile("vercel", "zz.tf", source), []);
});

test("블록이 아닌 긴 이름도 바로 거절한다(CodeQL: 정규식 역추적)", () => {
  for (const source of ["A".repeat(5000), `a${' ""'.repeat(2000)}`]) {
    const started = performance.now();
    assert.throws(() => topLevelBlocks(source), /블록이 아닌 코드/);
    assert.ok(performance.now() - started < 1000);
  }
});

test("모르는 루트는 던진다", () => {
  assert.throws(() => checkRoot("github", new Map()));
});

// 두 루트가 같은 보관함에서 읽는 비밀. 한쪽만 올리면 옛 판을 없앨 때 다른 쪽의 plan 이 멈춘다(infra/README.md '비밀 바꾸기').
const SHARED_SECRETS = [
  "DATA_GO_KR_SERVICE_KEY",
  "KAKAO_REST_API_KEY",
  "NAVER_SEARCH_CLIENT_ID",
  "NAVER_SEARCH_CLIENT_SECRET",
];

function secretVersions(root) {
  const source = readRoot(root, REPO).files.get("secrets.tf") ?? "";
  const map = /^ {2}secret_versions = \{\n([^}]*)\}/m.exec(source)?.[1] ?? "";
  return Object.fromEntries(
    [...map.matchAll(/^\s*(\w+)\s*=\s*(\d+)$/gm)].map((m) => [m[1], m[2]]),
  );
}

test("함께 쓰는 비밀의 판 번호는 두 루트에서 같다", () => {
  const vercel = secretVersions("vercel");
  const staging = secretVersions("staging");
  for (const name of SHARED_SECRETS) {
    assert.ok(staging[name], `staging 에 ${name} 이 없다`);
    assert.equal(staging[name], vercel[name], name);
  }
});

test("비밀을 입력 변수로 받지 않는다", () => {
  for (const root of Object.keys(ROOTS))
    for (const [name, content] of readRoot(root, REPO).files)
      assert.doesNotMatch(content, /^\s*ephemeral\s*=/m, `${root}/${name}`);
});

// infra/actions 는 운영자만 적용해 checkRoot 가 보지 않는다. 두 루트와 어긋나는 것만 여기서 본다.
function actionsRoot(root) {
  const source = readFileSync(`${REPO}infra/actions/environments.tf`, "utf8");
  const block = new RegExp(
    `^ {4}${root} = \\{\n {6}branch = "(\\w+)"\n {6}secrets = \\[\n([^\\]]*)\\]`,
    "m",
  ).exec(source);
  assert.ok(block, `${root} 을 찾지 못했다`);
  return {
    branch: block[1],
    secrets: [...block[2].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(),
  };
}

test("Actions 신원은 자기 루트가 읽는 비밀만, 빠짐없이 받는다", () => {
  const onlyStaging = ["GOOGLE_MAPS_SERVER_KEY", "STAGING_LOGIN_PASSWORD"];
  const expected = {
    vercel: Object.keys(secretVersions("vercel")).map(
      (n) => `vercel-production-${n}`,
    ),
    staging: Object.keys(secretVersions("staging")).map(
      (n) =>
        `vercel-${onlyStaging.includes(n) ? "staging" : "production"}-${n}`,
    ),
  };
  for (const root of Object.keys(ROOTS)) {
    assert.ok(expected[root].length > 5);
    assert.deepEqual(actionsRoot(root).secrets, expected[root].sort(), root);
  }
});

test("Actions 신원의 브랜치는 워크플로가 도는 브랜치와 같다", () => {
  for (const [root, { branch }] of Object.entries(ROOTS))
    assert.equal(actionsRoot(root).branch, branch, root);
});

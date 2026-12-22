import assert from "node:assert/strict";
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

test("모르는 루트는 던진다", () => {
  assert.throws(() => checkRoot("github", new Map()));
});

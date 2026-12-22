#!/usr/bin/env node
// Actions 가 Terraform 을 돌리기 전에(열쇠를 받기 전에) 코드가 허용 목록 안에 있는지 본다(#300).
// 설계: docs/superpowers/specs/2026-12-22-terraform-actions-design.md §5.1
//
// plan 도 코드를 실행한다: 내장 data "terraform_remote_state" 의 http 방식처럼 값을 밖으로 보내는 길이 있다.
// 그래서 금지 목록이 아니라 허용 목록이고, 읽지 못하는 모양은 통과가 아니라 실패다.
//
// 보관함에서 읽은 값(ephemeral)은 secrets.tf 에서만 쓰고 그 파일도 고정한다. 종류만 보면 모자란다: 값을 다른 요청의 이름에
// 끼우거나, 조건으로 한 글자씩 물어 오류 문구에 찍을 수 있다(리뷰에서 재현).
//
// Terraform·provider 를 올리거나 versions.tf·secrets.tf 를 고치는 PR 은 아래 pins 도 함께 고친다(이 파일은 통제면이라 사람이 확인한다).
// secrets.tf 의 판 번호만 올리는 것은 고치지 않아도 된다. 새 해시는 이 스크립트를 돌리면 나온다.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const ROOTS = Object.freeze({
  // 프로덕션 Vercel 설정
  vercel: {
    branch: "main",
    types: {
      resource: [
        "google_apikeys_key",
        "vercel_custom_monitor",
        "vercel_project",
        "vercel_project_environment_variable",
      ],
      data: [
        "google_iam_workload_identity_pool",
        "google_service_account",
        "google_sql_database_instance",
      ],
      ephemeral: ["google_secret_manager_secret_version"],
    },
    pins: {
      "versions.tf":
        "15e37632898238715f52544eb29fd14bc343ff9a491776f6a8d89a488242a62e",
      ".terraform.lock.hcl":
        "9977d028656c3afef14e8fe332ec5967a1e58ae68cbb6c4a60a882c699809de0",
      "secrets.tf":
        "bbbda125f06e2050dcee9b4fca0b488f2cf902d3cf12781306d616a1b2b300f8",
    },
  },
  // 시험 서버
  staging: {
    branch: "dev",
    types: {
      resource: [
        "google_apikeys_key",
        "google_iam_workload_identity_pool_provider",
        "google_project_iam_member",
        "google_service_account",
        "google_service_account_iam_member",
        "google_sql_database",
        "google_sql_user",
        "vercel_custom_environment",
        "vercel_project_domain",
        "vercel_project_environment_variable",
      ],
      data: [
        "google_iam_workload_identity_pool",
        "google_sql_database_instance",
      ],
      ephemeral: ["google_secret_manager_secret_version", "random_password"],
    },
    pins: {
      "versions.tf":
        "621d126dd1247d456f7a963572e256ff07164efd312b1c53bc223005aafe2d07",
      ".terraform.lock.hcl":
        "a5cdfa55a2787b264e9ef64c5ab9b305a9a174fd7998e0be18bd51bcb18b31e4",
      "secrets.tf":
        "532565a31adb44a385096d6382768e86b035bfdac1474a828a84f96e51cb7072",
    },
  },
});

// terraform·provider(backend 포함)는 해시로 고정한 versions.tf 에만 둔다.
const PINNED_KINDS = ["terraform", "provider"];
const FREE_KINDS = ["locals", "variable", "output", "import"];
// 보관함 값은 해시로 고정한 이 파일에서만 다룬다.
const SECRETS_FILE = "secrets.tf";

// 주석을 빈칸으로, 문자열을 "" 로 바꾼 글자. 문자열 안의 ${…}·%{…} 는 코드라서 "" 뒤에 괄호로 남긴다.
// strings 는 나온 순서대로의 원래 문자열(끼워 넣기가 있으면 null).
function strip(source) {
  let i = 0;
  const strings = [];
  const fail = (what) => {
    const line = source.slice(0, i).split("\n").length;
    throw new Error(`${line}번째 줄: ${what}`);
  };

  // insideTemplate: 끼워 넣기 안을 읽는 중. 짝이 없는 } 를 만나면 그 자리에서 돌아간다.
  function code(insideTemplate) {
    let out = "";
    let depth = 0;
    while (i < source.length) {
      const two = source.slice(i, i + 2);
      const c = source[i];
      if (c === "#" || two === "//") {
        while (i < source.length && source[i] !== "\n") i++;
        out += " ";
      } else if (two === "/*") {
        const close = source.indexOf("*/", i + 2);
        if (close < 0) fail("닫히지 않은 주석");
        out += " ";
        i = close + 2;
      } else if (two === "<<") {
        fail("heredoc(<<)은 쓰지 않는다");
      } else if (c === '"') {
        out += string();
      } else {
        if (c === "{") depth++;
        if (c === "}") {
          if (depth === 0) {
            if (insideTemplate) return out;
            fail("짝이 없는 }");
          }
          depth--;
        }
        out += c;
        i++;
      }
    }
    if (insideTemplate) fail("닫히지 않은 끼워 넣기");
    if (depth > 0) fail("닫히지 않은 {");
    return out;
  }

  function string() {
    const index = strings.push("") - 1;
    let text = "";
    let templates = "";
    i++;
    while (source[i] !== '"') {
      if (i >= source.length || source[i] === "\n") fail("닫히지 않은 따옴표");
      const two = source.slice(i, i + 2);
      const three = source.slice(i, i + 3);
      if (source[i] === "\\") {
        text += two;
        i += 2;
      } else if (three === "$${" || three === "%%{") {
        text += three;
        i += 3;
      } else if (two === "${" || two === "%{") {
        i += 2;
        templates += `(${code(true)})`;
        i++;
      } else {
        text += source[i];
        i++;
      }
    }
    i++;
    strings[index] = templates ? null : text;
    return `""${templates}`;
  }

  return { code: code(false), strings };
}

const HEAD =
  /^\s*([A-Za-z_][\w-]*)((?:[^\S\n]*""|[^\S\n]+[A-Za-z_][\w-]*)*)[^\S\n]*\{/;

// 최상위 블록들. body 는 주석과 문자열을 벗긴 코드다. 읽지 못하는 모양이면 던진다.
export function topLevelBlocks(source) {
  const { code, strings } = strip(source);
  const blocks = [];
  let rest = code;
  let used = 0;
  while (rest.trim() !== "") {
    const head = HEAD.exec(rest);
    if (!head)
      throw new Error(`블록이 아닌 코드: ${rest.trim().split("\n")[0]}`);
    let seen = used;
    const labels = (head[2].match(/""|[\w-]+/g) ?? []).map((label) =>
      label === '""' ? strings[seen++] : label,
    );
    let depth = 1;
    let end = head[0].length;
    while (depth > 0) {
      if (rest[end] === "{") depth++;
      if (rest[end] === "}") depth--;
      end++;
    }
    blocks.push({
      kind: head[1],
      labels,
      body: rest.slice(head[0].length, end - 1),
    });
    used += rest.slice(0, end).split('""').length - 1;
    rest = rest.slice(end);
  }
  return blocks;
}

function checkBlock(root, name, { kind, labels, body }) {
  const problems = [];
  const allowed = ROOTS[root].types[kind];
  if (allowed) {
    if (!allowed.includes(labels[0]))
      problems.push(`허용 목록에 없는 ${kind} 종류: ${labels[0]}`);
  } else if (PINNED_KINDS.includes(kind)) {
    if (name !== "versions.tf")
      problems.push(`${kind} 블록은 versions.tf 에만 둔다`);
  } else if (!FREE_KINDS.includes(kind)) {
    problems.push(`허용 목록에 없는 블록: ${kind}`);
  }
  if (
    name !== SECRETS_FILE &&
    (kind === "ephemeral" || /\bephemeral\b/.test(body))
  )
    problems.push(`ephemeral(보관함 값)은 ${SECRETS_FILE} 에서만 쓴다`);
  if (/(?<![\w.-])provisioner\b/.test(body))
    problems.push("provisioner 는 쓰지 않는다");
  if (/(?<![\w.-])connection\s*\{/.test(body))
    problems.push("connection 블록은 쓰지 않는다");
  // 파일 읽기: 실행 환경의 열쇠(/proc/self/environ 등)를 값에 끼워 넣을 수 있다. core::file() 처럼 부르는 것도 잡는다.
  if (/(?<![\w-])(?:file\w*|template\w+)\s*\(/.test(body))
    problems.push("파일을 읽는 함수는 쓰지 않는다");
  if (/\bprovider\s*::/.test(body))
    problems.push("provider 함수는 쓰지 않는다");
  return problems;
}

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

// 고정할 해시. secrets.tf 의 판 번호는 비밀을 바꿀 때마다 오르므로 빼고 센다.
const pinOf = (name, content) =>
  sha256(
    name === SECRETS_FILE
      ? content.replace(
          /^( {4}[A-Z_]+ *=| {2}better_auth_secret_version =) \d+$/gm,
          "$1 N",
        )
      : content,
  );

function rootOf(root) {
  if (!Object.hasOwn(ROOTS, root)) throw new Error(`모르는 루트: ${root}`);
  return ROOTS[root];
}

// files: 파일 이름(루트 폴더 기준) → 내용. 문제 문장 목록, 빈 배열이면 통과.
export function checkRoot(root, files) {
  const { pins } = rootOf(root);
  const problems = [];
  for (const [name, pin] of Object.entries(pins)) {
    if (!files.has(name)) {
      problems.push(`${name}: 파일이 없다`);
      continue;
    }
    const now = pinOf(name, files.get(name));
    if (now !== pin)
      problems.push(
        `${name}: 고정한 해시와 다르다. 일부러 바꿨으면 .github/scripts/terraform-code.mjs 의 pins 를 함께 고친다(지금 ${now})`,
      );
  }
  for (const [name, content] of files) {
    if (name === ".terraform.lock.hcl") continue;
    if (/^[\w.-]+\.example$/.test(name)) continue;
    if (!/^[\w-]+\.tf$/.test(name) || /(^|_)override\.tf$/.test(name)) {
      problems.push(`${name}: 허용하지 않는 파일`);
      continue;
    }
    try {
      for (const block of topLevelBlocks(content))
        for (const problem of checkBlock(root, name, block))
          problems.push(`${name}: ${problem}`);
    } catch (error) {
      problems.push(`${name}: 읽지 못했다(${error.message})`);
    }
  }
  return problems;
}

// git 이 추적하는 파일을 읽는다. 심볼릭 링크처럼 보통 파일이 아닌 것은 문제로 돌려준다.
export function readRoot(root, repo) {
  rootOf(root);
  const prefix = `infra/${root}/`;
  const files = new Map();
  const problems = [];
  const listed = execFileSync("git", ["ls-files", "-s", "-z", "--", prefix], {
    cwd: repo,
    encoding: "utf8",
  });
  for (const entry of listed.split("\0").filter(Boolean)) {
    const [meta, path] = entry.split("\t");
    const name = path.slice(prefix.length);
    if (meta.startsWith("100644 "))
      files.set(name, readFileSync(join(repo, path), "utf8"));
    else problems.push(`${name}: 보통 파일이 아니다`);
  }
  return { files, problems };
}

function main() {
  const root = process.argv[2];
  const { files, problems } = readRoot(root, process.cwd());
  problems.push(...checkRoot(root, files));
  if (problems.length === 0) {
    console.log(
      `infra/${root}: 허용 목록 안에 있습니다(파일 ${files.size}개).`,
    );
    return;
  }
  console.error(`infra/${root}: 허용 목록 밖의 코드가 있어 멈춥니다.`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();

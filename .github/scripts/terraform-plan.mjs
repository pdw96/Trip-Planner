#!/usr/bin/env node
// Actions 가 만든 Terraform plan 을 판정하고 요약한다(#300).
// 설계: docs/superpowers/specs/2026-12-22-terraform-actions-design.md §5.2
//
// 허용 목록에 없는 것, 모르는 모양, 아직 모르는 값은 모두 멈춘다(blocked).
// 실행 기록과 요약은 공개된다. 값은 읽어도 내보내지 않고 이름만 적는다.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const ENV_VAR = "vercel_project_environment_variable";
const STAGING_ENVIRONMENT = "vercel_custom_environment.staging";

const RULES = Object.freeze({
  vercel: {
    title: "프로덕션 Vercel 설정",
    env: "프로덕션 환경 변수",
    allowed: {
      [ENV_VAR]: ["create", "update"],
      vercel_project: ["update"],
      google_apikeys_key: ["update"],
    },
  },
  staging: {
    title: "시험 서버 설정",
    env: "시험 서버 환경 변수",
    allowed: {
      [ENV_VAR]: ["create", "update"],
      google_apikeys_key: ["update"],
    },
  },
});

// 고치기지만 있던 설정이 없어지는 칸(예: git_repository 를 비우면 Git 연결이 끊긴다).
const EMPTIED = "(비움)";

const VERBS = { create: "만듦", update: "고침", delete: "지움", forget: "뺌" };

// 이름만 남긴다: 마크다운·HTML·줄바꿈이 될 글자는 ? 로.
const safe = (text) =>
  String(text)
    .replace(/[^\p{L}\p{N}_.\-[\]" ]/gu, "?")
    .slice(0, 200);

const asList = (value) => (Array.isArray(value) ? value : []);

const hasUnknown = (value) =>
  value === true ||
  (value !== null &&
    typeof value === "object" &&
    Object.values(value).some(hasUnknown));

const isEmpty = (value) =>
  (value ?? "") === "" ||
  (typeof value === "object" && Object.keys(value).length === 0);

// 설정에 적은 칸들. 적지 않은 칸은 provider 가 정한다. 자원을 찾지 못하면 undefined.
const configuredFields = (plan, { type, name }) =>
  asList(plan.configuration?.root_module?.resources).find(
    (r) => r.address === `${type}.${name}`,
  )?.expressions;

function changedFields({ before, after, after_unknown: unknown }) {
  const keys = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
    ...Object.keys(unknown ?? {}),
  ]);
  return [...keys]
    .filter(
      (key) =>
        hasUnknown(unknown?.[key]) ||
        !isDeepStrictEqual(before?.[key] ?? null, after?.[key] ?? null),
    )
    .sort();
}

function describe(rules, plan, resource) {
  const { change } = resource;
  const verb = asList(change.actions)
    .map((action) => VERBS[action] ?? safe(action))
    .join(" 후 ");
  const isEnv = resource.type === ENV_VAR;
  const now = change.after ?? change.before ?? {};
  const name = isEnv
    ? `${rules.env} ${safe(now.key ?? resource.address)}`
    : safe(resource.address);
  const notes = [];
  // 환경 변수에서 적지 않은 칸은 고칠 때마다 '아직 모름' 이라(예: comment) 바뀜으로 세지 않는다.
  // 다른 자원에서는 적는다: 설정에서 칸을 뺀 것일 수 있다.
  const configured = isEnv ? configuredFields(plan, resource) : undefined;
  const fields = (
    change.actions?.[0] === "update" ? changedFields(change) : []
  ).filter(
    (f) =>
      !configured || f in configured || !hasUnknown(change.after_unknown?.[f]),
  );
  if (isEnv && now.sensitive === true) notes.push("비밀");
  if (isEnv && fields.includes("value_wo_version")) notes.push("새 판을 보냄");
  const rest = fields.filter((f) => !isEnv || f !== "value_wo_version");
  const emptied = (f) =>
    !isEmpty(change.before?.[f]) &&
    isEmpty(change.after?.[f]) &&
    !hasUnknown(change.after_unknown?.[f]);
  if (rest.length > 0)
    notes.push(
      `바뀌는 칸: ${rest.map((f) => `${safe(f)}${emptied(f) ? EMPTIED : ""}`).join(", ")}`,
    );
  return `- ${verb || "모르는 동작"}: ${name}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`;
}

// 환경 변수가 이 프로젝트의 정해진 환경만 가리키는지.
function envProblems(root, plan, resource) {
  const { before, after, after_unknown: unknown } = resource.change;
  const problems = [];
  const project = plan.variables?.vercel_project_id?.value;
  if (!project || after?.project_id !== project)
    problems.push("이 프로젝트의 환경 변수가 아닙니다");

  const wanted = {
    target: root === "vercel" ? ["production"] : [],
    custom_environment_ids: [],
  };
  if (root === "staging") {
    const id = plan.resource_changes.find(
      (r) => r.address === STAGING_ENVIRONMENT,
    )?.change?.before?.id;
    if (!id) problems.push("시험 환경을 plan 에서 찾지 못했습니다");
    wanted.custom_environment_ids = [id];
  }

  // 설정에 적지 않은 칸은 만들기 전까지 provider 가 "아직 모름" 으로 둔다(비워서 보낸다). 그 칸만 몰라도 된다.
  const configured = configuredFields(plan, resource);
  for (const [field, expected] of Object.entries(wanted)) {
    if (hasUnknown(unknown?.[field])) {
      if (expected.length > 0 || !configured || field in configured)
        problems.push(`어느 환경인지(${field}) 아직 모릅니다`);
    } else if (!isDeepStrictEqual(asList(after?.[field]), expected)) {
      problems.push(`다른 환경을 가리킵니다(${field})`);
    }
  }
  for (const field of ["project_id", "key", "sensitive"])
    if (hasUnknown(unknown?.[field]))
      problems.push(`${field} 값을 아직 모릅니다`);

  const secret =
    before?.sensitive === true || (after?.value_wo_version ?? null) !== null;
  if (secret && after?.sensitive !== true)
    problems.push("비밀 값을 읽을 수 있는 값으로 보냅니다");
  return problems;
}

// 프로젝트 자원의 옛 environment 칸은 환경 변수를 만들고 지운다. 위의 검사를 지나지 않으므로 쓰지 않는다.
function projectProblems({ before, after, after_unknown: unknown }) {
  const used =
    !isEmpty(before?.environment) ||
    !isEmpty(after?.environment) ||
    hasUnknown(unknown?.environment);
  return used
    ? [
        "프로젝트에 딸린 환경 변수 목록(environment)은 쓰지 않습니다. 환경 변수마다 자원을 따로 둡니다",
      ]
    : [];
}

function resourceProblems(root, plan, resource) {
  const { change, type } = resource;
  const actions = asList(change?.actions);
  if (change?.importing) return ["이미 있는 자원 가져오기입니다"];
  if (resource.previous_address) return ["자원 주소를 옮깁니다"];
  if (actions.length === 1 && actions[0] === "no-op") return null;
  if (resource.mode === "data" && isDeepStrictEqual(actions, ["read"]))
    return null;
  const allowed = RULES[root].allowed[type];
  if (!allowed) return ["운영자가 Cloud Shell 에서 적용합니다"];
  if (actions.length !== 1 || !allowed.includes(actions[0]))
    return ["여기서는 하지 않는 동작입니다. 꼭 필요하면 비상 절차로 합니다"];
  if (type === "vercel_project") return projectProblems(change);
  return type === ENV_VAR ? envProblems(root, plan, resource) : [];
}

// plan 은 `terraform show -json` 결과.
export function judge(root, plan) {
  if (!Object.hasOwn(RULES, root)) throw new Error(`모르는 루트: ${root}`);
  const lines = [];
  const problems = [];
  if (!/^1\./.test(plan.format_version ?? ""))
    problems.push("plan 형식을 모릅니다");
  if (plan.errored !== false || plan.complete !== true)
    problems.push("plan 이 끝까지 만들어지지 않았습니다");
  for (const key of ["deferred_changes", "action_invocations"])
    if (asList(plan[key]).length > 0) problems.push(`${key} 가 있습니다`);
  if (!Array.isArray(plan.resource_changes))
    problems.push("plan 에 자원 목록이 없습니다");

  for (const resource of asList(plan.resource_changes)) {
    const found = resourceProblems(root, plan, resource);
    if (found === null) continue;
    lines.push(describe(RULES[root], plan, resource));
    for (const problem of found)
      problems.push(`${safe(resource.address)}: ${problem}`);
  }
  const outputs = Object.entries(plan.output_changes ?? {})
    .filter(([, change]) => !isDeepStrictEqual(change.actions, ["no-op"]))
    .map(([name]) => safe(name));
  if (outputs.length > 0) lines.push(`- 출력 값만 바뀜: ${outputs.join(", ")}`);

  if (problems.length === 0 && lines.length > 0 !== plan.applyable)
    problems.push("Terraform 이 말하는 바뀜과 목록이 다릅니다");
  if (problems.length > 0) return { status: "blocked", lines, problems };
  return { status: lines.length > 0 ? "apply" : "none", lines, problems };
}

// 실행 요약(마크다운).
export function summary(root, { status, lines, problems }) {
  const { title } = RULES[root];
  if (status === "none") return `${title} — 바뀌는 것 없음\n`;
  const removes = lines.some(
    (line) => /^- [^:]*(지움|뺌)/.test(line) || line.includes(EMPTIED),
  );
  const parts = [`${title} — 바뀌는 것 ${lines.length}개`];
  if (lines.length > 0) parts.push(lines.join("\n"));
  if (!removes) parts.push("지우는 것 없음");
  if (status === "blocked")
    parts.push(
      `**멈춤: 적용하지 않습니다.**`,
      problems.map((problem) => `- ${problem}`).join("\n"),
    );
  return `${parts.join("\n\n")}\n`;
}

// 저장소에 이미 공개된 이름이라 가리지 않는다(가리면 기록을 읽을 수 없다).
const PUBLIC_VALUES = ["trip-planner"];

// 값 파일(terraform.tfvars)에서 기록에 나오면 안 되는 문자열들.
export function maskValues(tfvars) {
  return [...tfvars.matchAll(/^[^\S\n]*[\w-]+[^\S\n]*=[^\S\n]*"([^"\n]*)"/gm)]
    .map((match) => match[1])
    .filter((value) => value.length >= 6 && !PUBLIC_VALUES.includes(value));
}

export function redact(text, secrets) {
  let out = text;
  for (const secret of [...secrets].sort((a, b) => b.length - a.length))
    out = out.replaceAll(secret, "***");
  return (
    out
      // 도메인에 점이 없어도 가린다(상태 잠금의 Who: 사용자이름@cs-…).
      .replace(/[\w.+*-]+@[\w*.-]+/g, "***")
      .replace(/\b(?:prj|team|env|icfg)_\w+/g, "***")
      .replace(/[\w.-]{40,}/g, "***")
      .replace(/\d{10,}/g, "***")
  );
}

// Terraform 원문에서 "Error:" 덩어리만. 나머지 줄에는 자원 ID 가 섞여 있다.
export function errorSummary(text, secrets) {
  const blocks = [];
  let current = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^│ ?/, "");
    if (/^Error: /.test(line)) {
      current = [];
      blocks.push(current);
    } else if (/^[╷╵]/.test(raw) || /^Warning: /.test(line)) {
      current = null;
    }
    current?.push(line.trimEnd());
  }
  if (blocks.length === 0)
    return "Terraform 이 실패했지만 오류 문구를 찾지 못했습니다.\n";
  const kept = blocks
    .map((block) => block.join("\n").trim())
    .join("\n\n")
    .split("\n")
    .slice(0, 80)
    .join("\n");
  return `${redact(kept, secrets)}\n`;
}

function main([command, ...args]) {
  const secretsIn = (path) =>
    existsSync(path) ? maskValues(readFileSync(path, "utf8")) : [];
  if (command === "judge") {
    const [root, path] = args;
    const verdict = judge(root, JSON.parse(readFileSync(path, "utf8")));
    const text = summary(root, verdict);
    console.log(text);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
    appendFileSync(process.env.GITHUB_OUTPUT, `status=${verdict.status}\n`);
    if (verdict.status === "blocked") process.exitCode = 1;
  } else if (command === "mask") {
    for (const value of secretsIn(args[0])) console.log(`::add-mask::${value}`);
  } else if (command === "error") {
    const secrets = secretsIn(args[1]);
    if (process.env.BUCKET) secrets.push(process.env.BUCKET);
    process.stdout.write(errorSummary(readFileSync(args[0], "utf8"), secrets));
  } else {
    throw new Error("쓰는 법: terraform-plan.mjs judge|mask|error …");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2));

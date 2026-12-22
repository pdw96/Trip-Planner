import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  errorSummary,
  judge,
  maskValues,
  redact,
  summary,
} from "./terraform-plan.mjs";

const PROJECT = "prj_TestProject123";
const STAGING_ENV = "env_staging123";
const SCRIPT = new URL("./terraform-plan.mjs", import.meta.url).pathname;

// 바뀜 하나. address 의 "[…]" 앞까지가 설정의 주소다.
function change(address, actions, before, after, extra = {}) {
  const [type, name] = address.split("[")[0].split(".");
  return {
    address,
    mode: "managed",
    type,
    name,
    change: { actions, before, after, after_unknown: {}, ...extra },
  };
}

const stagingEnvironment = change(
  "vercel_custom_environment.staging",
  ["no-op"],
  { id: STAGING_ENV },
  { id: STAGING_ENV },
);

// 설정에 적은 칸 이름(configuration). provider 가 정하는 칸은 여기에 없다.
const CONFIGURED = {
  vercel: ["project_id", "key", "value", "sensitive", "target"],
  staging: [
    "project_id",
    "key",
    "value",
    "sensitive",
    "custom_environment_ids",
  ],
};

function plan(root, changes, extra = {}) {
  const resources = [
    ...(root === "staging" ? [stagingEnvironment] : []),
    ...changes,
  ];
  return {
    format_version: "1.2",
    variables: { vercel_project_id: { value: PROJECT } },
    resource_changes: resources,
    output_changes: {},
    configuration: {
      root_module: {
        resources: resources.map((r) => ({
          address: `${r.type}.${r.name}`,
          expressions: Object.fromEntries(CONFIGURED[root].map((k) => [k, {}])),
        })),
      },
    },
    applyable: true,
    complete: true,
    errored: false,
    ...extra,
  };
}

function env(root, overrides = {}) {
  return {
    id: "env_1",
    project_id: PROJECT,
    key: "KAKAO_REST_API_KEY",
    value: null,
    value_wo_version: 1,
    sensitive: true,
    comment: "",
    target: root === "vercel" ? ["production"] : [],
    custom_environment_ids: root === "vercel" ? [] : [STAGING_ENV],
    ...overrides,
  };
}

const ENV = 'vercel_project_environment_variable.secret["KAKAO_REST_API_KEY"]';

function update(root, after = {}, before = {}, extra = {}) {
  return change(
    ENV,
    ["update"],
    env(root, before),
    env(root, { value_wo_version: 2, ...after }),
    extra,
  );
}

function assertBlocked(root, planJson, pattern) {
  const verdict = judge(root, planJson);
  assert.equal(verdict.status, "blocked", JSON.stringify(verdict));
  assert.ok(verdict.problems.length > 0);
  if (pattern) assert.match(verdict.problems.join("\n"), pattern);
}

test("바뀌는 것이 없으면 none", () => {
  const read = change("google_service_account.app", ["read"], null, {});
  read.mode = "data";
  const verdict = judge(
    "staging",
    plan("staging", [read], { applyable: false }),
  );
  assert.deepEqual(verdict, { status: "none", lines: [], problems: [] });
  assert.match(summary("staging", verdict), /바뀌는 것 없음/);
});

test("허용한 짝은 apply", () => {
  const cases = {
    vercel: [
      update("vercel"),
      change("google_apikeys_key.browser", ["update"], { a: 1 }, { a: 2 }),
      change("vercel_project.this", ["update"], { a: 1 }, { a: 2 }),
    ],
    staging: [
      update("staging"),
      change("google_apikeys_key.browser", ["update"], { a: 1 }, { a: 2 }),
    ],
  };
  for (const [root, changes] of Object.entries(cases))
    for (const c of changes) {
      const verdict = judge(root, plan(root, [c]));
      assert.equal(verdict.status, "apply", `${root} ${c.address}`);
      assert.equal(verdict.lines.length, 1);
    }
});

test("새 환경 변수: provider 가 정하는 빈 칸은 몰라도 된다", () => {
  for (const [root, unset] of [
    ["vercel", "custom_environment_ids"],
    ["staging", "target"],
  ]) {
    const after = env(root);
    delete after[unset];
    delete after.id;
    const created = change(ENV, ["create"], null, after, {
      after_unknown: { id: true, [unset]: true },
    });
    assert.equal(judge(root, plan(root, [created])).status, "apply", root);
  }
});

test("지우기·재생성·빼기·모르는 동작은 멈춘다", () => {
  for (const actions of [
    ["delete"],
    ["delete", "create"],
    ["create", "delete"],
    ["forget"],
    ["create", "forget"],
    ["read"],
    ["something-new"],
    [],
  ])
    for (const root of ["vercel", "staging"])
      assertBlocked(
        root,
        plan(root, [change(ENV, actions, env(root), env(root))]),
      );
});

test("가져오기와 주소 옮기기는 멈춘다", () => {
  assertBlocked(
    "vercel",
    plan("vercel", [
      change(ENV, ["no-op"], env("vercel"), env("vercel"), {
        importing: { id: "x" },
      }),
    ]),
    /가져오기/,
  );
  const moved = change(ENV, ["no-op"], env("vercel"), env("vercel"));
  moved.previous_address = "vercel_project_environment_variable.old";
  assertBlocked("vercel", plan("vercel", [moved]), /주소/);
});

test("끝나지 않았거나 모르는 모양의 plan 은 멈춘다", () => {
  const ok = [update("vercel")];
  for (const extra of [
    { errored: true },
    { complete: false },
    { deferred_changes: [{}] },
    { action_invocations: [{}] },
    { format_version: "2.0" },
    { resource_changes: undefined },
  ])
    assertBlocked("vercel", plan("vercel", ok, extra));
  // 바뀌는 것이 안 보이는데 Terraform 은 적용할 것이 있다고 한다.
  assertBlocked("vercel", plan("vercel", [], { applyable: true }));
});

test("운영자가 Cloud Shell 에서 적용할 자원은 그렇게 적고 멈춘다", () => {
  for (const [root, address] of [
    ["staging", "google_sql_user.staging"],
    ["staging", "vercel_custom_environment.other"],
    ["staging", "vercel_project_domain.staging"],
    ["staging", "google_project_iam_member.staging"],
    ["vercel", "vercel_custom_monitor.app_error"],
  ])
    assertBlocked(
      root,
      plan(root, [change(address, ["update"], { a: 1 }, { a: 2 })]),
      /Cloud Shell/,
    );
});

test("허용한 종류라도 만들기는 환경 변수만", () => {
  for (const [root, address] of [
    ["vercel", "vercel_project.this"],
    ["vercel", "google_apikeys_key.browser"],
    ["staging", "google_apikeys_key.staging_browser"],
  ])
    assertBlocked(root, plan(root, [change(address, ["create"], null, {})]));
});

test("시험 쪽 환경 변수는 이 프로젝트의 시험 환경만", () => {
  for (const after of [
    { target: ["production"] },
    { target: ["preview"] },
    { custom_environment_ids: [] },
    { custom_environment_ids: null },
    { custom_environment_ids: ["env_other"] },
    { custom_environment_ids: [STAGING_ENV, "env_other"] },
    { project_id: "prj_other" },
  ])
    assertBlocked("staging", plan("staging", [update("staging", after)]));
});

test("프로덕션 쪽 환경 변수는 이 프로젝트의 production 만", () => {
  for (const after of [
    { target: ["production", "preview"] },
    { target: ["preview"] },
    { target: [] },
    { custom_environment_ids: [STAGING_ENV] },
    { project_id: "prj_other" },
  ])
    assertBlocked("vercel", plan("vercel", [update("vercel", after)]));
});

test("아직 모르는 값이 프로젝트·환경에 걸리면 멈춘다", () => {
  for (const [root, unknown] of [
    ["vercel", { project_id: true }],
    ["vercel", { target: true }],
    ["vercel", { target: [true] }],
    ["staging", { project_id: true }],
    ["staging", { custom_environment_ids: true }],
    ["staging", { custom_environment_ids: [true] }],
    ["staging", { key: true }],
  ])
    assertBlocked(
      root,
      plan(root, [update(root, {}, {}, { after_unknown: unknown })]),
    );
  // 설정에 적은 칸이면 provider 가 정하는 빈 칸이 아니다.
  const planJson = plan("staging", [
    update("staging", {}, {}, { after_unknown: { target: true } }),
  ]);
  for (const r of planJson.configuration.root_module.resources)
    r.expressions.target = {};
  assertBlocked("staging", planJson);
  delete planJson.configuration;
  assertBlocked("staging", planJson);
});

test("시험 환경이나 프로젝트 ID 를 plan 에서 못 찾으면 멈춘다", () => {
  const noEnvironment = plan("staging", [update("staging")]);
  noEnvironment.resource_changes.shift();
  assertBlocked("staging", noEnvironment);
  assertBlocked(
    "vercel",
    plan("vercel", [update("vercel", { project_id: undefined })], {
      variables: {},
    }),
  );
});

test("비밀을 읽을 수 있는 값으로 바꾸면 멈춘다", () => {
  assertBlocked(
    "vercel",
    plan("vercel", [
      update("vercel", { sensitive: false, value_wo_version: null }),
    ]),
    /비밀/,
  );
  assertBlocked(
    "vercel",
    plan("vercel", [
      update("vercel", { sensitive: false }, { sensitive: false }),
    ]),
    /비밀/,
  );
});

test("요약은 정해진 모양이고 값을 담지 않는다", () => {
  const secret = update("vercel");
  const open = change(
    'vercel_project_environment_variable.public["NEXT_PUBLIC_X"]',
    ["update"],
    env("vercel", {
      key: "NEXT_PUBLIC_X",
      value: "old-value",
      value_wo_version: null,
      sensitive: false,
    }),
    env("vercel", {
      key: "NEXT_PUBLIC_X",
      value: "new-value",
      value_wo_version: null,
      sensitive: false,
      comment: "설명",
    }),
  );
  const one = summary("vercel", judge("vercel", plan("vercel", [secret])));
  assert.equal(
    one,
    [
      "프로덕션 Vercel 설정 — 바뀌는 것 1개",
      "",
      "- 고침: 프로덕션 환경 변수 KAKAO_REST_API_KEY (비밀, 새 판을 보냄)",
      "",
      "지우는 것 없음",
      "",
    ].join("\n"),
  );
  const two = summary(
    "vercel",
    judge("vercel", plan("vercel", [secret, open])),
  );
  assert.match(two, /바뀌는 것 2개/);
  assert.match(
    two,
    /- 고침: 프로덕션 환경 변수 NEXT_PUBLIC_X \(바뀌는 칸: comment, value\)/,
  );
  for (const value of ["old-value", "new-value", PROJECT, "설명"])
    assert.ok(!two.includes(value), value);
});

test("프로젝트에 딸린 환경 변수 목록은 멈춘다", () => {
  const vars = [{ key: "A", target: ["production"], value: "x" }];
  for (const [before, after, extra] of [
    [vars, [], {}],
    [null, vars, {}],
    [null, null, { after_unknown: { environment: true } }],
  ])
    assertBlocked(
      "vercel",
      plan("vercel", [
        change(
          "vercel_project.this",
          ["update"],
          { name: "a", environment: before },
          { name: "b", environment: after },
          extra,
        ),
      ]),
      /환경 변수 목록/,
    );
});

test("칸을 비우는 고치기는 그렇게 적는다", () => {
  for (const [before, empty] of [
    [{ repo: "a/b" }, null],
    ["x", ""],
    [["x"], []],
  ]) {
    const text = summary(
      "vercel",
      judge(
        "vercel",
        plan("vercel", [
          change(
            "vercel_project.this",
            ["update"],
            { git_repository: before },
            { git_repository: empty },
          ),
        ]),
      ),
    );
    assert.match(text, /바뀌는 칸: git_repository\(비움\)/);
    assert.doesNotMatch(text, /지우는 것 없음/);
  }
});

test("설정에 적지 않아 provider 가 정하는 칸은 바뀜으로 적지 않는다", () => {
  const after = env("vercel", { value_wo_version: 2 });
  delete after.comment;
  delete after.custom_environment_ids;
  const changed = change(ENV, ["update"], env("vercel"), after, {
    after_unknown: { comment: true, custom_environment_ids: true },
  });
  const text = summary("vercel", judge("vercel", plan("vercel", [changed])));
  assert.match(text, /KAKAO_REST_API_KEY \(비밀, 새 판을 보냄\)\n/);
  assert.match(text, /지우는 것 없음/);
  // 설정에 적은 칸이면 모르는 값도 적는다.
  const written = plan("vercel", [changed]);
  written.configuration.root_module.resources[0].expressions.comment = {};
  assert.match(
    summary("vercel", judge("vercel", written)),
    /바뀌는 칸: comment/,
  );
});

test("멈춘 plan 의 요약은 지우는 것과 이유를 적는다", () => {
  const text = summary(
    "vercel",
    judge(
      "vercel",
      plan("vercel", [change(ENV, ["delete"], env("vercel"), null)]),
    ),
  );
  assert.match(text, /- 지움: 프로덕션 환경 변수 KAKAO_REST_API_KEY/);
  assert.match(text, /멈춤/);
  assert.doesNotMatch(text, /지우는 것 없음/);
});

test("이름에 든 마크다운은 무력하게 나온다", () => {
  const key = "A`B\n# 제목 <img src=x> [l](http://x) @someone";
  const text = summary(
    "vercel",
    judge("vercel", plan("vercel", [update("vercel", { key }, { key })])),
  );
  assert.equal(text.split("\n").length, 6);
  assert.doesNotMatch(text, /[`<>@]|\n#|\]\(/);
});

test("출력 값만 바뀌면 apply 이고 그렇게 적는다", () => {
  const verdict = judge(
    "staging",
    plan("staging", [], {
      output_changes: { a: { actions: ["update"] }, b: { actions: ["no-op"] } },
    }),
  );
  assert.equal(verdict.status, "apply");
  assert.match(summary("staging", verdict), /출력 값만 바뀜: a/);
});

test("모르는 루트는 던진다", () => {
  assert.throws(() => judge("github", plan("vercel", [])));
});

const TFVARS = `# 설명 "주석-값은-무시"
project_id        = "my-db-project"
vercel_team_id    = "team_abcdefgh" # 뒤 주석
vercel_project_name = "trip-planner"
kakao_js_key = "kakaokakao"
short = "ab"
secrets_version   = 1
`;

test("maskValues: 값 파일의 값만 꺼낸다", () => {
  assert.deepEqual(maskValues(TFVARS), [
    "my-db-project",
    "team_abcdefgh",
    "kakaokakao",
  ]);
});

test("redact: 이름·이메일·번호·ID·긴 토큰을 가린다", () => {
  const text = redact(
    "my-db-project a.b@x.iam.gserviceaccount.com me@example.com 123456789012 prj_zzz9 team_yyy8 env_xxx7 eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1Njc4OTAifQ.abc trip-planner",
    maskValues(TFVARS),
  );
  assert.doesNotMatch(text, /my-db-project|@|123456789012|zzz9|yyy8|xxx7|eyJ/);
  assert.match(text, /trip-planner/);
  // 상태 잠금 오류의 Who 줄: Cloud Shell 사용자 이름이 이메일 앞부분이다.
  const lock = redact(
    "  Who:       first_last@cs-abc-default\n  Version: 1",
    [],
  );
  assert.equal(lock, "  Who:       ***\n  Version: 1");
});

test("errorSummary: 오류 덩어리만 남긴다", () => {
  const plain = `data.x: Reading...
data.x: Read complete [id=projects/my-db-project]

Error: Reference to undeclared input variable

  on bad.tf line 2, in resource "x" "bad":
   2:   input = var.nope

An input variable in my-db-project.
`;
  const boxed = `x: Refreshing state... [id=secret-id]
╷
│ Warning: 오래된 칸
│
│ 경고 내용
╵
╷
│ Error: 권한이 없습니다
│
│   with vercel_project.this,
╵
뒤에 붙은 줄
`;
  const one = errorSummary(plain, maskValues(TFVARS));
  assert.match(one, /^Error: Reference/);
  assert.match(one, /An input variable/);
  assert.doesNotMatch(one, /Reading|my-db-project/);
  const two = errorSummary(boxed, []);
  assert.match(two, /^Error: 권한이 없습니다/);
  assert.match(two, /with vercel_project\.this/);
  assert.doesNotMatch(two, /secret-id|경고|뒤에 붙은 줄|│/);
  assert.match(
    errorSummary("아무 말 my-db-project", []),
    /오류 문구를 찾지 못/,
  );
  assert.doesNotMatch(errorSummary("아무 말", []), /아무 말/);
});

test("명령줄: judge 는 요약·상태를 쓰고, 멈추면 종료 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "terraform-plan-"));
  const run = (planJson) => {
    const files = {
      plan: join(dir, "p"),
      out: join(dir, "o"),
      sum: join(dir, "s"),
    };
    writeFileSync(files.plan, JSON.stringify(planJson));
    writeFileSync(files.out, "");
    writeFileSync(files.sum, "");
    const { status } = spawnSync(
      process.execPath,
      [SCRIPT, "judge", "vercel", files.plan],
      {
        env: { GITHUB_OUTPUT: files.out, GITHUB_STEP_SUMMARY: files.sum },
        encoding: "utf8",
      },
    );
    return [
      status,
      readFileSync(files.out, "utf8"),
      readFileSync(files.sum, "utf8"),
    ];
  };
  const [ok, output, text] = run(plan("vercel", [update("vercel")]));
  assert.equal(ok, 0);
  assert.equal(output, "status=apply\n");
  assert.match(text, /KAKAO_REST_API_KEY/);
  const [failed, blockedOutput] = run(plan("vercel", [], { errored: true }));
  assert.equal(failed, 1);
  assert.equal(blockedOutput, "status=blocked\n");
});

test("명령줄: mask 와 error", () => {
  const dir = mkdtempSync(join(tmpdir(), "terraform-plan-"));
  const vars = join(dir, "v");
  const log = join(dir, "l");
  writeFileSync(vars, TFVARS);
  writeFileSync(log, "Error: my-db-project 없음\n");
  const cli = (...args) =>
    execFileSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  assert.equal(
    cli("mask", vars),
    "::add-mask::my-db-project\n::add-mask::team_abcdefgh\n::add-mask::kakaokakao\n",
  );
  assert.equal(cli("error", log, vars), "Error: *** 없음\n");
  const bucketLog = join(dir, "b");
  writeFileSync(bucketLog, "Error: gs://my-state-bucket/x 없음\n");
  assert.equal(
    execFileSync(process.execPath, [SCRIPT, "error", bucketLog, vars], {
      encoding: "utf8",
      env: { ...process.env, BUCKET: "my-state-bucket" },
    }),
    "Error: gs://***/x 없음\n",
  );
  // 값 파일을 받기 전에 실패했을 때도 오류는 보인다.
  assert.equal(
    cli("error", log, join(dir, "none")),
    "Error: my-db-project 없음\n",
  );
});

// 별도 프로세스에서만 실행. 실제 OIDC·GCS 호출 없이 응답 뒤 작업의 경계를 확인한다.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { IdentityPoolClient } = require("google-auth-library");

test("접속 기록은 응답 뒤 한 번 전송하며 실패하면 다시 시도하고 탈퇴 기록 실패는 호출자에게 전달한다", async (t) => {
  Object.assign(process.env, {
    VERCEL_ENV: "production",
    MEMBER_ACCESS_BUCKET: "fixture",
    GCP_WIF_AUDIENCE:
      "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/p/providers/v",
    GCP_SERVICE_ACCOUNT_EMAIL: "fixture@example.invalid",
  });
  const jobs = [];
  const uploads = [];
  const logs = [];
  let fail = true;
  t.mock.method(console, "error", (...args) => logs.push(args));
  t.mock.method(require("next/server"), "after", (job) => jobs.push(job));
  const warm = t.mock.method(
    IdentityPoolClient.prototype,
    "getAccessToken",
    async () => ({ token: "fixture" }),
  );
  t.mock.method(IdentityPoolClient.prototype, "request", async (opts) => {
    assert.equal(opts.params.ifGenerationMatch, "0");
    uploads.push(JSON.parse(opts.data));
    if (fail) throw new Error("fixture unavailable");
    return {};
  });
  const {
    scheduleAccessRecord,
    recordWithdrawal,
  } = require("../src/lib/member-access.ts");
  const at = new Date("2026-12-30T00:00:00Z");
  const access = () => scheduleAccessRecord("fixture-user", "192.0.2.2", at);
  for (let i = 0; i < 512; i++) access();
  assert.equal(warm.mock.callCount(), 1);
  assert.equal(uploads.length, 0);
  assert.equal(jobs.length, 1);
  await jobs.shift()();
  assert.equal(uploads.length, 1);
  await assert.rejects(
    recordWithdrawal("fixture-user", "test@example.invalid", at),
    /업로드 실패/,
  );
  fail = false;
  access();
  assert.equal(jobs.length, 1);
  await jobs.shift()();
  access();
  assert.equal(jobs.length, 0);
  await recordWithdrawal("fixture-user", "test@example.invalid", at);
  assert.equal(uploads.length, 4);
  assert.deepEqual(uploads[2], {
    type: "access",
    userId: "fixture-user",
    ip: "192.0.2.2",
    at: at.toISOString(),
  });
  assert.deepEqual(uploads[3], {
    type: "withdrawn",
    userId: "fixture-user",
    email: "test@example.invalid",
    at: at.toISOString(),
  });
  assert.ok(logs.length >= 2);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isStaging,
  STAGING_ACCOUNTS,
  stagingAccount,
  stagingLoginEnabled,
} from "./staging.ts";

test("isStaging only for preview + staging target", () => {
  assert.equal(
    isStaging({ VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging" }),
    true,
  );
  for (const env of [
    { VERCEL_ENV: "production", VERCEL_TARGET_ENV: "staging" },
    { VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview" },
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "development", VERCEL_TARGET_ENV: "staging" },
    { VERCEL_TARGET_ENV: "staging" },
    {},
  ])
    assert.equal(isStaging(env), false, JSON.stringify(env));
});

const OK = {
  VERCEL_ENV: "preview",
  VERCEL_TARGET_ENV: "staging",
  STAGING_LOGIN_PASSWORD: "x".repeat(32),
  CLOUD_SQL_DATABASE: "trip_planner_staging",
  DB_CONNECTION: "cloudsql",
};

test("stagingLoginEnabled needs every condition", () => {
  assert.equal(stagingLoginEnabled(OK), true);
  assert.equal(stagingLoginEnabled({ ...OK, VERCEL_ENV: "production" }), false);
  assert.equal(
    stagingLoginEnabled({ ...OK, STAGING_LOGIN_PASSWORD: "x".repeat(31) }),
    false,
  );
  assert.equal(
    stagingLoginEnabled({ ...OK, STAGING_LOGIN_PASSWORD: undefined }),
    false,
  );
  // 마이그레이션의 시험 서버 판정(resolveMigrationTarget)과 같이 Cloud SQL 연결이어야 한다.
  for (const conn of ["url", "", undefined])
    assert.equal(
      stagingLoginEnabled({ ...OK, DB_CONNECTION: conn }),
      false,
      String(conn),
    );
  for (const db of [
    "trip_planner",
    "trip_planner_staging_x",
    "_staging_",
    "",
    undefined,
  ])
    assert.equal(
      stagingLoginEnabled({ ...OK, CLOUD_SQL_DATABASE: db }),
      false,
      String(db),
    );
});

test("stagingAccount maps a/b only", () => {
  assert.equal(stagingAccount("a")?.id, "staging-test-a");
  assert.equal(stagingAccount("b")?.email, "staging-b@example.invalid");
  for (const k of ["c", "A", "", null, undefined, 1, "staging-test-a"])
    assert.equal(stagingAccount(k), null);
  assert.ok(STAGING_ACCOUNTS.every((a) => a.id.startsWith("staging-test-")));
});

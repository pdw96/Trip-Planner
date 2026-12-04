import assert from "node:assert/strict";
import { test } from "node:test";
import { withdrawalRecordPlan } from "./member-access-gate.ts";

const CONFIG = {
  bucket: "bkt-x",
  audience: "//iam.googleapis.com/aud",
  serviceAccount: "sa@proj.iam.gserviceaccount.com",
};

test("withdrawalRecordPlan: 시행 전이면 설정과 상관없이 건너뛴다", () => {
  assert.equal(withdrawalRecordPlan(false, CONFIG), "skip");
  assert.equal(withdrawalRecordPlan(false, "misconfigured"), "skip");
  assert.equal(withdrawalRecordPlan(false, null), "skip");
});

test("withdrawalRecordPlan: 프로덕션이 아니면(null) 건너뛴다", () => {
  assert.equal(withdrawalRecordPlan(true, null), "skip");
});

test("withdrawalRecordPlan: 시행 중 프로덕션에 설정이 빠졌으면 실패", () => {
  assert.equal(withdrawalRecordPlan(true, "misconfigured"), "fail");
});

test("withdrawalRecordPlan: 시행 중 프로덕션에 설정이 있으면 쓴다", () => {
  assert.equal(withdrawalRecordPlan(true, CONFIG), "write");
});

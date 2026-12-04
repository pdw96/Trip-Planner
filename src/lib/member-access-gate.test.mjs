import assert from "node:assert/strict";
import { test } from "node:test";
import {
  withdrawalRecordPlan,
  withdrawThenDelete,
} from "./member-access-gate.ts";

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

test("withdrawThenDelete: 탈퇴 기록이 실패하면 회원 행을 지우지 않고 그 오류를 돌려준다 (설계 §5.6)", async () => {
  const failure = new Error("put failed");
  let removed = 0;
  await assert.rejects(
    withdrawThenDelete({
      record: async () => {
        throw failure;
      },
      remove: async () => {
        removed++;
        return true;
      },
    }),
    (error) => error === failure,
  );
  assert.equal(removed, 0);
});

test("withdrawThenDelete: 기록이 끝난 뒤에 지운다", async () => {
  const order = [];
  let finishRecord;
  const recording = new Promise((resolve) => {
    finishRecord = resolve;
  });
  const done = withdrawThenDelete({
    record: async () => {
      order.push("record:start");
      await recording;
      order.push("record:end");
    },
    remove: async () => {
      order.push("remove");
      return true;
    },
  });
  // 기록이 끝나기 전에는 지우지 않는다.
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(order, ["record:start"]);
  finishRecord();
  assert.equal(await done, true);
  assert.deepEqual(order, ["record:start", "record:end", "remove"]);
});

test("withdrawThenDelete: 지우기가 실패하면 그 오류를 돌려준다", async () => {
  const failure = new Error("delete failed");
  await assert.rejects(
    withdrawThenDelete({
      record: async () => {},
      remove: async () => {
        throw failure;
      },
    }),
    (error) => error === failure,
  );
});

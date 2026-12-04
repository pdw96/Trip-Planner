import assert from "node:assert/strict";
import { test } from "node:test";
import { LoggableError } from "./log-scrub.ts";
import {
  memberAccessStoreConfig,
  putRecord,
  UPLOAD_TIMEOUT_MS,
} from "./member-access-store.ts";

const CONFIG = {
  bucket: "bkt-x",
  audience: "//iam.googleapis.com/aud",
  serviceAccount: "sa@proj.iam.gserviceaccount.com",
};

test("putRecord posts media upload with generation precondition", async () => {
  const calls = [];
  await putRecord(CONFIG, "access/2026/12/04/01/id.json", '{"a":1}', {
    request: async (opts) => {
      calls.push(opts);
      return {};
    },
  });
  assert.deepEqual(calls, [
    {
      url: "https://storage.googleapis.com/upload/storage/v1/b/bkt-x/o",
      method: "POST",
      params: {
        uploadType: "media",
        name: "access/2026/12/04/01/id.json",
        ifGenerationMatch: "0",
      },
      data: '{"a":1}',
      headers: { "Content-Type": "application/json" },
      timeout: 10_000,
    },
  ]);
});

test("putRecord: 업로드 요청에 10초 timeout 을 건다", async () => {
  let seen;
  await putRecord(CONFIG, "obj.json", "{}", {
    request: async (opts) => {
      seen = opts.timeout;
    },
  });
  assert.equal(seen, UPLOAD_TIMEOUT_MS);
  assert.equal(UPLOAD_TIMEOUT_MS, 10_000);
});

test("putRecord: 토큰 교환을 포함한 요청이 끝나지 않으면 전체 상한에서 LoggableError 로 실패한다", async () => {
  await assert.rejects(
    putRecord(CONFIG, "obj.json", "{}", {
      request: () => new Promise(() => {}),
      deadlineMs: 20,
    }),
    (e) => {
      assert.ok(e instanceof LoggableError);
      assert.equal(e.message, "[member-access] 업로드 실패");
      return true;
    },
  );
});

test("putRecord: waitFor 가 끝나지 않아도 전체 상한에서 LoggableError 로 실패하고 업로드는 보내지 않는다", async () => {
  let called = false;
  await assert.rejects(
    putRecord(CONFIG, "access/x.json", "{}", {
      request: async () => {
        called = true;
        return {};
      },
      waitFor: new Promise(() => {}),
      deadlineMs: 20,
    }),
    (error) =>
      error instanceof LoggableError &&
      error.message === "[member-access] 업로드 실패",
  );
  assert.equal(called, false);
});

test("putRecord: waitFor 가 거부돼도 업로드는 진행한다", async () => {
  let called = false;
  await putRecord(CONFIG, "access/x.json", "{}", {
    request: async () => {
      called = true;
      return {};
    },
    waitFor: Promise.reject(new Error("sts")),
  });
  assert.equal(called, true);
});

test("putRecord failure is a LoggableError without the original message", async () => {
  await assert.rejects(
    putRecord(CONFIG, "obj/secret-name.json", "{}", {
      request: async () => {
        throw new Error("boom https://x bkt-x secret-name user@example.com");
      },
    }),
    (e) => {
      assert.ok(e instanceof LoggableError);
      assert.equal(e.message, "[member-access] 업로드 실패");
      assert.ok(!e.message.includes("boom"));
      return true;
    },
  );
});

test("memberAccessStoreConfig", () => {
  assert.equal(memberAccessStoreConfig({}), null);
  assert.equal(memberAccessStoreConfig({ VERCEL_ENV: "preview" }), null);
  assert.equal(
    memberAccessStoreConfig({
      VERCEL_ENV: "production",
      MEMBER_ACCESS_BUCKET: "b",
      GCP_WIF_AUDIENCE: "a",
    }),
    "misconfigured",
  );
  assert.deepEqual(
    memberAccessStoreConfig({
      VERCEL_ENV: "production",
      MEMBER_ACCESS_BUCKET: "b",
      GCP_WIF_AUDIENCE: "a",
      GCP_SERVICE_ACCOUNT_EMAIL: "s",
    }),
    { bucket: "b", audience: "a", serviceAccount: "s" },
  );
});

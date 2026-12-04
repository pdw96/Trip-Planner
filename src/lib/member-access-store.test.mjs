import assert from "node:assert/strict";
import { test } from "node:test";
import { LoggableError } from "./log-scrub.ts";
import { memberAccessStoreConfig, putRecord } from "./member-access-store.ts";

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
    },
  ]);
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

import assert from "node:assert/strict";
import { test } from "node:test";
import { IdentityPoolClient } from "google-auth-library";
import { gcpAuthClient } from "./gcp-auth.ts";

const AUDIENCE =
  "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/p/providers/v";
const OPTS = {
  audience: AUDIENCE,
  serviceAccount: "app-sa@proj-x.iam.gserviceaccount.com",
};

test("gcpAuthClient 는 만들 때 경고를 남기지 않는다(#343)", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  gcpAuthClient(OPTS, async () => "oidc");
  gcpAuthClient({ ...OPTS, scopes: ["scope-x"] }, async () => "oidc");
  assert.equal(warn.mock.callCount(), 0);
});

test("gcpAuthClient 는 받은 audience 로 토큰을 구하는 Workload Identity 클라이언트를 만든다", async () => {
  const asked = [];
  const client = gcpAuthClient(OPTS, async (audience) => {
    asked.push(audience);
    return "oidc";
  });
  assert.ok(client instanceof IdentityPoolClient);
  assert.equal(await client.retrieveSubjectToken(), "oidc");
  assert.deepEqual(asked, [AUDIENCE]);
});

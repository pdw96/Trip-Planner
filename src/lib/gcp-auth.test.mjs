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

test("한 시간 만료 전후의 동시 인증 요청 512건은 토큰 교환을 공유한다", async (t) => {
  const hour = 3_600_000;
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
  let oidc = 0;
  const client = gcpAuthClient(OPTS, async () => `fixture-${++oidc}`);
  const exchange = t.mock.method(
    client.stsCredential,
    "exchangeToken",
    async ({ subjectToken, audience }) => {
      assert.equal(audience, AUDIENCE);
      return { access_token: subjectToken };
    },
  );
  const iam = t.mock.method(
    client.transporter,
    "request",
    async ({ headers }) => ({
      data: {
        accessToken: headers.authorization,
        expireTime: new Date(Date.now() + hour).toISOString(),
      },
    }),
  );
  async function burst(generation) {
    const responses = await Promise.all(
      Array.from({ length: 512 }, () => client.getAccessToken()),
    );
    assert.ok(
      responses.every((r) => r.token === `Bearer fixture-${generation}`),
    );
    assert.equal(oidc, generation);
    assert.equal(exchange.mock.callCount(), generation);
    assert.equal(iam.mock.callCount(), generation);
  }
  await burst(1);
  t.mock.timers.tick(hour / 2);
  await burst(1);
  t.mock.timers.tick(hour / 2 + 1);
  await burst(2);
});

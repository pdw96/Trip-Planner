// check-security.sh가 만든 DB 전용. 실제 앱 Route Handler에 HTTP 요청을 보내고 Google만 모의한다.
const assert = require("node:assert/strict");
const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { test } = require("node:test");
const { generateKeyPair, exportJWK, SignJWT } = require("jose");
const { resolveMigrationTarget } = require("../src/lib/db-target.ts");

const target = resolveMigrationTarget(process.env, "dev");
const url = new URL(target.connection.url);
assert.equal(url.host, `127.0.0.1:${process.argv[2] ?? "55439"}`);
assert.equal(url.username, "fixture");
assert.equal(url.pathname, "/postgres");
assert.equal(url.search, "");
assert.equal(process.env.DB_CONNECTION, "url");
const origin = "http://127.0.0.1:35431";
process.env.BETTER_AUTH_URL = origin;
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
process.env.GOOGLE_CLIENT_ID = "fixture-client";
process.env.GOOGLE_CLIENT_SECRET = "fixture-secret";

test("Google 로그인·취소·세션·로그아웃 HTTP 연동", async (t) => {
  const email = `${randomUUID()}@example.invalid`;
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "fixture", alg: "RS256" };
  const token = await new SignJWT({
    email,
    email_verified: true,
    name: "Fixture",
  })
    .setProtectedHeader({ alg: "RS256", kid: "fixture" })
    .setIssuer("https://accounts.google.com")
    .setSubject(randomUUID())
    .setAudience("fixture-client")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  let challenge;
  let exchanges = 0;
  const outbound = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const request = new Request(input, init);
    outbound.push(request.url);
    if (request.url === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [jwk] });
    }
    assert.equal(request.url, "https://oauth2.googleapis.com/token");
    assert.equal(request.method, "POST");
    const form = new URLSearchParams(await request.text());
    assert.equal(form.get("grant_type"), "authorization_code");
    assert.equal(
      form.get("redirect_uri"),
      `${origin}/api/auth/callback/google`,
    );
    assert.equal(
      createHash("sha256")
        .update(form.get("code_verifier"))
        .digest("base64url"),
      challenge,
    );
    exchanges++;
    if (form.get("code") === "fixture-expired-code") {
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    assert.equal(form.get("code"), "fixture-code");
    return Response.json({
      access_token: "fixture-access",
      id_token: token,
      token_type: "Bearer",
      expires_in: 300,
    });
  });
  const { GET, POST } = require("../src/app/api/auth/[...all]/route.ts");
  const { db } = require("../src/db/index.ts");
  t.after(() => db.$client.end());
  const cookies = new Map();
  async function call(path, body) {
    const headers = new Headers({
      origin,
      "user-agent": "OAuth fixture browser",
      "x-forwarded-for": "192.0.2.1",
    });
    headers.set(
      "cookie",
      [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
    );
    if (body) headers.set("content-type", "application/json");
    const request = new Request(`${origin}/api/auth/${path}`, {
      method: body ? "POST" : "GET",
      headers,
      body: body && JSON.stringify(body),
    });
    const response = body ? await POST(request) : await GET(request);
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0];
      const split = pair.indexOf("=");
      const name = pair.slice(0, split);
      const value = pair.slice(split + 1);
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    return response;
  }
  async function begin() {
    const res = await call("sign-in/social", {
      provider: "google",
      callbackURL: `${origin}/trips`,
      errorCallbackURL: `${origin}/`,
    });
    assert.equal(res.status, 200);
    const authorize = new URL((await res.json()).url);
    assert.equal(authorize.origin, "https://accounts.google.com");
    assert.equal(authorize.searchParams.get("client_id"), "fixture-client");
    assert.equal(
      authorize.searchParams.get("redirect_uri"),
      `${origin}/api/auth/callback/google`,
    );
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    challenge = authorize.searchParams.get("code_challenge");
    const state = authorize.searchParams.get("state");
    assert.ok(state && challenge);
    return state;
  }
  async function session() {
    const res = await call("get-session");
    assert.equal(res.status, 200);
    return res.json();
  }
  assert.equal(await session(), null);
  const canceled = await call(
    `callback/google?${new URLSearchParams({ error: "access_denied", state: await begin() })}`,
  );
  assert.equal(canceled.status, 302);
  const errorUrl = new URL(canceled.headers.get("location"));
  assert.equal(errorUrl.origin, origin);
  assert.equal(errorUrl.searchParams.get("error"), "access_denied");
  assert.equal(await session(), null);
  assert.equal(outbound.length, 0);
  const refused = await call(
    `callback/google?${new URLSearchParams({ code: "fixture-expired-code", state: await begin() })}`,
  );
  assert.equal(refused.status, 302);
  const refusedUrl = new URL(refused.headers.get("location"));
  assert.equal(refusedUrl.origin, origin);
  assert.equal(refusedUrl.searchParams.get("error"), "invalid_code");
  assert.equal(await session(), null);
  assert.equal(exchanges, 1);
  const signedIn = await call(
    `callback/google?${new URLSearchParams({ code: "fixture-code", state: await begin() })}`,
  );
  assert.equal(signedIn.status, 302);
  assert.equal(signedIn.headers.get("location"), `${origin}/trips`);
  assert.equal(exchanges, 2);
  // 세션과 회원을 같은 스냅숏에서 읽고, 다음 요청에는 회원 변경을 즉시 반영한다.
  // SQL과 토큰은 남기지 않고 실제 인증 조회 횟수만 센다.
  const pool = db.$client;
  const originalQuery = pool.query;
  let reads = 0;
  const spy = t.mock.method(pool, "query", function (...args) {
    const sql = args[0]?.text ?? args[0];
    if (/from "(session|user)"/i.test(sql)) reads++;
    return originalQuery.apply(this, args);
  });
  const { user, session: current } = await session();
  spy.mock.restore();
  assert.equal(reads, 1);
  assert.equal(current.userId, user.id);
  assert.ok(Date.parse(current.expiresAt) > Date.now());
  await pool.query('UPDATE "user" SET name=$1 WHERE id=$2', [
    "Renamed fixture",
    user.id,
  ]);
  assert.equal((await session()).user.name, "Renamed fixture");
  assert.equal(user.email, email);
  assert.equal(user.emailVerified, true);
  const sessions = () =>
    db.$client.query(
      "SELECT ip_address, user_agent FROM session WHERE user_id=$1",
      [user.id],
    );
  assert.deepEqual((await sessions()).rows, [
    { ip_address: null, user_agent: null },
  ]);
  assert.equal((await call("sign-out", {})).status, 200);
  assert.equal(await session(), null);
  assert.equal((await sessions()).rowCount, 0);
  const again = await call(
    `callback/google?${new URLSearchParams({ code: "fixture-code", state: await begin() })}`,
  );
  assert.equal(again.status, 302);
  assert.equal((await session()).user.id, user.id);
  assert.equal(
    (
      await db.$client.query("SELECT id FROM account WHERE user_id=$1", [
        user.id,
      ])
    ).rowCount,
    1,
  );
  assert.equal((await call("sign-out", {})).status, 200);
  assert.equal((await sessions()).rowCount, 0);
});

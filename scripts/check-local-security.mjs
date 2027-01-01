// npm run build 후 로컬 전용 시험 서버를 띄우고 node scripts/check-local-security.mjs [포트] 로 확인한다.
// 리디렉션을 따라가지 않고 쿠키나 실제 여행 정보를 보내지 않는다.
import assert from "node:assert/strict";
import config from "../next.config.ts";

const port = Number(process.argv[2] ?? 3000);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const base = new URL(`http://127.0.0.1:${port}`);
const headers = (await config.headers()).find(
  (rule) => rule.source === "/:path*",
)?.headers;
assert.ok(headers?.length);

async function check(path, status, method = "GET") {
  const res = await fetch(new URL(path, base), {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(res.status, status, path);
  for (const { key, value } of headers) {
    const actual = res.headers.get(key);
    if (
      key === "Content-Security-Policy" &&
      process.env.TRIP_CSP_MODE === "enforce" &&
      actual?.includes("script-src")
    ) {
      assert.ok(actual.startsWith(`${value}; `));
    } else assert.equal(actual, value, `${path} ${key}`);
  }
  if (status === 401) {
    assert.match(res.headers.get("cache-control") ?? "", /\bno-store\b/);
    const body = await res.json();
    assert.ok(body?.ok === false && Object.keys(body).length === 1);
  } else if (path === "/invite") {
    assert.ok(
      (await res.text()).includes('name="referrer" content="no-referrer"'),
    );
  } else {
    await res.body?.cancel();
  }
  console.log(method, path, status);
}

await check("/", 200);
await check("/invite", 200);
await check("/favicon.ico", 200);
await check("/trips", 307);
await check("/local-test-missing", 404);
const trip = "/trips/00000000-0000-4000-8000-000000000001";
await check(`${trip}/day-route`, 401);
await check(`${trip}/naver-places`, 401);
await check(`${trip}/kakao-places`, 401, "POST");
for (const path of ["/api/internal/purge", "/api/internal/stats"]) {
  await check(path, 404);
  await check(path, 404, "OPTIONS");
}

const seen = new Set();
for (const path of [
  "/",
  "/invite",
  "/privacy",
  "/privacy/2026-12-23",
  "/trips/new",
  "/trips/00000000-0000-4000-8000-000000000001",
  "/trips/00000000-0000-4000-8000-000000000001/edit",
  "/account",
]) {
  for (let i = 0; i < 2; i++) {
    const res = await fetch(new URL(path, base), { redirect: "manual" });
    const header = res.headers.get(
      process.env.TRIP_CSP_MODE === "enforce"
        ? "content-security-policy"
        : "content-security-policy-report-only",
    );
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    assert.ok(header?.includes("connect-src ") && header.includes("img-src "));
    assert.match(header, /'strict-dynamic'/);
    for (const rule of [
      "frame-ancestors 'none'",
      "form-action 'self'",
      "object-src 'none'",
      "base-uri 'none'",
    ])
      assert.ok(header.includes(rule));
    const nonce = header.match(/'nonce-([^']+)'/)[1];
    assert.ok(!seen.has(nonce));
    seen.add(nonce);
    const scripts = (await res.text()).match(/<script\b[^>]*>/gi) ?? [];
    const matched = scripts.filter((tag) =>
      tag.includes(`nonce="${nonce}"`),
    ).length;

    assert.equal(res.status, 200);
    assert.ok(scripts.length && matched === scripts.length);
  }
}
console.log("화면 8개 요청별 nonce와 캐시 검사 통과");

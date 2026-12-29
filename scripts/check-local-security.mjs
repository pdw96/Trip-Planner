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
    assert.equal(res.headers.get(key), value, `${path} ${key}`);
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

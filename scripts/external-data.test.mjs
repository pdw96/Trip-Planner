import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { after, test } from "node:test";
import { register } from "tsx/cjs/api";

const hooks = registerHooks({
  resolve(specifier, context, resolve) {
    if (specifier === "server-only") {
      return resolve(specifier, {
        ...context,
        conditions: [...context.conditions, "react-server"],
      });
    }
    return resolve(specifier, context);
  },
});
const unregister = register();
const require = createRequire(import.meta.url);
const cache = require("next/cache");
const { getEcbRate } = require("../src/lib/fx-api.ts");
const { getHolidays } = require("../src/lib/holidays-api.ts");
after(() => {
  unregister();
  hooks.deregister();
});

// Next가 빌드 때 만드는 저장소 대신 래퍼가 요청하는 캐시 수명과 각 fetch를 확인한다.
function mockCalls(t, reply) {
  const profiles = [];
  const requests = [];
  const warnings = [];
  t.mock.method(cache, "cacheLife", (profile) => profiles.push(profile));
  t.mock.method(console, "warn", (message) => warnings.push(message));
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    requests.push({ url, signal: options.signal });
    return reply(url);
  });
  return { profiles, requests, warnings };
}

test("환율은 max 수명을 요청하고 주말 조회 시 실제 환율 날짜를 돌려준다", async (t) => {
  const { profiles, requests } = mockCalls(t, () =>
    Response.json({ date: "2026-12-18", rates: { KRW: 1555.25 } }),
  );
  assert.deepEqual(await getEcbRate("2026-12-20", "EUR", "KRW"), {
    rate: "1555.25",
    rateDate: "2026-12-18",
  });
  assert.deepEqual(profiles, ["max"]);
  assert.equal(
    requests[0].url.href,
    "https://api.frankfurter.dev/v1/2026-12-20?base=EUR&symbols=KRW",
  );
  assert.ok(requests[0].signal instanceof AbortSignal);
});

test("환율 HTTP·형식·통신 실패는 null이고 다음 호출에서 회복한다", async (t) => {
  const replies = [
    new Response(null, { status: 503 }),
    Response.json({ rates: {} }),
    new TypeError("fetch failed"),
    Response.json({ date: "2026-12-18", rates: { KRW: 1 } }),
  ];
  mockCalls(t, () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const read = () => getEcbRate("2026-12-18", "EUR", "KRW");
  for (let i = 0; i < 3; i++) assert.equal(await read(), null);
  assert.deepEqual(await read(), { rate: "1", rateDate: "2026-12-18" });
});

test("공휴일은 연도마다 days 수명을 요청하고 실패한 연도만 빠진다", async (t) => {
  const key = "fixture+only";
  process.env.DATA_GO_KR_SERVICE_KEY = encodeURIComponent(key);
  const { profiles, requests, warnings } = mockCalls(t, (url) => {
    const year = url.searchParams.get("solYear");
    if (year === "2027")
      return new Response(`${key} ${encodeURIComponent(key)}`, { status: 503 });
    if (year === "2028") return new Response("not JSON");
    return Response.json({
      response: {
        header: { resultCode: "00" },
        body: {
          items: { item: { isHoliday: "Y", locdate: Number(`${year}0101`) } },
        },
      },
    });
  });
  assert.deepEqual(await getHolidays([2026, 2027, 2028, 2029]), [
    "2026-01-01",
    "2029-01-01",
  ]);
  assert.deepEqual(profiles, ["days", "days", "days", "days"]);
  assert.deepEqual(
    requests.map(({ url }) => url.searchParams.get("solYear")),
    ["2026", "2027", "2028", "2029"],
  );
  for (const { url, signal } of requests) {
    assert.equal(url.hostname, "apis.data.go.kr");
    assert.equal(url.searchParams.get("serviceKey"), key);
    assert.ok(signal instanceof AbortSignal);
  }
  assert.ok(warnings.some((message) => message.includes("503")));
  assert.ok(
    !warnings.some(
      (message) =>
        message.includes(key) || message.includes(encodeURIComponent(key)),
    ),
  );
});

test("공휴일 키가 없으면 캐시와 네트워크에 접근하지 않고 한 번만 알린다", async (t) => {
  delete process.env.DATA_GO_KR_SERVICE_KEY;
  const { profiles, requests, warnings } = mockCalls(t, () => Response.error());
  assert.deepEqual(await getHolidays([2026]), []);
  assert.deepEqual(await getHolidays([2027]), []);
  assert.equal(warnings.length, 1);
  assert.equal(requests.length, 0);
  assert.equal(profiles.length, 0);
});

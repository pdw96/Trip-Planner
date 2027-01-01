import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";
import { register } from "tsx/cjs/api";

// 서버 모듈을 앱과 같은 조건으로 읽고, 실제 fetch와 지표 전송은 시험마다 바꾼다.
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
const google = require("../src/lib/google-maps-server.ts");
const kakao = require("../src/lib/kakao-local-server.ts");
const naver = require("../src/lib/naver-local-server.ts");
const {
  loadErrorMetric,
  resetErrorMetricForTest,
} = require("../src/lib/server-error.ts");
after(() => {
  unregister();
  hooks.deregister();
});
beforeEach((t) => {
  process.env.MAP_API_METRICS = "1";
  process.env.GOOGLE_MAPS_SERVER_KEY = "fixture";
  process.env.KAKAO_REST_API_KEY = "fixture";
  process.env.NAVER_SEARCH_CLIENT_ID = "fixture";
  process.env.NAVER_SEARCH_CLIENT_SECRET = "fixture";
  t.mock.method(console, "error", () => {});
  resetErrorMetricForTest();
});

test("시도마다 시간과 고정 태그만 보낸다. 재시도는 두 건이고 정상 빈 결과는 성공이다", async (t) => {
  const calls = [];
  await loadErrorMetric(async () => ({
    metric: (...args) => calls.push(args),
  }));
  const responses = [
    Response.json({}, { status: 429 }),
    Response.json({ results: [] }),
    Response.json({ documents: [] }),
    Response.json({ status: "NO_RESULTS" }),
    Response.json({ status: "FAILED" }),
    new Response("invalid json"),
    new Error("private network error"),
  ];
  t.mock.method(globalThis, "fetch", async () => {
    const response = responses.shift();
    if (response instanceof Error) throw response;
    assert.ok(response);
    return response;
  });
  const point = { lat: 37, lng: 127 };
  assert.equal((await google.fetchRegionIds(point)).checked, true);
  assert.equal((await kakao.searchKakaoKeyword("private query", 1)).ok, true);
  assert.equal(
    (await kakao.fetchKakaoTransit(point, point)).result.kind,
    "straight",
  );
  assert.equal(
    (await kakao.fetchKakaoTransit(point, point)).result.kind,
    "failed",
  );
  assert.equal((await naver.searchNaverLocal("private address")).ok, false);
  assert.equal((await google.fetchPlaceCoords("private place id")).ok, false);
  assert.equal(responses.length, 0);
  const events = calls.filter(([name]) => name === "app.map_api_ms");
  assert.deepEqual(
    events.map(([, value, tags]) => {
      assert.ok(Number.isFinite(value) && value >= 0);
      return tags;
    }),
    [
      { service: "google.geocoding", outcome: "error" },
      { service: "google.geocoding", outcome: "ok" },
      { service: "kakao.local", outcome: "ok" },
      { service: "kakao.transit", outcome: "ok" },
      { service: "kakao.transit", outcome: "error" },
      { service: "naver.search", outcome: "error" },
      { service: "google.places", outcome: "error" },
    ],
  );
});

test("지표 실패·측정 꺼짐·키 없음은 지도 동작을 바꾸지 않는다", async (t) => {
  let sends = 0;
  await loadErrorMetric(async () => ({
    metric() {
      sends++;
      throw new Error("monitor unavailable");
    },
  }));
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [] }),
  );
  assert.deepEqual(await naver.searchNaverLocal("private"), {
    ok: true,
    places: [],
  });
  assert.equal(sends, 1);
  delete process.env.MAP_API_METRICS;
  assert.equal((await naver.searchNaverLocal("private")).ok, true);
  process.env.MAP_API_METRICS = "1";
  delete process.env.NAVER_SEARCH_CLIENT_SECRET;
  assert.deepEqual(await naver.searchNaverLocal("private"), {
    ok: false,
    reason: "no-key",
  });
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(sends, 1);
});

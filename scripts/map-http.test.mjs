import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire, registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";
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
const google = require("../src/lib/google-maps-server.ts");
const kakao = require("../src/lib/kakao-local-server.ts");
const naver = require("../src/lib/naver-local-server.ts");
const { decodePolyline } = require("../src/lib/polyline.ts");
const { loadErrorMetric } = require("../src/lib/server-error.ts");

after(() => {
  unregister();
  hooks.deregister();
});
beforeEach(async (t) => {
  process.env.GOOGLE_MAPS_SERVER_KEY = "fixture-google";
  process.env.KAKAO_REST_API_KEY = "fixture-kakao";
  process.env.NAVER_SEARCH_CLIENT_ID = "fixture-naver-id";
  process.env.NAVER_SEARCH_CLIENT_SECRET = "fixture-naver-secret";
  t.mock.method(console, "error", () => {});
  await loadErrorMetric(async () => ({ metric() {} }));
});

const origins = new Set([
  "https://places.googleapis.com",
  "https://routes.googleapis.com",
  "https://geocode.googleapis.com",
  "https://dapi.kakao.com",
  "https://naverapihub.apigw.ntruss.com",
]);

// 목적지만 루프백으로 바꾼다. 요청 옵션과 응답 본문은 실제 fetch로 전달한다.
async function mockHttp(t, responses) {
  const requests = [];
  const unexpected = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const response = responses[requests.length];
    requests.push({
      method: req.method,
      url: new URL(req.url, "http://127.0.0.1"),
      headers: req.headers,
      body,
    });
    if (!response) {
      res.writeHead(500).end();
      return;
    }
    res
      .writeHead(response.status ?? 200, {
        "content-type": "application/json",
      })
      .end(response.raw ?? JSON.stringify(response.body));
  });
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  const localOrigin = `http://127.0.0.1:${server.address().port}`;
  const fetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, options) => {
    const target = new URL(url);
    if (!origins.has(target.origin)) {
      unexpected.push(target.origin);
      throw new Error("허용되지 않은 모의 HTTP 요청");
    }
    return fetch(
      `${localOrigin}/${target.hostname}${target.pathname}${target.search}`,
      {
        ...options,
        redirect: "error",
      },
    );
  });
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
    assert.deepEqual(unexpected, []);
    assert.equal(requests.length, responses.length);
  });
  return requests;
}

const from = { lat: 37.4, lng: 127.1 };
const to = { lat: 37.5, lng: 127.2 };

test("Google 장소는 경로·필드 마스크를 보내고 좌표·지역·오류를 변환한다", async (t) => {
  const requests = await mockHttp(t, [
    { body: { location: { latitude: from.lat, longitude: from.lng } } },
    {
      body: {
        addressComponents: [
          { shortText: "Seoul", types: ["locality"] },
          { shortText: "KR", types: ["country", "political"] },
        ],
        timeZone: { id: "Asia/Seoul" },
      },
    },
    { status: 400, body: { error: { status: "INVALID_ARGUMENT" } } },
    { status: 503, body: { error: { status: "UNAVAILABLE" } } },
    { raw: "invalid JSON" },
    { status: 404, raw: "invalid JSON" },
  ]);
  const id = "fixture /?# 한글";
  assert.deepEqual(await google.fetchPlaceCoords(id), { ok: true, ...from });
  assert.deepEqual(await google.fetchPlaceRegion(id), {
    countryCode: "KR",
    timeZone: "Asia/Seoul",
  });
  assert.deepEqual(await google.fetchPlaceCoords(id), {
    ok: false,
    notFound: true,
  });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await google.fetchPlaceCoords(id), {
      ok: false,
      notFound: false,
    });
  }
  assert.deepEqual(await google.fetchPlaceCoords(id), {
    ok: false,
    notFound: true,
  });
  assert.deepEqual(
    requests.map(({ headers }) => headers["x-goog-fieldmask"]),
    [
      "location",
      "addressComponents,timeZone",
      "location",
      "location",
      "location",
      "location",
    ],
  );
  for (const { method, url, headers } of requests) {
    assert.equal(method, "GET");
    assert.equal(
      url.pathname,
      `/places.googleapis.com/v1/places/${encodeURIComponent(id)}`,
    );
    assert.equal(url.search, "");
    assert.equal(headers["x-goog-api-key"], "fixture-google");
  }
});

test("Google 동선은 POST 시각과 이동 수단을 보내고 정상 빈 결과와 HTTP 실패를 구분한다", async (t) => {
  const requests = await mockHttp(t, [
    {
      body: {
        routes: [
          {
            duration: "300s",
            legs: [
              {
                steps: [
                  {
                    transitDetails: {
                      transitLine: {
                        nameShort: "01A",
                        vehicle: { type: "BUS" },
                      },
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      body: {
        routes: [{ duration: "150s", polyline: { encodedPolyline: "abc" } }],
      },
    },
    { body: {} },
    { status: 429, body: { error: { status: "RESOURCE_EXHAUSTED" } } },
    { raw: "invalid JSON" },
    { raw: "invalid JSON" },
  ]);
  const instant = new Date("2026-12-29T02:00:00.000Z");
  assert.deepEqual(
    await google.fetchTransit(from, to, { kind: "arrival", instant }),
    {
      ok: true,
      summary: {
        durationSeconds: 300,
        lineName: "01A",
        vehicle: "BUS",
        transfers: 0,
        polyline: null,
      },
    },
  );
  assert.deepEqual(await google.fetchWalk(from, to), {
    ok: true,
    summary: { durationSeconds: 150, polyline: "abc" },
  });
  assert.deepEqual(
    await google.fetchTransit(from, to, { kind: "departure", instant }),
    {
      ok: true,
      summary: null,
    },
  );
  assert.deepEqual(await google.fetchWalk(from, to), { ok: false });
  assert.deepEqual(await google.fetchTransit(from, to, null), { ok: false });
  assert.deepEqual(await google.fetchWalk(from, to), { ok: false });
  const base = {
    origin: {
      location: { latLng: { latitude: from.lat, longitude: from.lng } },
    },
    destination: {
      location: { latLng: { latitude: to.lat, longitude: to.lng } },
    },
    languageCode: "ko",
  };
  assert.deepEqual(
    requests.map(({ body }) => JSON.parse(body)),
    [
      { ...base, travelMode: "TRANSIT", arrivalTime: instant.toISOString() },
      { ...base, travelMode: "WALK" },
      { ...base, travelMode: "TRANSIT", departureTime: instant.toISOString() },
      { ...base, travelMode: "WALK" },
      { ...base, travelMode: "TRANSIT" },
      { ...base, travelMode: "WALK" },
    ],
  );
  for (const { method, url, headers } of requests) {
    assert.equal(method, "POST");
    assert.equal(
      url.pathname,
      "/routes.googleapis.com/directions/v2:computeRoutes",
    );
    assert.equal(headers["content-type"], "application/json");
  }
  assert.match(
    requests[0].headers["x-goog-fieldmask"],
    /transitLine\.nameShort/,
  );
  assert.equal(
    requests[1].headers["x-goog-fieldmask"],
    "routes.duration,routes.polyline.encodedPolyline",
  );
});

test("Google 역지오코딩은 429에서만 같은 요청을 한 번 재시도한다", async (t) => {
  const requests = await mockHttp(t, [
    { status: 429, body: {} },
    {
      body: {
        results: [
          { placeId: "fixture-country", types: ["country"] },
          { placeId: "fixture-region", types: ["administrative_area_level_1"] },
          { placeId: "fixture-city", types: ["locality"] },
        ],
      },
    },
    { status: 429, body: {} },
    { status: 429, body: {} },
    { status: 503, body: {} },
  ]);
  assert.deepEqual(await google.fetchRegionIds(from), {
    ids: {
      countryPlaceId: "fixture-country",
      regionPlaceId: "fixture-region",
      cityPlaceId: "fixture-city",
    },
    checked: true,
  });
  const failed = {
    ids: { countryPlaceId: null, regionPlaceId: null, cityPlaceId: null },
    checked: false,
  };
  assert.deepEqual(await google.fetchRegionIds(to), failed);
  assert.deepEqual(await google.fetchRegionIds(from), failed);
  assert.deepEqual(
    requests.map(({ url }) => url.searchParams.get("location.latitude")),
    ["37.4", "37.4", "37.5", "37.5", "37.4"],
  );
  for (const { url, method, headers } of requests) {
    assert.equal(method, "GET");
    assert.equal(url.pathname, "/geocode.googleapis.com/v4/geocode/location");
    assert.equal(headers["x-goog-fieldmask"], "results.placeId,results.types");
    assert.ok(
      ["127.1", "127.2"].includes(url.searchParams.get("location.longitude")),
    );
  }
});

test("카카오는 장소·행정구역·대중교통을 해석하고 실패 다음 호출을 처리한다", async (t) => {
  const requests = await mockHttp(t, [
    {
      body: {
        meta: { is_end: false },
        documents: [
          {
            id: "12345",
            place_name: "모의 카페",
            category_group_code: "CE7",
            road_address_name: "모의로 1",
            x: "127.1",
            y: "37.4",
          },
        ],
      },
    },
    { body: { documents: [{ region_type: "H", code: "4113565500" }] } },
    { status: 429, body: { code: -10 } },
    {
      body: {
        status: "OK",
        routes: [
          {
            properties: { type: "BUS", totalTime: 300, transfers: 0 },
            steps: [
              {
                properties: { type: "BUS", vehicles: [{ name: "76" }] },
                path: {
                  points: [
                    [127.1, 37.4],
                    [127.2, 37.5],
                  ],
                },
              },
            ],
          },
        ],
      },
    },
    { body: { status: "NO_RESULTS" } },
    { raw: "invalid JSON" },
  ]);
  const query = "모의 카페 A&B/#2";
  assert.deepEqual(
    await kakao.searchKakaoKeyword(query, 2, { ...from, radius: 21000 }),
    {
      ok: true,
      isEnd: false,
      places: [
        {
          kakaoPlaceId: "12345",
          name: "모의 카페",
          category: "cafe",
          address: "모의로 1",
          ...from,
        },
      ],
    },
  );
  assert.deepEqual(await kakao.fetchKakaoRegionCode(from), {
    ok: true,
    sggCode: "41135",
  });
  assert.deepEqual(await kakao.fetchKakaoTransit(from, to), { ok: false });
  const retry = await kakao.fetchKakaoTransit(from, to);
  assert.equal(retry.ok, true);
  assert.equal(retry.result.kind, "transit");
  const { polyline, ...summary } = retry.result.transit;
  assert.deepEqual(summary, {
    durationSeconds: 300,
    lineName: "76",
    vehicle: "BUS",
    transfers: 0,
  });
  assert.deepEqual(decodePolyline(polyline), [from, to]);
  assert.deepEqual(await kakao.fetchKakaoTransit(from, to), {
    ok: true,
    result: { kind: "straight", notice: null },
  });
  assert.deepEqual(await kakao.searchKakaoKeyword(query, 2), {
    ok: false,
    reason: "failed",
  });

  assert.deepEqual(Object.fromEntries(requests[0].url.searchParams), {
    query,
    page: "2",
    size: "15",
    x: "127.1",
    y: "37.4",
    radius: "20000",
  });
  assert.deepEqual(Object.fromEntries(requests[1].url.searchParams), {
    x: "127.1",
    y: "37.4",
  });
  assert.deepEqual(Object.fromEntries(requests[2].url.searchParams), {
    start_x: "127.1",
    start_y: "37.4",
    end_x: "127.2",
    end_y: "37.5",
  });
  assert.deepEqual(
    requests.map(({ url }) => url.pathname),
    [
      "/dapi.kakao.com/v2/local/search/keyword.json",
      "/dapi.kakao.com/v2/local/geo/coord2regioncode.json",
      ...Array(3).fill("/dapi.kakao.com/v2/routing/publictraffic"),
      "/dapi.kakao.com/v2/local/search/keyword.json",
    ],
  );
  assert.equal(requests[2].url.href, requests[3].url.href);
  assert.ok(
    requests.every(
      ({ headers, method }) =>
        method === "GET" && headers.authorization === "KakaoAK fixture-kakao",
    ),
  );
});

test("카카오 행정구역은 법정동으로 대체하고 빈 결과와 실패를 구분한다", async (t) => {
  await mockHttp(t, [
    {
      body: {
        documents: [
          { region_type: "H", code: "26350" },
          { region_type: "B", code: "2635010500" },
        ],
      },
    },
    { body: { documents: [] } },
    { status: 503, body: {} },
  ]);
  assert.deepEqual(await kakao.fetchKakaoRegionCode(from), {
    ok: true,
    sggCode: "26350",
  });
  assert.deepEqual(await kakao.fetchKakaoRegionCode(from), {
    ok: true,
    sggCode: null,
  });
  assert.deepEqual(await kakao.fetchKakaoRegionCode(from), { ok: false });
});

test("네이버는 좌표·HTML 텍스트를 변환하고 잘못된 행과 빈 결과를 구분한다", async (t) => {
  const requests = await mockHttp(t, [
    {
      body: {
        items: [{ title: "다른 나라", mapx: "1390000000", mapy: "351000000" }],
      },
    },
    { status: 503, body: {} },
    {
      body: {
        items: [
          {
            title: "<b>모의</b> &amp; 카페",
            roadAddress: "모의로 1",
            mapx: "1271000000",
            mapy: "374000000",
          },
        ],
      },
    },
    { body: { items: [] } },
  ]);
  const query = "모의 & 카페";
  const failed = { ok: false, reason: "failed" };
  assert.deepEqual(await naver.searchNaverLocal(query), failed);
  assert.deepEqual(await naver.searchNaverLocal(query), failed);
  assert.deepEqual(await naver.searchNaverLocal(query), {
    ok: true,
    places: [{ name: "모의 & 카페", address: "모의로 1", ...from }],
  });
  assert.deepEqual(await naver.searchNaverLocal(query), {
    ok: true,
    places: [],
  });
  for (const { method, url, headers } of requests) {
    assert.equal(method, "GET");
    assert.equal(url.pathname, "/naverapihub.apigw.ntruss.com/search/v1/local");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      query,
      display: "5",
    });
    assert.equal(headers["x-ncp-apigw-api-key-id"], "fixture-naver-id");
    assert.equal(headers["x-ncp-apigw-api-key"], "fixture-naver-secret");
  }
});

test("카카오 시군구가 네이버 검색·여행 요약·방문 통계에서 같은 지역으로 이어진다", () => {
  const regions = require("../src/lib/region-lookup.ts");
  const ids = regions.kakaoRegionIds("41111");
  assert.deepEqual(regions.placeRegionLabel(ids), {
    countryCode: "KR",
    label: "경기도 · 수원",
  });
  assert.equal(regions.placeNaverHint(ids), "경기 수원");
  assert.ok(regions.isValidPick(ids));
  assert.ok(
    regions
      .regionChildren(ids.regionPlaceId)
      .some((city) => city.id === ids.cityPlaceId && city.name === "수원"),
  );
  const seoul = regions.kakaoRegionIds("11110");
  assert.equal(
    regions.isValidPick({ ...ids, regionPlaceId: seoul.regionPlaceId }),
    false,
  );
  const stops = [{ placeId: "test", ids, date: "2026-12-29", lodging: false }];
  assert.equal(regions.tripRegions(stops).full, "경기도 · 수원");
  const summary = regions.visitedRegions([{ tripId: "trip", stops }]);
  assert.equal(summary.domesticCount, 1);
  assert.equal(summary.abroadCount, 0);
  assert.equal(summary.unknownPlaceCount, 0);
  const { regionIds, regionCountryIds } = regions.regionCountryTables();
  assert.equal(
    regionCountryIds[regionIds.indexOf(ids.regionPlaceId)],
    ids.countryPlaceId,
  );
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { kakaoRouteUrl, kakaoSearchUrl } from "./kakao-local.ts";
import {
  decideLeg,
  directionsUrl,
  fallbackRule,
  legDirectionsUrl,
  legText,
  NOTICES,
  naverOrigin,
  naverPlaceUrl,
  naverRule,
  naverSearchQuery,
  naverSearchUrl,
  opensNaver,
  placeUrl,
  summarizeTransit,
  summarizeWalk,
  WALK_MAX_SECONDS,
} from "./leg-display.ts";

const step = (type, nameShort, name) => ({
  transitDetails: { transitLine: { nameShort, name, vehicle: { type } } },
});

const seoul = {
  routes: [
    {
      duration: "2223s",
      distanceMeters: 5000,
      polyline: { encodedPolyline: "abc" },
      legs: [
        {
          steps: [{ travelMode: "WALK" }, step("BUS", "01A", "서울 01A")],
        },
      ],
    },
  ],
};

test("서울 응답: 버스 01A", () => {
  const t = summarizeTransit(seoul);
  assert.deepEqual(t, {
    durationSeconds: 2223,
    lineName: "01A",
    vehicle: "BUS",
    transfers: 0,
    polyline: "abc",
  });
  assert.equal(legText({ kind: "transit", transit: t }), "🚌 37분 · 01A");
});

test("빈 응답과 걷기만 있는 응답은 null", () => {
  assert.equal(summarizeTransit({}), null);
  const walkOnly = {
    routes: [{ duration: "600s", legs: [{ steps: [{ travelMode: "WALK" }] }] }],
  };
  assert.equal(summarizeTransit(walkOnly), null);
});

test("망가진 모양은 던지지 않고 null", () => {
  for (const bad of [
    null,
    undefined,
    1,
    "x",
    [],
    { routes: "x" },
    { routes: [null] },
    { routes: [{ legs: 3 }] },
  ]) {
    assert.equal(summarizeTransit(bad), null);
    assert.equal(summarizeWalk(bad), null);
  }
});

test("지하철 두 단계는 환승 1회, nameShort 없으면 name", () => {
  const res = {
    routes: [
      {
        duration: "1080s",
        legs: [
          {
            steps: [
              step("SUBWAY", undefined, "JR 야마노테선"),
              step("SUBWAY", "G", "긴자선"),
            ],
          },
        ],
      },
    ],
  };
  const t = summarizeTransit(res);
  assert.equal(t.transfers, 1);
  assert.equal(t.lineName, "JR 야마노테선");
  assert.equal(t.polyline, null);
  const text = legText({ kind: "transit", transit: t });
  assert.equal(text, "🚇 18분 · JR 야마노테선 · 환승 1회");
});

test("lineName 이 null 이면 아이콘과 분만", () => {
  const t = {
    durationSeconds: 600,
    lineName: null,
    vehicle: "FERRY",
    transfers: 0,
    polyline: null,
  };
  assert.equal(legText({ kind: "transit", transit: t }), "🚆 10분");
});

test("summarizeWalk: duration 만 있으면 충분", () => {
  assert.deepEqual(summarizeWalk({ routes: [{ duration: "1500s" }] }), {
    durationSeconds: 1500,
    polyline: null,
  });
  assert.equal(summarizeWalk({}), null);
  assert.equal(
    summarizeWalk({
      routes: [{ duration: "10s", polyline: { encodedPolyline: "p" } }],
    }).polyline,
    "p",
  );
});

test("fallbackRule", () => {
  assert.deepEqual(fallbackRule("KR", "JP"), { askWalk: false, notice: "kr" });
  assert.deepEqual(fallbackRule("JP", "KR"), { askWalk: false, notice: "kr" });
  assert.deepEqual(fallbackRule("JP", "JP"), { askWalk: true, notice: "jp" });
  assert.deepEqual(fallbackRule("FR", "FR"), {
    askWalk: true,
    notice: "other",
  });
  assert.deepEqual(fallbackRule(null, "FR"), { askWalk: true, notice: null });
  assert.deepEqual(fallbackRule("FR", null), { askWalk: true, notice: null });
});

test("decideLeg", () => {
  const jp = fallbackRule("JP", "JP");
  const t = {
    durationSeconds: 600,
    lineName: null,
    vehicle: null,
    transfers: 0,
    polyline: null,
  };
  assert.equal(decideLeg(t, null, jp).kind, "transit");
  assert.deepEqual(
    decideLeg(null, { durationSeconds: 3601, polyline: null }, jp),
    {
      kind: "straight",
      notice: "jp",
    },
  );
  const w = { durationSeconds: WALK_MAX_SECONDS, polyline: null };
  assert.deepEqual(decideLeg(null, w, jp), {
    kind: "walk",
    walk: w,
    notice: "jp",
  });
  assert.deepEqual(decideLeg(null, w, fallbackRule("KR", "KR")), {
    kind: "straight",
    notice: "kr",
  });
  assert.deepEqual(decideLeg(null, null, fallbackRule(null, null)), {
    kind: "straight",
    notice: null,
  });
});

test("legText: walk, straight, failed, 시간 단위", () => {
  assert.equal(
    legText({
      kind: "walk",
      walk: { durationSeconds: 3976, polyline: null },
      notice: null,
    }),
    "🚶 1시간 6분 (대중교통 정보 없음)",
  );
  assert.equal(
    legText({
      kind: "walk",
      walk: { durationSeconds: 3600, polyline: null },
      notice: null,
    }),
    "🚶 1시간 (대중교통 정보 없음)",
  );
  assert.equal(
    legText({
      kind: "walk",
      walk: { durationSeconds: 10, polyline: null },
      notice: null,
    }),
    "🚶 1분 (대중교통 정보 없음)",
  );
  assert.equal(legText({ kind: "straight", notice: "kr" }), "");
  assert.equal(legText({ kind: "failed" }), "이동 정보를 불러오지 못했어요.");
});

test("NOTICES 문구", () => {
  assert.equal(
    NOTICES.jp,
    "일본은 Google 이 앱에 대중교통 정보를 주지 않아요. Google 지도에서는 볼 수 있어요.",
  );
  assert.equal(
    NOTICES.other,
    "이 지역은 Google 이 대중교통 정보를 주지 않아요.",
  );
  assert.match(NOTICES.kr, /^국내에서는 대중교통 길찾기만 돼요\./);
});

test("URL", () => {
  const a = { label: "서울역", googlePlaceId: "ChIJ_a-1" };
  const b = { label: "경복궁 & 광화문", googlePlaceId: "ChIJ_b" };
  const u = new URL(directionsUrl(a, b));
  assert.equal(u.origin + u.pathname, "https://www.google.com/maps/dir/");
  assert.equal(u.searchParams.get("api"), "1");
  assert.equal(u.searchParams.get("origin"), "서울역");
  assert.equal(u.searchParams.get("origin_place_id"), "ChIJ_a-1");
  assert.equal(u.searchParams.get("destination"), "경복궁 & 광화문");
  assert.equal(u.searchParams.get("destination_place_id"), "ChIJ_b");
  assert.equal(u.searchParams.get("travelmode"), "transit");
  assert.ok(!directionsUrl(a, b).includes("서울역"));
  const p = new URL(placeUrl(a));
  assert.equal(p.origin + p.pathname, "https://www.google.com/maps/search/");
  assert.equal(p.searchParams.get("query"), "서울역");
  assert.equal(p.searchParams.get("query_place_id"), "ChIJ_a-1");
});

test("URL: Google id 없는 장소(카카오, #287)는 Google 지도 링크가 없다", () => {
  const g = { label: "서울역", googlePlaceId: "ChIJ_a-1" };
  const k = { label: "국밥집", googlePlaceId: null };
  assert.equal(directionsUrl(g, k), null);
  assert.equal(directionsUrl(k, g), null);
  assert.equal(placeUrl(k), null);
});

test("naverRule: 장소 나라로 고르고, 나라 모르는 장소는 주 나라를 따른다", () => {
  const places = [
    { id: "a", countryCode: "KR" },
    { id: "b", countryCode: "JP" },
    { id: "c", countryCode: null },
  ];
  const jp = naverRule(places, "JP");
  assert.equal(opensNaver(jp, "a"), true);
  assert.equal(opensNaver(jp, "b"), false);
  assert.equal(opensNaver(jp, "c"), false);
  assert.equal(opensNaver(jp, null), false);
  assert.equal(opensNaver(jp, "unknown"), false);

  const kr = naverRule(places, "KR");
  assert.equal(opensNaver(kr, "a"), true);
  assert.equal(opensNaver(kr, "b"), false);
  assert.equal(opensNaver(kr, "c"), true);
  assert.equal(opensNaver(kr, null), true);
  assert.equal(opensNaver(kr, "unknown"), true);

  const none = naverRule(places, null);
  assert.equal(opensNaver(none, "c"), false);
  assert.equal(opensNaver(none, "a"), true);
  assert.equal(opensNaver(none, null), false);
});

test("naverRule: 두 목록은 나라를 아는 장소만, 값은 평범한 데이터", () => {
  const rule = naverRule(
    [
      { id: "a", countryCode: "KR" },
      { id: "b", countryCode: "JP" },
      { id: "c", countryCode: null },
    ],
    "KR",
  );
  assert.deepEqual(rule, {
    krPlaceIds: ["a"],
    otherPlaceIds: ["b"],
    fallback: true,
    hints: {},
    directionsTripId: null,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(rule)), rule);
});

test("naverSearchUrl: 이름표만 검색어로", () => {
  assert.equal(
    naverSearchUrl("해운대 해수욕장"),
    "https://map.naver.com/p/search/%ED%95%B4%EC%9A%B4%EB%8C%80%20%ED%95%B4%EC%88%98%EC%9A%95%EC%9E%A5",
  );
  const u = new URL(naverSearchUrl("카페 A/B #2 ?&%"));
  assert.equal(u.origin, "https://map.naver.com");
  assert.equal(u.hash, "");
  assert.equal(u.search, "");
  assert.equal(
    decodeURIComponent(u.pathname.slice("/p/search/".length)),
    "카페 A/B #2 ?&%",
  );
});

test("naverSearchUrl: 지역 이름을 앞에 붙인다(#109)", () => {
  const q = (url) =>
    decodeURIComponent(new URL(url).pathname.slice("/p/search/".length));
  assert.equal(q(naverSearchUrl("청춘회집", "부산")), "부산 청춘회집");
  assert.equal(
    q(naverSearchUrl("초당순두부", "강원 강릉")),
    "강원 강릉 초당순두부",
  );
  // 이름표가 지역 이름으로 시작할 때만 그대로. 낱말 일부가 겹쳐도 붙인다.
  assert.equal(q(naverSearchUrl("부산 청춘회집", "부산")), "부산 청춘회집");
  assert.equal(q(naverSearchUrl("부산역", "부산")), "부산 부산역");
  assert.equal(q(naverSearchUrl("대구뽈찜", "대구")), "대구 대구뽈찜");
  assert.equal(
    q(naverSearchUrl("고성 막국수", "강원 고성")),
    "강원 고성 고성 막국수",
  );
  assert.equal(q(naverSearchUrl("청춘회집", null)), "청춘회집");
  assert.equal(naverSearchQuery("청춘회집", "부산"), "부산 청춘회집");
});

test("naverPlaceUrl: 규칙의 지역 이름은 목록 장소에만", () => {
  const rule = naverRule(
    [
      { id: "a", countryCode: "KR", naverHint: "부산" },
      { id: "b", countryCode: "KR", naverHint: null },
    ],
    "KR",
  );
  assert.deepEqual(rule.hints, { a: "부산" });
  const q = (url) =>
    decodeURIComponent(new URL(url).pathname.slice("/p/search/".length));
  assert.equal(q(naverPlaceUrl(rule, "a", "청춘회집")), "부산 청춘회집");
  assert.equal(q(naverPlaceUrl(rule, "b", "청춘회집")), "청춘회집");
  assert.equal(q(naverPlaceUrl(rule, null, "청춘회집")), "청춘회집");
});

test("naverOrigin: 앞 장소도 네이버로 열리고 이름표가 있을 때만 출발지로 쓴다", () => {
  const rule = naverRule(
    [
      { id: "a", countryCode: "KR" },
      { id: "b", countryCode: "JP" },
    ],
    "KR",
  );
  assert.deepEqual(naverOrigin(rule, "a", "숙소"), {
    placeId: "a",
    label: "숙소",
  });
  assert.equal(naverOrigin(rule, "b", "도쿄역"), null);
  assert.equal(naverOrigin(rule, "a", null), null);
  assert.equal(naverOrigin(rule, "a", ""), null);
  assert.equal(naverOrigin(rule, null, "숙소"), null);
});

test("legDirectionsUrl: 카카오는 kakaoRouteUrl 과 같은 링크(#287)", () => {
  const a = { label: "서울역", googlePlaceId: null, lat: 37.55, lng: 126.97 };
  const b = { label: "국밥 집", googlePlaceId: null, lat: 37.57, lng: 126.98 };
  assert.equal(
    legDirectionsUrl("kakao", a, b),
    kakaoRouteUrl(
      { label: "서울역", lat: 37.55, lng: 126.97 },
      { label: "국밥 집", lat: 37.57, lng: 126.98 },
    ),
  );
  assert.equal(
    legDirectionsUrl("kakao", null, b),
    kakaoRouteUrl(null, { label: "국밥 집", lat: 37.57, lng: 126.98 }),
  );
});

test("legDirectionsUrl: 카카오 도착 좌표가 없으면 null, 출발 좌표만 없으면 도착만", () => {
  const a = { label: "서울역", googlePlaceId: null, lat: 37.55, lng: 126.97 };
  const noCoord = { label: "국밥", googlePlaceId: null, lat: null, lng: null };
  const b = { label: "국밥 집", googlePlaceId: null, lat: 37.57, lng: 126.98 };
  assert.equal(legDirectionsUrl("kakao", a, noCoord), null);
  assert.equal(legDirectionsUrl("kakao", null, noCoord), null);
  assert.equal(
    legDirectionsUrl("kakao", noCoord, b),
    legDirectionsUrl("kakao", null, b),
  );
});

test("legDirectionsUrl: Google 은 지금의 directionsUrl 과 같다", () => {
  const a = { label: "서울역", googlePlaceId: "ChIJ_a", lat: 1, lng: 2 };
  const b = { label: "경복궁", googlePlaceId: "ChIJ_b", lat: 3, lng: 4 };
  assert.equal(legDirectionsUrl("google", a, b), directionsUrl(a, b));
  const k = { label: "국밥", googlePlaceId: null, lat: 3, lng: 4 };
  assert.equal(legDirectionsUrl("google", a, k), null);
});

test("kakaoSearchUrl: 검색어를 인코딩한다", () => {
  assert.equal(
    kakaoSearchUrl("카페 A/B"),
    `https://map.kakao.com/link/search/${encodeURIComponent("카페 A/B")}`,
  );
});

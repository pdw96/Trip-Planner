import assert from "node:assert/strict";
import { test } from "node:test";
import {
  KAKAO_PLACE_ID_PATTERN,
  kakaoCategory,
  kakaoPlaceUrl,
  kakaoRouteUrl,
  kakaoSearchUrl,
  normalizeKakaoQuery,
  parseKakaoKeyword,
  parseKakaoPick,
  pickFromResults,
} from "./kakao-local.ts";

const doc = (over = {}) => ({
  id: "26338954",
  place_name: "카카오프렌즈 코엑스점",
  category_name: "가정,생활 > 문구,사무용품 > 디자인문구 > 카카오프렌즈",
  category_group_code: "",
  category_group_name: "",
  phone: "02-6002-1880",
  address_name: "서울 강남구 삼성동 159",
  road_address_name: "서울 강남구 영동대로 513",
  x: "127.05902969",
  y: "37.51207412",
  place_url: "http://place.map.kakao.com/26338954",
  distance: "",
  ...over,
});

test("parseKakaoKeyword: 문서 모양 응답을 다듬는다", () => {
  const out = parseKakaoKeyword({
    meta: { total_count: 4, pageable_count: 4, is_end: true },
    documents: [doc()],
  });
  assert.equal(out.isEnd, true);
  assert.deepEqual(out.places, [
    {
      kakaoPlaceId: "26338954",
      name: "카카오프렌즈 코엑스점",
      address: "서울 강남구 영동대로 513",
      category: "etc",
      lat: 37.51207412,
      lng: 127.05902969,
    },
  ]);
});

test("parseKakaoKeyword: 도로명 주소가 없으면 지번 주소", () => {
  const out = parseKakaoKeyword({
    meta: { is_end: false },
    documents: [doc({ road_address_name: "" })],
  });
  assert.equal(out.isEnd, false);
  assert.equal(out.places[0].address, "서울 강남구 삼성동 159");
});

test("parseKakaoKeyword: 나쁜 행은 버린다", () => {
  const out = parseKakaoKeyword({
    meta: { is_end: true },
    documents: [
      doc({ x: "abc" }),
      doc({ y: "50" }),
      doc({ x: "140" }),
      doc({ id: "abc" }),
      doc({ place_name: "" }),
      null,
      doc({ id: "1" }),
    ],
  });
  assert.deepEqual(
    out.places.map((p) => p.kakaoPlaceId),
    ["1"],
  );
});

test("parseKakaoKeyword: 모양이 틀리면 빈 결과", () => {
  assert.deepEqual(parseKakaoKeyword(null), { places: [], isEnd: true });
  assert.deepEqual(parseKakaoKeyword({}), { places: [], isEnd: true });
});

test("parseKakaoKeyword: 경계 좌표를 허용하고 잘못된 행을 빼도 다음 쪽을 유지한다", () => {
  assert.deepEqual(
    parseKakaoKeyword({
      meta: { is_end: false },
      documents: [
        doc({ x: 127, y: "37" }),
        doc({ x: "   ", y: "37" }),
        doc({ x: "Infinity", y: "37" }),
        doc({ id: 123, x: "127", y: "37" }),
      ],
    }),
    { places: [], isEnd: false },
  );
  assert.deepEqual(
    parseKakaoKeyword({
      documents: [
        doc({
          id: "1",
          place_name: "  모의 카페  ",
          road_address_name: "   ",
          address_name: "  모의동 1  ",
          category_group_code: " CE7 ",
          x: "124",
          y: "33",
        }),
        doc({ id: "2", x: "132", y: "39" }),
        doc({ id: "3", x: "123.999", y: "33" }),
        doc({ id: "4", x: "132", y: "39.001" }),
      ],
    }),
    {
      places: [
        {
          kakaoPlaceId: "1",
          name: "모의 카페",
          address: "모의동 1",
          category: "cafe",
          lat: 33,
          lng: 124,
        },
        {
          kakaoPlaceId: "2",
          name: "카카오프렌즈 코엑스점",
          address: "서울 강남구 영동대로 513",
          category: "etc",
          lat: 39,
          lng: 132,
        },
      ],
      isEnd: true,
    },
  );
});

test("kakaoCategory", () => {
  assert.equal(kakaoCategory("FD6"), "food");
  assert.equal(kakaoCategory("CE7"), "cafe");
  assert.equal(kakaoCategory("AD5"), "lodging");
  assert.equal(kakaoCategory("AT4"), "sight");
  assert.equal(kakaoCategory("CT1"), "sight");
  assert.equal(kakaoCategory("SW8"), "etc");
  assert.equal(kakaoCategory(""), "etc");
});

test("카카오 장소의 카테고리 코드는 상속 속성 이름이어도 기본값을 쓴다", () => {
  for (const code of ["constructor", "__proto__", "toString"]) {
    assert.equal(kakaoCategory(code), "etc");
    const { places } = parseKakaoKeyword({
      documents: [doc({ category_group_code: code })],
    });
    assert.equal(places[0].category, "etc");
  }
});

test("normalizeKakaoQuery", () => {
  assert.equal(normalizeKakaoQuery("  해운대  "), "해운대");
  assert.equal(normalizeKakaoQuery(""), null);
  assert.equal(normalizeKakaoQuery("   "), null);
  assert.equal(normalizeKakaoQuery("가".repeat(100)), "가".repeat(100));
  assert.equal(normalizeKakaoQuery("가".repeat(101)), null);
  assert.equal(
    normalizeKakaoQuery(`  ${"🚉".repeat(100)}  `),
    "🚉".repeat(100),
  );
  assert.equal(normalizeKakaoQuery("🚉".repeat(101)), null);
});

test("KAKAO_PLACE_ID_PATTERN", () => {
  assert.equal(KAKAO_PLACE_ID_PATTERN.test("26338954"), true);
  assert.equal(KAKAO_PLACE_ID_PATTERN.test("abc"), false);
  assert.equal(KAKAO_PLACE_ID_PATTERN.test("1".repeat(21)), false);
});

test("parseKakaoPick", () => {
  const ok = {
    kakaoPlaceId: "26338954",
    kakaoQuery: " 코엑스 ",
    kakaoPage: "1",
  };
  assert.deepEqual(parseKakaoPick(ok), {
    kakaoPlaceId: "26338954",
    query: "코엑스",
    page: 1,
  });
  assert.equal(parseKakaoPick({ ...ok, kakaoPlaceId: "abc" }), null);
  assert.equal(parseKakaoPick({ ...ok, kakaoPage: "0" }), null);
  assert.equal(parseKakaoPick({ ...ok, kakaoPage: "46" }), null);
  assert.equal(parseKakaoPick({ ...ok, kakaoPage: "1.5" }), null);
  assert.equal(parseKakaoPick({ ...ok, kakaoQuery: "  " }), null);
  assert.equal(parseKakaoPick({ ...ok, kakaoPage: "45" })?.page, 45);
});

test("pickFromResults", () => {
  const places = parseKakaoKeyword({
    meta: { is_end: true },
    documents: [doc()],
  }).places;
  assert.equal(pickFromResults(places, "26338954"), places[0]);
  assert.equal(pickFromResults(places, "999"), null);
});

test("kakaoPlaceUrl", () => {
  assert.equal(
    kakaoPlaceUrl("26338954"),
    "https://place.map.kakao.com/26338954",
  );
});

test("kakaoRouteUrl: 문서 landingURL 예시와 같다", () => {
  assert.equal(
    kakaoRouteUrl(
      { label: "출발", lat: 37.39477123, lng: 127.11119217 },
      { label: "도착", lat: 37.41993056, lng: 127.12628814 },
    ),
    "https://map.kakao.com/link/by/traffic/%EC%B6%9C%EB%B0%9C,37.39477123,127.11119217/%EB%8F%84%EC%B0%A9,37.41993056,127.12628814",
  );
});

test("kakaoRouteUrl: 출발이 없으면 도착만", () => {
  assert.equal(
    kakaoRouteUrl(null, { label: "도착", lat: 37.5, lng: 127.1 }),
    "https://map.kakao.com/link/to/%EB%8F%84%EC%B0%A9,37.5,127.1",
  );
});

test("카카오맵 링크의 장소 이름과 검색어는 URL 경로 한 칸으로 인코딩한다", () => {
  const label = "카페 A/B #2 ?&%,";
  const search = new URL(kakaoSearchUrl(label));
  assert.equal(search.origin, "https://map.kakao.com");
  assert.deepEqual(
    search.pathname.split("/").slice(1).map(decodeURIComponent),
    ["link", "search", label],
  );
  assert.equal(search.search, "");
  assert.equal(search.hash, "");
  const route = new URL(kakaoRouteUrl(null, { label, lat: 37.5, lng: 127.1 }));
  assert.deepEqual(route.pathname.split("/").slice(1).map(decodeURIComponent), [
    "link",
    "to",
    `${label},37.5,127.1`,
  ]);
});

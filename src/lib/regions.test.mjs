import assert from "node:assert/strict";
import { test } from "node:test";
import {
  indexRegions,
  isMetroCounty,
  isValidRegionPick,
  naverRegionHint,
  regionLabel,
  regionPickerOptions,
  tripRegionSummary,
  visitedPlaces,
} from "./regions.ts";

const ROWS = [
  ["KR", "country", "KR", "한국", null],
  ["KR_GW", "region", "KR", "강원특별자치도", "KR"],
  ["GN", "city", "KR", "강릉", "KR_GW"],
  ["KR_BS", "metro", "KR", "부산", "KR"],
  ["GJ", "city", "KR", "기장", "KR_BS"],
  ["JP", "country", "JP", "일본", null],
  ["JP_FK", "region", "JP", "후쿠오카현", "JP"],
  ["SG", "country", "SG", "싱가포르", null],
];
const index = indexRegions(ROWS);
const ids = (countryPlaceId, regionPlaceId, cityPlaceId) => ({
  countryPlaceId,
  regionPlaceId,
  cityPlaceId,
});

test("labels overseas places with country and region only", () => {
  // 해외 시군은 표에 일부러 넣지 않으므로 "표에 없는 ID" 로 세지 않는다.
  assert.deepEqual(regionLabel(index, ids("JP", "JP_FK", "X")), {
    countryCode: "JP",
    label: "일본 · 후쿠오카현",
    unknownIds: [],
  });
});

test("does not report a metro city's own locality id", () => {
  // Google 은 광역시 장소의 시군 자리에 광역시 자체의 locality ID(도 ID 와 다름)를 준다. 표에 일부러 넣지 않는다.
  assert.deepEqual(regionLabel(index, ids("KR", "KR_BS", "BUSAN_LOCALITY")), {
    countryCode: "KR",
    label: "부산",
    unknownIds: [],
  });
});

test("reports an unknown Korean city id", () => {
  assert.deepEqual(regionLabel(index, ids("KR", "KR_GW", "NEWCITY")), {
    countryCode: "KR",
    label: "강원특별자치도",
    unknownIds: ["NEWCITY"],
  });
});

test("labels Korean provinces with their city", () => {
  assert.equal(
    regionLabel(index, ids("KR", "KR_GW", "GN")).label,
    "강원특별자치도 · 강릉",
  );
  assert.equal(
    regionLabel(index, ids("KR", "KR_GW", null)).label,
    "강원특별자치도",
  );
});

test("labels metro cities alone unless the city is a county", () => {
  assert.equal(regionLabel(index, ids("KR", "KR_BS", "KR_BS")).label, "부산");
  assert.equal(regionLabel(index, ids("KR", "KR_BS", null)).label, "부산");
  assert.equal(
    regionLabel(index, ids("KR", "KR_BS", "GJ")).label,
    "부산 · 기장",
  );
});

test("naverRegionHint: 한국 장소만, 도는 줄여서", () => {
  assert.equal(naverRegionHint(index, ids("KR", "KR_BS", null)), "부산");
  assert.equal(naverRegionHint(index, ids("KR", "KR_BS", "KR_BS")), "부산");
  assert.equal(naverRegionHint(index, ids("KR", "KR_BS", "GJ")), "부산 기장");
  assert.equal(naverRegionHint(index, ids("KR", "KR_GW", "GN")), "강원 강릉");
  assert.equal(naverRegionHint(index, ids("KR", "KR_GW", null)), "강원");
  const jeju = indexRegions([
    ["KR", "country", "KR", "한국", null],
    ["KR_JJ", "region", "KR", "제주특별자치도", "KR"],
    ["JJC", "city", "KR", "제주", "KR_JJ"],
  ]);
  assert.equal(naverRegionHint(jeju, ids("KR", "KR_JJ", "JJC")), "제주");
  // 다른 도의 시군 ID 는 붙이지 않는다(화면 이름과 같은 규칙).
  assert.equal(naverRegionHint(index, ids("KR", "KR_BS", "GN")), "부산");
  assert.equal(naverRegionHint(index, ids("KR", null, null)), null);
  assert.equal(naverRegionHint(index, ids("JP", "JP_FK", null)), null);
  assert.equal(naverRegionHint(index, ids(null, null, null)), null);
});

test("falls back to country or unknown", () => {
  assert.deepEqual(regionLabel(index, ids("KR", null, null)), {
    countryCode: "KR",
    label: "한국 · 지역 모름",
    unknownIds: [],
  });
  assert.deepEqual(regionLabel(index, ids(null, null, null)), {
    countryCode: null,
    label: "지역 모름",
    unknownIds: [],
  });
  assert.deepEqual(regionLabel(index, ids("KR", "NEW", null)), {
    countryCode: "KR",
    label: "한국 · 지역 모름",
    unknownIds: ["NEW"],
  });
});

test("shows only the country name when the country has no regions", () => {
  assert.deepEqual(regionLabel(index, ids("SG", null, null)), {
    countryCode: "SG",
    label: "싱가포르",
    unknownIds: [],
  });
});

test("takes the country from the region row when the country id is missing", () => {
  assert.deepEqual(regionLabel(index, ids(null, "JP_FK", null)), {
    countryCode: "JP",
    label: "일본 · 후쿠오카현",
    unknownIds: [],
  });
});

test("does not show a city from another region", () => {
  assert.equal(
    regionLabel(index, ids("KR", "KR_GW", "GJ")).label,
    "강원특별자치도",
  );
});

test("isMetroCounty is true only for cities under a metro", () => {
  assert.equal(isMetroCounty(index, "GJ"), true);
  assert.equal(isMetroCounty(index, "GN"), false);
  assert.equal(isMetroCounty(index, "KR_BS"), false);
  assert.equal(isMetroCounty(index, "nope"), false);
});

test("isValidRegionPick checks the parent chain", () => {
  assert.equal(isValidRegionPick(index, ids("KR", "KR_GW", "GN")), true);
  assert.equal(isValidRegionPick(index, ids("KR", "KR_GW", null)), true);
  assert.equal(isValidRegionPick(index, ids("KR", "KR_BS", "GJ")), true);
  assert.equal(isValidRegionPick(index, ids("KR", null, null)), false);
  assert.equal(isValidRegionPick(index, ids("KR", "NEW", null)), false);
  assert.equal(isValidRegionPick(index, ids("JP", "KR_GW", null)), false);
  assert.equal(isValidRegionPick(index, ids("KR", "KR_GW", "GJ")), false);
  assert.equal(isValidRegionPick(index, ids("KR", "GN", null)), false);
  assert.equal(isValidRegionPick(index, ids("KR_GW", "KR_GW", null)), false);
  assert.equal(isValidRegionPick(index, ids(null, "KR_GW", null)), false);
});

test("isValidRegionPick accepts a country alone only when it has no regions", () => {
  assert.equal(isValidRegionPick(index, ids("SG", null, null)), true);
  assert.equal(isValidRegionPick(index, ids("SG", null, "GN")), false);
  assert.equal(isValidRegionPick(index, ids("JP", null, null)), false);
});

test("regionPickerOptions lists countries and the chosen country's regions", () => {
  const kr = regionPickerOptions(index, "KR");
  assert.deepEqual(kr.countries, [
    { id: "SG", name: "싱가포르" },
    { id: "JP", name: "일본" },
    { id: "KR", name: "한국" },
  ]);
  assert.deepEqual(kr.regions, [
    {
      id: "KR_GW",
      name: "강원특별자치도",
      cities: [{ id: "GN", name: "강릉" }],
    },
    { id: "KR_BS", name: "부산", cities: [{ id: "GJ", name: "기장" }] },
  ]);
  assert.deepEqual(regionPickerOptions(index, null).regions, []);
  assert.deepEqual(regionPickerOptions(index, "nope").regions, []);
  assert.deepEqual(regionPickerOptions(index, "JP").regions, [
    { id: "JP_FK", name: "후쿠오카현", cities: [] },
  ]);
});

// --- 여행 한 줄(#134) ---
const TROWS = [
  ["KR", "country", "KR", "한국", null],
  ["KR_GW", "region", "KR", "강원특별자치도", "KR"],
  ["GN", "city", "KR", "강릉", "KR_GW"],
  ["SC", "city", "KR", "속초", "KR_GW"],
  ["KR_BS", "metro", "KR", "부산", "KR"],
  ["GJ", "city", "KR", "기장", "KR_BS"],
  ["KR_IC", "metro", "KR", "인천", "KR"],
  ["YY", "city", "KR", "양양", "KR_GW"],
  ["KR_GB", "region", "KR", "경상북도", "KR"],
  ["GY", "city", "KR", "경주", "KR_GB"],
  ["KR_JN", "region", "KR", "전라남도", "KR"],
  ["YS", "city", "KR", "여수", "KR_JN"],
  ["JP", "country", "JP", "일본", null],
  ["JP_FK", "region", "JP", "후쿠오카현", "JP"],
  ["JP_OI", "region", "JP", "오이타현", "JP"],
  ["JP_KM", "region", "JP", "구마모토현", "JP"],
  ["JP_SG", "region", "JP", "사가현", "JP"],
  ["TH", "country", "TH", "태국", null],
  ["TH_BK", "region", "TH", "방콕", "TH"],
  ["KH", "country", "KH", "캄보디아", null],
  ["KH_SR", "region", "KH", "시엠레아프", "KH"],
  ["SG", "country", "SG", "싱가포르", null],
];
const tindex = indexRegions(TROWS);
const where = {
  busan: ids("KR", "KR_BS", "KR_BS"),
  gijang: ids("KR", "KR_BS", "GJ"),
  gangneung: ids("KR", "KR_GW", "GN"),
  sokcho: ids("KR", "KR_GW", "SC"),
  yangyang: ids("KR", "KR_GW", "YY"),
  gyeongju: ids("KR", "KR_GB", "GY"),
  yeosu: ids("KR", "KR_JN", "YS"),
  incheon: ids("KR", "KR_IC", "KR_IC"),
  fukuoka: ids("JP", "JP_FK", null),
  oita: ids("JP", "JP_OI", null),
  kumamoto: ids("JP", "JP_KM", null),
  saga: ids("JP", "JP_SG", null),
  bangkok: ids("TH", "TH_BK", null),
  siemreap: ids("KH", "KH_SR", null),
  jpOnly: ids("JP", null, null),
  krOnly: ids("KR", null, null),
  singapore: ids("SG", null, null),
  unknown: ids(null, null, null),
};
// stop("이름", 날짜, 위치, 숙소 여부). 이름이 곧 placeId.
const stop = (placeId, date, ids, lodging = false) => ({
  placeId,
  date,
  lodging,
  ids,
});
const line = (stops) => tripRegionSummary(tindex, stops);

test("tripRegionSummary: 장소 없음", () => {
  const s = line([]);
  assert.equal(s.full, "장소를 더하면 나라가 보여요");
  assert.equal(s.short, "장소를 더하면 나라가 보여요");
  assert.deepEqual(s.countries, []);
  assert.equal(s.mainCountryCode, null);
});

test("tripRegionSummary: 해외 한 나라 여러 도", () => {
  const s = line([stop("a", "1", where.fukuoka), stop("b", "2", where.oita)]);
  assert.equal(s.full, "일본 · 후쿠오카현, 오이타현");
  assert.equal(s.mainCountryCode, "JP");
});

test("tripRegionSummary: 여러 나라 들른 순서", () => {
  const s = line([
    stop("a", "1", where.bangkok),
    stop("b", "2", where.siemreap),
  ]);
  assert.equal(s.full, "태국 · 방콕, 캄보디아 · 시엠레아프");
  assert.deepEqual(s.countries, ["TH", "KH"]);
});

test("tripRegionSummary: 국내 도·광역시", () => {
  assert.equal(
    line([
      stop("a", "1", where.busan),
      stop("b", "2", where.gangneung),
      stop("c", "3", where.sokcho),
    ]).full,
    "부산, 강원특별자치도 · 강릉, 속초",
  );
  assert.equal(
    line([stop("a", "1", where.busan), stop("b", "1", where.gijang)]).full,
    "부산 · 기장",
  );
});

test("tripRegionSummary: 같은 장소 여러 번은 한 번", () => {
  const s = line([
    stop("a", "1", where.fukuoka),
    stop("a", "3", where.fukuoka),
    stop("a", "3", where.fukuoka, true),
    stop("b", "2", where.bangkok),
  ]);
  assert.equal(s.full, "일본 · 후쿠오카현, 태국 · 방콕");
  assert.equal(s.mainCountryCode, "JP"); // 장소 수: 1 대 1, 먼저 나온 나라
});

test("tripRegionSummary: 도 모름", () => {
  assert.equal(
    line([stop("a", "1", where.jpOnly), stop("b", "1", where.fukuoka)]).full,
    "일본 · 후쿠오카현",
  );
  assert.equal(line([stop("a", "1", where.jpOnly)]).full, "일본");
  assert.equal(line([stop("a", "1", where.krOnly)]).full, "한국");
  assert.equal(line([stop("a", "1", where.singapore)]).full, "싱가포르");
});

test("tripRegionSummary: 나라 모름만", () => {
  const s = line([stop("a", "1", where.unknown)]);
  assert.equal(s.full, "지역 모름");
  assert.equal(s.short, "지역 모름");
  assert.equal(s.mainCountryCode, null);
  assert.deepEqual(s.countries, []);
});

test("tripRegionSummary: 한국 공항과 해외 같은 날", () => {
  const s = line([
    stop("a", "1", where.incheon),
    stop("b", "1", where.fukuoka),
  ]);
  assert.equal(s.full, "일본 · 후쿠오카현");
  assert.deepEqual(s.countries, ["JP"]);
  assert.equal(s.mainCountryCode, "JP");
});

test("tripRegionSummary: 한국 공항만 있는 날", () => {
  const s = line([
    stop("a", "1", where.incheon),
    stop("b", "2", where.fukuoka),
    stop("c", "2", where.oita),
  ]);
  assert.equal(s.full, "일본 · 후쿠오카현, 오이타현");
});

test("tripRegionSummary: 한국 국내 이틀 + 해외", () => {
  const s = line([
    stop("a", "1", where.busan),
    stop("b", "1", where.busan),
    stop("c", "3", where.fukuoka),
  ]);
  assert.equal(s.full, "한국 · 부산, 일본 · 후쿠오카현");
  assert.deepEqual(s.countries, ["KR", "JP"]);
});

test("tripRegionSummary: 한국 숙소", () => {
  const s = line([
    stop("a", "1", where.incheon),
    stop("b", "1", where.fukuoka),
    stop("c", "1", where.gangneung, true),
  ]);
  assert.equal(s.full, "한국 · 인천, 강원특별자치도, 일본 · 후쿠오카현");
});

test("tripRegionSummary: 한국 나라 모르는 장소가 섞인 날", () => {
  const s = line([
    stop("a", "1", where.busan),
    stop("b", "1", where.busan),
    stop("c", "1", where.unknown),
    stop("d", "3", where.fukuoka),
  ]);
  assert.equal(s.full, "한국 · 부산, 일본 · 후쿠오카현");
});

test("tripRegionSummary: 줄이기", () => {
  const s = line([
    stop("a", "1", where.fukuoka),
    stop("b", "2", where.oita),
    stop("c", "3", where.kumamoto),
    stop("d", "4", where.saga),
    stop("e", "5", where.bangkok),
  ]);
  assert.equal(s.short, "일본 · 후쿠오카현, 오이타현, 구마모토현 외 2곳");
  assert.equal(
    s.full,
    "일본 · 후쿠오카현, 오이타현, 구마모토현, 사가현, 태국 · 방콕",
  );
});

test("tripRegionSummary: 국내 줄이기는 도·광역시 이름을 센다(시군은 세지 않음)", () => {
  const s = line([
    stop("a", "1", where.gangneung),
    stop("b", "1", where.sokcho),
    stop("c", "2", where.yangyang),
    stop("d", "3", where.gyeongju),
    stop("e", "4", where.busan),
    stop("f", "5", where.yeosu),
  ]);
  assert.equal(
    s.full,
    "강원특별자치도 · 강릉, 속초, 양양, 경상북도 · 경주, 부산, 전라남도 · 여수",
  );
  assert.equal(
    s.short,
    "강원특별자치도 · 강릉, 속초, 양양, 경상북도 · 경주, 부산 외 1곳",
  );
});

test("tripRegionSummary: 국내 이름이 3개 이하면 줄이지 않는다", () => {
  const s = line([
    stop("a", "1", where.gangneung),
    stop("b", "1", where.sokcho),
    stop("c", "2", where.yangyang),
    stop("d", "3", where.gyeongju),
    stop("e", "4", where.busan),
  ]);
  assert.equal(s.short, s.full);
});

test("tripRegionSummary: 같은 장소가 한 날 두 번이면 한 곳으로 센다", () => {
  const twice = line([
    stop("kr", "1", where.krOnly),
    stop("kr", "1", where.krOnly),
    stop("jp", "2", where.fukuoka),
  ]);
  assert.equal(twice.full, "일본 · 후쿠오카현");
  const distinct = line([
    stop("kr1", "1", where.krOnly),
    stop("kr2", "1", where.krOnly),
    stop("jp", "2", where.fukuoka),
  ]);
  assert.equal(distinct.full, "한국, 일본 · 후쿠오카현");
});

test("tripRegionSummary: 한국만 있는 여행은 한국을 지키고 나라만 아는 한국 장소는 섞인 여행에서 빠진다", () => {
  const all = line([stop("a", "1", where.krOnly)]);
  assert.equal(all.full, "한국");
  assert.deepEqual(all.countries, ["KR"]);
  const mixed = line([
    stop("a", "1", where.krOnly),
    stop("b", "2", where.fukuoka),
  ]);
  assert.equal(mixed.full, "일본 · 후쿠오카현");
  assert.deepEqual(mixed.countries, ["JP"]);
});

test("tripRegionSummary: 주 나라 같은 수", () => {
  assert.equal(
    line([stop("a", "1", where.bangkok), stop("b", "2", where.fukuoka)])
      .mainCountryCode,
    "TH",
  );
  assert.equal(
    line([
      stop("a", "1", where.bangkok),
      stop("b", "2", where.fukuoka),
      stop("c", "2", where.oita),
    ]).mainCountryCode,
    "JP",
  );
});

test("tripRegionSummary: 표에 없는 ID", () => {
  const s = line([
    stop("a", "1", ids("JP", "NEW_REGION", null)),
    stop("b", "1", where.fukuoka),
  ]);
  assert.deepEqual(s.unknownIds, ["NEW_REGION"]);
  assert.equal(s.full, "일본 · 후쿠오카현");
});

// --- 실제 표(region-table.ts) 확인 ---
import { REGION_ROWS } from "./region-table.ts";

const real = indexRegions(REGION_ROWS);
const startsWith = (prefix) => REGION_ROWS.find((r) => r[0].startsWith(prefix));
const parentName = (row) => REGION_ROWS.find((r) => r[0] === row[4])?.[3];

test("the real table has the 17 Korean provinces and metro cities", () => {
  const names = REGION_ROWS.filter(
    (r) => r[2] === "KR" && (r[1] === "region" || r[1] === "metro"),
  )
    .map((r) => r[3])
    .sort();
  assert.deepEqual(
    names,
    [
      "강원특별자치도",
      "경기도",
      "경상남도",
      "경상북도",
      "광주",
      "대구",
      "대전",
      "부산",
      "서울",
      "세종",
      "울산",
      "인천",
      "전라남도",
      "전북특별자치도",
      "제주특별자치도",
      "충청남도",
      "충청북도",
    ].sort(),
  );
});

test("the real table has exactly the five metro counties", () => {
  const metroIds = new Set(
    REGION_ROWS.filter((r) => r[1] === "metro").map((r) => r[0]),
  );
  const counties = REGION_ROWS.filter(
    (r) => r[1] === "city" && metroIds.has(r[4]),
  )
    .map((r) => r[3])
    .sort();
  assert.deepEqual(counties, ["강화", "기장", "달성", "옹진", "울주"].sort());
});

test("the real table names the ids seen in the 2026-12-01 tests", () => {
  assert.equal(startsWith("ChIJiY2WWew3")?.[3], "강원특별자치도");
  assert.equal(startsWith("ChIJJbF-93qB")?.[3], "후쿠오카현");
  assert.equal(startsWith("ChIJXbhMo3ZA")?.[3], "전북특별자치도");
  assert.equal(parentName(startsWith("ChIJy9IgWRsu")), "전라남도");
  assert.equal(parentName(startsWith("ChIJWXjSTYHT")), "경상북도");
  assert.equal(
    REGION_ROWS.find((r) => r[1] === "country" && r[2] === "KR")?.[3],
    "한국",
  );
});

test("every parent is in the real table and ids are unique", () => {
  const ids = new Set(REGION_ROWS.map((r) => r[0]));
  assert.equal(ids.size, REGION_ROWS.length);
  for (const r of REGION_ROWS) {
    if (r[4] !== null) assert.ok(ids.has(r[4]), `parent of ${r[0]}`);
  }
  assert.ok(real.byId.size > 3000);
});

test("the real table: one KR country row, one country row per code, parents exist, ids unique", () => {
  const countries = REGION_ROWS.filter((r) => r[1] === "country");
  assert.equal(countries.filter((r) => r[2] === "KR").length, 1);
  const codes = countries.map((r) => r[2]);
  assert.equal(new Set(codes).size, codes.length);
  const codeSet = new Set(codes);
  for (const r of REGION_ROWS) {
    if (r[1] === "region" || r[1] === "metro") {
      assert.ok(codeSet.has(r[2]), `country row for ${r[0]} (${r[2]})`);
    }
  }
  assert.equal(new Set(REGION_ROWS.map((r) => r[0])).size, REGION_ROWS.length);
});

// --- 다녀온 곳(#126) ---
const visit = (...trips) =>
  visitedPlaces(
    tindex,
    trips.map((stops, i) => ({ tripId: `t${i + 1}`, stops })),
  );

test("visited: 국내 도 여러 시·군", () => {
  const v = visit([
    stop("a", "1", where.gangneung),
    stop("b", "2", where.sokcho),
  ]);
  assert.equal(v.domestic[0].name, "강원특별자치도");
  assert.deepEqual(
    v.domestic[0].smalls.map((s) => s.name),
    ["강릉", "속초"],
  );
  assert.equal(v.domesticCount, 2);
  assert.equal(v.tripCount, 1);
});

test("visited: 광역시는 하나", () => {
  const v = visit([stop("a", "1", where.busan), stop("b", "2", where.gijang)]);
  const busan = v.domestic.find((b) => b.name === "부산");
  assert.equal(busan.divisible, false);
  assert.equal(busan.smalls.length, 0);
  assert.equal(v.domesticCount, 1);
});

test("visited: 두 여행이 같은 곳", () => {
  const v = visit(
    [stop("a", "1", where.sokcho), stop("b", "2", where.gangneung)],
    [stop("c", "1", where.gangneung)],
  );
  const gw = v.domestic[0];
  assert.equal(gw.smalls[0].name, "강릉");
  assert.equal(gw.smalls[0].tripIds.length, 2);
  assert.deepEqual(gw.tripIds, ["t1", "t2"]);
});

test("visited: 출국 공항 빠짐", () => {
  const v = visit([
    stop("공항", "1", where.incheon),
    stop("다자이후", "1", where.fukuoka),
  ]);
  assert.equal(v.domestic.length, 0);
  assert.equal(v.abroad[0].name, "일본");
  assert.equal(v.abroadCount, 1);
});

test("visited: 도가 없는 나라", () => {
  const v = visit([stop("a", "1", where.singapore)]);
  assert.equal(v.abroad[0].divisible, false);
  assert.equal(v.abroad[0].smalls.length, 0);
  assert.equal(v.abroadCount, 1);
  assert.equal(v.unknownPlaceCount, 0);
});

test("visited: 지역 모름", () => {
  const v = visit([
    stop("a", "1", where.fukuoka),
    stop("b", "2", where.jpOnly),
    stop("c", "3", where.unknown),
  ]);
  const jp = v.abroad[0];
  assert.deepEqual(jp.smalls.at(-1), {
    id: null,
    name: "지역 모름",
    tripIds: ["t1"],
  });
  assert.equal(jp.smalls[0].name, "후쿠오카현");
  assert.equal(v.unknownPlaceCount, 1);
  assert.equal(v.domestic.length + v.abroad.length, 1);
});

test("visited: 장소 없는 여행", () => {
  const v = visit([]);
  assert.equal(v.noPlaceTripCount, 1);
  assert.equal(v.tripCount, 0);
});

test("visited: 한국인데 도를 모르는 장소는 모름으로만 센다", () => {
  const v = visit([stop("a", "1", where.krOnly), stop("b", "2", where.krOnly)]);
  assert.equal(v.domestic.length, 0);
  assert.equal(v.unknownPlaceCount, 2);
  assert.equal(v.tripCount, 0);
  assert.equal(v.noPlaceTripCount, 0);
});

test("visited: 표에 없는 ID", () => {
  const v = visit([
    stop("a", "1", ids("KR", "KR_GW", "ZZ")),
    stop("b", "2", ids("KR", "KR_GW", "ZZ")),
  ]);
  assert.deepEqual(v.unknownIds, ["ZZ"]);
  assert.equal(v.domestic[0].smalls[0].name, "지역 모름");
});

test("visited: 해외 표에 없는 지역 ID", () => {
  const v = visit([stop("a", "1", ids("JP", "JP_ZZ", null))]);
  assert.deepEqual(v.unknownIds, ["JP_ZZ"]);
  assert.equal(v.abroad[0].smalls[0].id, null);
  assert.equal(v.abroad[0].smalls[0].name, "지역 모름");
  assert.equal(v.unknownPlaceCount, 0);
});

test("visited: 다른 나라 지역은 지역 모름", () => {
  const v = visit([stop("a", "1", ids("JP", "TH_BK", null))]);
  assert.equal(v.abroad[0].name, "일본");
  assert.equal(v.abroad[0].smalls[0].id, null);
  assert.equal(v.unknownPlaceCount, 0);
});

test("visited: 한국인데 지역이 다른 나라 것이면 큰 단위 없음", () => {
  const v = visit([stop("a", "1", ids("KR", "JP_FK", null))]);
  assert.equal(v.domestic.length, 0);
  assert.equal(v.tripCount, 0);
  assert.equal(v.unknownPlaceCount, 1);
});

test("visited: 횟수가 같으면 이름 순(해외)", () => {
  const v = visit([
    stop("a", "1", where.siemreap),
    stop("b", "2", where.bangkok),
    stop("c", "3", where.fukuoka),
    stop("d", "4", where.saga),
  ]);
  assert.deepEqual(
    v.abroad.map((b) => b.name),
    ["일본", "캄보디아", "태국"],
  );
  assert.deepEqual(
    v.abroad[0].smalls.map((s) => s.name),
    ["사가현", "후쿠오카현"],
  );
});

// --- 카카오 장소의 지역(#287 ③) ---
import { SGG_REGION_ROWS } from "./region-sgg.ts";
import { indexSggRegions, sggRegionIds } from "./regions.ts";

test("sggRegionIds: 표에 있는 코드는 도·시군", () => {
  const index = indexSggRegions([
    ["26710", "busan", "gijang"],
    ["26350", "busan", null],
  ]);
  assert.deepEqual(sggRegionIds(index, "kr", "26710"), {
    ids: {
      countryPlaceId: "kr",
      regionPlaceId: "busan",
      cityPlaceId: "gijang",
    },
    unknown: false,
  });
  assert.deepEqual(sggRegionIds(index, "kr", "26350").ids, {
    countryPlaceId: "kr",
    regionPlaceId: "busan",
    cityPlaceId: null,
  });
});

test("sggRegionIds: 코드 없음은 한국만(모름 아님), 표에 없는 코드는 unknown", () => {
  const index = indexSggRegions([]);
  assert.deepEqual(sggRegionIds(index, "kr", null), {
    ids: { countryPlaceId: "kr", regionPlaceId: null, cityPlaceId: null },
    unknown: false,
  });
  assert.equal(sggRegionIds(index, "kr", "99999").unknown, true);
});

test("sggRegionIds + 실제 표: 카카오 장소만 있는 국내 여행 한 줄", () => {
  const index = indexRegions(REGION_ROWS);
  const kr = REGION_ROWS.find((r) => r[1] === "country" && r[2] === "KR")[0];
  const sgg = indexSggRegions(SGG_REGION_ROWS);
  const stop = (placeId, code) => ({
    placeId,
    date: "2026-12-31",
    lodging: false,
    ids: sggRegionIds(sgg, kr, code).ids,
  });
  const summary = tripRegionSummary(index, [
    stop("a", "26350"),
    stop("b", "26710"),
  ]);
  assert.equal(summary.full, "부산 · 기장");
  assert.equal(summary.mainCountryCode, "KR");
  assert.equal(
    tripRegionSummary(index, [stop("a", null), stop("b", null)]).full,
    "한국",
  );
});

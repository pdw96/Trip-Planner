import assert from "node:assert/strict";
import { test } from "node:test";
import {
  indexRegions,
  isMetroCounty,
  isValidRegionPick,
  regionLabel,
  regionPickerOptions,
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

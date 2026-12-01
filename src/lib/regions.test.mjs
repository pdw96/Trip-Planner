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
  assert.deepEqual(regionLabel(index, ids("JP", "JP_FK", "X")), {
    countryCode: "JP",
    label: "일본 · 후쿠오카현",
    unknownIds: ["X"],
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

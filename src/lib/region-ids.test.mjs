import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_REGION_IDS,
  needsRegionCheck,
  pickRegionIds,
  REGION_RETRY_MS,
} from "./region-ids.ts";

const never = () => false;
const row = (placeId, ...types) => ({ placeId, types });

test("picks country, admin1 and locality ids", () => {
  // 경포해변 모양(2026-12-01 시험)
  const body = {
    results: [
      row("D", "political", "sublocality", "sublocality_level_2"),
      row("L", "locality", "political"),
      row("R", "administrative_area_level_1", "political"),
      row("C", "country", "political"),
    ],
  };
  assert.deepEqual(pickRegionIds(body, never), {
    ok: true,
    ids: { countryPlaceId: "C", regionPlaceId: "R", cityPlaceId: "L" },
  });
});

test("takes the first result of each type", () => {
  const body = {
    results: [
      row("L1", "locality", "political"),
      row("L2", "locality", "political"),
      row("C", "country", "political"),
    ],
  };
  const picked = pickRegionIds(body, never);
  assert.equal(picked.ok && picked.ids.cityPlaceId, "L1");
});

test("uses a metro county from sublocality_level_1", () => {
  // 기장 해동용궁사 모양
  const body = {
    results: [
      row("K", "political", "sublocality", "sublocality_level_1"),
      row("BUSAN_L", "locality", "political"),
      row("BUSAN_R", "administrative_area_level_1", "political"),
      row("C", "country", "political"),
    ],
  };
  assert.deepEqual(
    pickRegionIds(body, (id) => id === "K"),
    {
      ok: true,
      ids: { countryPlaceId: "C", regionPlaceId: "BUSAN_R", cityPlaceId: "K" },
    },
  );
  const plain = pickRegionIds(body, never);
  assert.equal(plain.ok && plain.ids.cityPlaceId, "BUSAN_L");
});

test("keeps only the country when no region rows come back", () => {
  // 해운대해수욕장 모양
  const body = {
    results: [
      row("S", "street_address"),
      row("P", "postal_code"),
      row("C", "country", "political"),
    ],
  };
  assert.deepEqual(pickRegionIds(body, never), {
    ok: true,
    ids: { countryPlaceId: "C", regionPlaceId: null, cityPlaceId: null },
  });
});

test("an empty answer is a checked empty answer", () => {
  // v4 는 결과가 없으면 results 를 빼고 {} 를 준다.
  assert.deepEqual(pickRegionIds({}, never), {
    ok: true,
    ids: EMPTY_REGION_IDS,
  });
  assert.deepEqual(pickRegionIds({ results: [] }, never), {
    ok: true,
    ids: EMPTY_REGION_IDS,
  });
});

test("malformed bodies fail", () => {
  for (const body of [null, "x", [], { results: "x" }]) {
    assert.deepEqual(pickRegionIds(body, never), { ok: false });
  }
});

test("ignores rows without a string placeId or types", () => {
  const body = {
    results: [
      { placeId: 7, types: ["country"] },
      { placeId: "X" },
      null,
      row("C", "country", "political"),
    ],
  };
  const picked = pickRegionIds(body, never);
  assert.equal(picked.ok && picked.ids.countryPlaceId, "C");
});

test("needsRegionCheck follows the retry rule", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const base = {
    regionSource: null,
    regionCheckedAt: null,
    countryPlaceId: null,
    lat: 37.8,
    lng: 128.9,
  };
  const hoursAgo = (h) => new Date(now.getTime() - h * 60 * 60 * 1000);
  assert.equal(REGION_RETRY_MS, 24 * 60 * 60 * 1000);
  assert.equal(needsRegionCheck({ ...base, regionSource: "user" }, now), false);
  assert.equal(needsRegionCheck({ ...base, lat: null }, now), false);
  assert.equal(needsRegionCheck({ ...base, lng: null }, now), false);
  assert.equal(needsRegionCheck(base, now), true);
  assert.equal(
    needsRegionCheck(
      { ...base, countryPlaceId: "C", regionCheckedAt: hoursAgo(24 * 730) },
      now,
    ),
    false,
  );
  assert.equal(
    needsRegionCheck({ ...base, regionCheckedAt: hoursAgo(25) }, now),
    true,
  );
  assert.equal(
    needsRegionCheck({ ...base, regionCheckedAt: hoursAgo(23) }, now),
    false,
  );
  // Google 이 답했는데 나라도 없었던 행(ZERO_RESULTS, source "google")은 다시 묻지 않는다(설계 §6.3).
  assert.equal(
    needsRegionCheck(
      { ...base, regionSource: "google", regionCheckedAt: hoursAgo(25) },
      now,
    ),
    false,
  );
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closedCovers,
  closedValue,
  MAX_SEEN_REGIONS,
  parseSeenRegions,
  regionLines,
} from "./region-confirm.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const entry = (placeId, over = {}) => ({
  placeId,
  countryPlaceId: "kr",
  regionPlaceId: "busan",
  cityPlaceId: null,
  ...over,
});

test("parseSeenRegions: 맞는 목록은 그대로", () => {
  assert.deepEqual(
    parseSeenRegions([entry(A), entry(B, { cityPlaceId: "x" })]),
    [entry(A), entry(B, { cityPlaceId: "x" })],
  );
});

test("parseSeenRegions: 하나라도 틀리면 null", () => {
  assert.equal(parseSeenRegions("x"), null);
  assert.equal(parseSeenRegions([]), null);
  assert.equal(parseSeenRegions([entry("not-uuid")]), null);
  assert.equal(parseSeenRegions([entry(A), entry(A)]), null);
  assert.equal(parseSeenRegions([entry(A, { regionPlaceId: null })]), null);
  assert.equal(parseSeenRegions([entry(A, { regionPlaceId: "" })]), null);
  assert.equal(parseSeenRegions([entry(A, { cityPlaceId: 3 })]), null);
  assert.equal(
    parseSeenRegions([entry(A, { countryPlaceId: "x".repeat(301) })]),
    null,
  );
  assert.equal(parseSeenRegions([null]), null);
});

test("parseSeenRegions: 상한을 넘으면 null", () => {
  const many = Array.from({ length: MAX_SEEN_REGIONS + 1 }, (_, i) =>
    entry(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`),
  );
  assert.equal(parseSeenRegions(many), null);
  assert.equal(parseSeenRegions(many.slice(1))?.length, MAX_SEEN_REGIONS);
});

test("regionLines: 장소가 많은 지역부터, 지역마다 이름표", () => {
  const e = (hint, label) => ({ hint, label });
  assert.deepEqual(
    regionLines([
      e("부산 기장", "아난티 코브"),
      e("부산", "해운대"),
      e("부산", "광안리"),
      e("경남 김해", "김해공항"),
    ]),
    [
      "부산 (해운대, 광안리)",
      "부산 기장 (아난티 코브)",
      "경남 김해 (김해공항)",
    ],
  );
  assert.deepEqual(regionLines([]), []);
});

test("regionLines: 이름표가 넷 이상이면 외 N곳", () => {
  const labels = ["가", "나", "다", "라", "마"];
  assert.deepEqual(
    regionLines(labels.map((label) => ({ hint: "부산", label }))),
    ["부산 (가, 나, 다 외 2곳)"],
  );
});

test("closedCovers: 접을 때 보이던 장소를 모두 덮을 때만", () => {
  const stored = closedValue([A, B]);
  assert.equal(closedCovers(stored, [A, B]), true);
  assert.equal(closedCovers(stored, [A]), true);
  assert.equal(closedCovers(closedValue([A]), [A, B]), false);
  assert.equal(closedCovers(null, [A]), false);
  assert.equal(closedCovers("{깨짐", [A]), false);
  assert.equal(closedCovers('{"a":1}', [A]), false);
});

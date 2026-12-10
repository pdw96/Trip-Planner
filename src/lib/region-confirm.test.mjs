import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_SEEN_REGIONS,
  parseSeenRegions,
  summarizeHints,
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

test("summarizeHints: 많은 지역부터", () => {
  assert.equal(
    summarizeHints(["부산 기장", "부산", "부산", "경남 김해", "부산"]),
    "부산 3곳 · 부산 기장 1곳 · 경남 김해 1곳",
  );
  assert.equal(summarizeHints([]), "");
});

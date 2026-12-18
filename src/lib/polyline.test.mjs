import assert from "node:assert/strict";
import { test } from "node:test";
import { decodePolyline, encodePolyline } from "./polyline.ts";

// Google 인코딩 폴리라인 알고리즘 문서의 예.
const SAMPLE = [
  { lat: 38.5, lng: -120.2 },
  { lat: 40.7, lng: -120.95 },
  { lat: 43.252, lng: -126.453 },
];

test("encodePolyline: 공식 예", () => {
  assert.equal(encodePolyline(SAMPLE), "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
});

test("decodePolyline: 공식 예를 되푼다", () => {
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), SAMPLE);
});

test("왕복: 소수 다섯째 자리까지", () => {
  const pts = [
    { lat: 35.15889, lng: 129.16033 },
    { lat: 35.15912, lng: 129.16001 },
    { lat: 35.1, lng: 129.2 },
  ];
  assert.deepEqual(decodePolyline(encodePolyline(pts)), pts);
});

test("빈 목록·빈 글자", () => {
  assert.equal(encodePolyline([]), "");
  assert.deepEqual(decodePolyline(""), []);
});

test("decodePolyline: 끝이 잘린 글자는 온전한 점까지만", () => {
  const full = encodePolyline(SAMPLE);
  assert.deepEqual(decodePolyline(full.slice(0, -1)), SAMPLE.slice(0, 2));
});

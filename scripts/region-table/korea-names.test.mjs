import assert from "node:assert/strict";
import { test } from "node:test";
import { cityName, METRO, sidoName } from "./korea-names.mjs";

test("sidoName: 12(전남광주)는 시군구로 나눈다", () => {
  assert.equal(sidoName("12", "12210"), "광주");
  assert.equal(sidoName("12", "12710"), "전라남도");
});

test("sidoName: 통합 전 옛 코드(29 광주, 46 전남)", () => {
  assert.equal(sidoName("29", "29110"), "광주");
  assert.equal(sidoName("46", "46110"), "전라남도");
});

test("sidoName: 공식 이름", () => {
  assert.equal(sidoName("51", "51150"), "강원특별자치도");
});

test("cityName: 일반 시군", () => {
  assert.equal(cityName("수원시장안구", false), "수원");
  assert.equal(cityName("강릉시", false), "강릉");
});

test("cityName: 광역시는 군만, 자치구는 null", () => {
  assert.equal(cityName("기장군", true), "기장");
  assert.equal(cityName("해운대구", true), null);
});

test("METRO", () => {
  assert.ok(METRO.has("부산"));
});

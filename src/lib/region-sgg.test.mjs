import assert from "node:assert/strict";
import { test } from "node:test";
import { SGG_REGION_ROWS } from "./region-sgg.ts";
import { REGION_ROWS } from "./region-table.ts";

const byId = new Map(REGION_ROWS.map((r) => [r[0], r]));
const sgg = new Map(SGG_REGION_ROWS.map((r) => [r[0], r]));

// 코드 → "도 · 시군"(시군 없으면 도만), 지역 표의 이름으로.
function nameOf(code) {
  const row = sgg.get(code);
  if (!row) return null;
  const region = byId.get(row[1]);
  const city = row[2] === null ? null : byId.get(row[2]);
  return city ? `${region[3]} · ${city[3]}` : region[3];
}

test("모든 행: 도는 한국 도·광역시, 시군은 그 도 아래", () => {
  assert.ok(SGG_REGION_ROWS.length > 250);
  for (const [code, regionId, cityId] of SGG_REGION_ROWS) {
    assert.match(code, /^\d{5}$/);
    const region = byId.get(regionId);
    assert.ok(region, `${code} 도 없음`);
    assert.equal(region[2], "KR");
    assert.ok(region[1] === "region" || region[1] === "metro", code);
    if (cityId !== null) {
      const city = byId.get(cityId);
      assert.ok(city, `${code} 시군 없음`);
      assert.equal(city[1], "city");
      assert.equal(city[4], regionId, code);
    }
  }
});

test("광역시 자치구는 광역시만, 군은 광역시 · 군", () => {
  assert.equal(nameOf("26350"), "부산"); // 해운대구
  assert.equal(nameOf("26710"), "부산 · 기장");
  assert.equal(nameOf("11110"), "서울");
});

test("도 아래 일반구는 시로", () => {
  assert.equal(nameOf("41111"), "경기도 · 수원"); // 수원시 장안구
  assert.equal(nameOf("41590"), "경기도 · 화성"); // 개편 전
  assert.equal(nameOf("41591"), "경기도 · 화성"); // 화성시 만세구
});

test("2026 통합 전후 코드가 같은 지역", () => {
  assert.equal(nameOf("46110"), "전라남도 · 목포");
  assert.equal(nameOf("12110"), "전라남도 · 목포");
  assert.equal(nameOf("29110"), "광주");
  assert.equal(nameOf("12210"), "광주");
  assert.equal(nameOf("28110"), "인천"); // 옛 중구
  assert.equal(nameOf("28125"), "인천"); // 제물포구
});

test("지역 표의 구조를 따른다(군위군은 Google 이 경상북도 아래에 둔다)", () => {
  assert.equal(nameOf("27720"), "경상북도 · 군위");
});

test("제주", () => {
  assert.equal(nameOf("50110"), "제주특별자치도 · 제주");
});

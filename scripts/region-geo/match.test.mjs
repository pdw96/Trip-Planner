import assert from "node:assert/strict";
import { test } from "node:test";
import { matchKorea, matchOverseas } from "./match.mjs";

// 표 행: [placeId, 종류, 나라 코드, 이름, 위 ID]
const TABLE = [
  ["JP", "country", "JP", "일본", null],
  ["JP-tokyo", "region", "JP", "도쿄도", "JP"],
  ["JP-osaka", "region", "JP", "오사카부", "JP"],
  ["FR", "country", "FR", "프랑스", null],
  ["FR-a", "region", "FR", "같은 이름", "FR"],
  ["FR-b", "region", "FR", "같은 이름", "FR"],
  ["FR-idf", "region", "FR", "일드프랑스", "FR"],
  ["US", "country", "US", "미국", null],
];
const ne = (iso_a2, name_ko, extra = {}) => ({
  iso_a2,
  name_ko,
  name_en: `${name_ko}-en`,
  name: `${name_ko}-local`,
  iso_3166_2: `${iso_a2}-${name_ko}`,
  ne_id: Math.floor(Math.random() * 1e9),
  ...extra,
});

test("matchOverseas: 그 나라 region 이름 하나와 같으면 짝", () => {
  const tokyo = ne("JP", "도쿄도");
  const { byId, unmatched } = matchOverseas([tokyo], TABLE);
  assert.deepEqual(byId.get("JP-tokyo"), [tokyo]);
  assert.deepEqual(unmatched, []);
});

test("matchOverseas: name_ko 가 없으면 name_en, 그다음 name", () => {
  const a = { ...ne("JP", "x"), name_ko: "", name_en: "오사카부" };
  const { byId } = matchOverseas([a], TABLE);
  assert.deepEqual(byId.get("JP-osaka"), [a]);
});

test("matchOverseas: 같은 나라에 같은 이름 표 행이 둘이면 unmatched", () => {
  const a = ne("FR", "같은 이름");
  const { byId, unmatched } = matchOverseas([a], TABLE);
  assert.equal(byId.size, 0);
  assert.deepEqual(unmatched, [a]);
});

test("matchOverseas: 같은 나라에 같은 이름 NE 줄이 둘이어도 unmatched", () => {
  const a = ne("JP", "도쿄도");
  const b = ne("JP", "도쿄도");
  const { byId, unmatched } = matchOverseas([a, b], TABLE);
  assert.equal(byId.size, 0);
  assert.deepEqual(unmatched, [a, b]);
});

test("matchOverseas: 다른 나라의 같은 이름은 짝이 아니다", () => {
  const a = ne("US", "도쿄도");
  const { byId, unmatched } = matchOverseas([a], TABLE);
  assert.equal(byId.size, 0);
  assert.deepEqual(unmatched, [a]);
});

test("matchOverseas: country 행 이름과는 짝짓지 않는다", () => {
  const a = ne("JP", "일본");
  const { unmatched } = matchOverseas([a], TABLE);
  assert.deepEqual(unmatched, [a]);
});

test("matchOverseas: manual-pairs 가 이름 짝보다 앞선다(iso_3166_2, ne_id)", () => {
  const a = ne("JP", "도쿄도", { iso_3166_2: "JP-13" });
  const b = ne("FR", "같은 이름", { ne_id: 42 });
  const { byId, unmatched } = matchOverseas([a, b], TABLE, {
    "JP-13": "JP-osaka",
    42: "FR-idf",
  });
  assert.deepEqual(byId.get("JP-osaka"), [a]);
  assert.deepEqual(byId.get("FR-idf"), [b]);
  assert.equal(byId.has("JP-tokyo"), false);
  assert.deepEqual(unmatched, []);
});

test("matchOverseas: manual-pairs 는 ne_id 를 먼저 본다", () => {
  const a = ne("JP", "도쿄도", { iso_3166_2: "77", ne_id: 1 });
  const b = ne("JP", "오사카부", { iso_3166_2: "JP-27", ne_id: 77 });
  const { byId } = matchOverseas([a, b], TABLE, { 77: "FR-idf" });
  assert.deepEqual(byId.get("FR-idf"), [b]);
  assert.deepEqual(byId.get("JP-tokyo"), [a]);
});

test("matchOverseas: iso_3166_2 키는 그 코드의 NE 줄이 하나일 때만", () => {
  const a = ne("JP", "도쿄도", { iso_3166_2: "JP-X" });
  const b = ne("JP", "오사카부", { iso_3166_2: "JP-X" });
  assert.throws(() => matchOverseas([a, b], TABLE, { "JP-X": "JP-osaka" }));
});

test("matchOverseas: 어느 줄에도 맞지 않는 manual-pairs 키는 오류", () => {
  const a = ne("JP", "도쿄도");
  assert.throws(() => matchOverseas([a], TABLE, { "JP-99": "JP-osaka" }));
});

test("matchOverseas: manual-pairs 가 표에 없는 ID 면 오류", () => {
  const a = ne("JP", "도쿄도", { iso_3166_2: "JP-13" });
  assert.throws(() => matchOverseas([a], TABLE, { "JP-13": "없는 ID" }));
});

const KR_TABLE = [
  ["KR", "country", "KR", "한국", null],
  ["gg", "region", "KR", "경기도", "KR"],
  ["busan", "metro", "KR", "부산", "KR"],
  ["gwangju", "metro", "KR", "광주", "KR"],
  ["jn", "region", "KR", "전라남도", "KR"],
  ["suwon", "city", "KR", "수원", "gg"],
  ["gijang", "city", "KR", "기장", "busan"],
  ["mokpo", "city", "KR", "목포", "jn"],
  // 다른 도의 같은 이름 시는 짝이 아니다
  ["other-suwon", "city", "KR", "수원", "jn"],
];
const sgg = (code, sido, sggnm) => ({ sgg: code, sido, sggnm });

test("matchKorea: 수원 4구 → 한 시 ID, 경기도 units 에도", () => {
  const units = ["41111", "41113", "41115", "41117"].map((c, i) =>
    sgg(c, "41", `수원시${["장안", "권선", "팔달", "영통"][i]}구`),
  );
  const r = matchKorea(units, KR_TABLE);
  assert.deepEqual(r.parts.get("suwon"), units);
  assert.deepEqual(r.units.get("gg"), units);
  assert.deepEqual(r.missing, []);
});

test("matchKorea: 광역시 아래 군(기장군)은 parts 에 없다", () => {
  const u = sgg("26710", "26", "기장군");
  const r = matchKorea([u], KR_TABLE);
  assert.equal(r.parts.size, 0);
  assert.deepEqual(r.units.get("busan"), [u]);
  assert.deepEqual(r.missing, []);
});

test("matchKorea: 자치구(해운대구)는 부산 units 에만", () => {
  const u = sgg("26350", "26", "해운대구");
  const r = matchKorea([u], KR_TABLE);
  assert.deepEqual([...r.units.keys()], ["busan"]);
  assert.equal(r.parts.size, 0);
  assert.deepEqual(r.missing, []);
});

test("matchKorea: 12(전남광주)는 광주와 전라남도로 나눈다", () => {
  const gu = sgg("12210", "12", "동구");
  const mokpo = sgg("12710", "12", "목포시");
  const r = matchKorea([gu, mokpo], KR_TABLE);
  assert.deepEqual(r.units.get("gwangju"), [gu]);
  assert.deepEqual(r.units.get("jn"), [mokpo]);
  assert.deepEqual(r.parts.get("mokpo"), [mokpo]);
});

test("matchKorea: 표에 없는 시는 missing", () => {
  const u = sgg("41999", "41", "없는시");
  const r = matchKorea([u], KR_TABLE);
  assert.deepEqual(r.units.get("gg"), [u]);
  assert.equal(r.parts.size, 0);
  assert.deepEqual(r.missing, ["41999 없는시"]);
});

test("matchKorea: 표에 없는 도는 missing", () => {
  const u = sgg("50110", "50", "제주시");
  const r = matchKorea([u], KR_TABLE);
  assert.equal(r.units.size, 0);
  assert.deepEqual(r.missing, ["50110 제주시"]);
});

test("matchKorea: 광역시 군인데 표가 도 아래에 둔 군(군위)은 표를 따른다", () => {
  const table = [
    ...KR_TABLE,
    ["daegu", "metro", "KR", "대구", "KR"],
    ["gb", "region", "KR", "경상북도", "KR"],
    ["gunwi", "city", "KR", "군위", "gb"],
  ];
  const u = sgg("27720", "27", "군위군");
  const r = matchKorea([u], table);
  assert.deepEqual(r.units.get("gb"), [u]);
  assert.equal(r.units.has("daegu"), false);
  assert.deepEqual(r.parts.get("gunwi"), [u]);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.moved, ["27720 군위군 → 경상북도"]);
});

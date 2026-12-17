import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_TRIP_FIELDS,
  isValidIsoDate,
  KIND_VALUES,
  lastAllowedEnd,
  parseTripInput,
  parseTripKind,
} from "./trip-input.ts";
import { TRIP_KINDS } from "./trip-kind.ts";

const valid = {
  title: "겨울 휴가",
  startDate: "2026-12-20",
  endDate: "2026-12-23",
  notes: "",
};

function errorsOf(raw) {
  const result = parseTripInput(raw);
  assert.equal(result.ok, false);
  return result.errors;
}

test("accepts valid input", () => {
  assert.deepEqual(parseTripInput(valid), {
    ok: true,
    value: { ...valid, notes: null },
  });
});

test("trims values", () => {
  const result = parseTripInput({
    ...valid,
    title: "  겨울 휴가 ",
    notes: " 메모 ",
  });
  assert.deepEqual(result, {
    ok: true,
    value: { ...valid, notes: "메모" },
  });
});

test("whitespace-only fields", () => {
  const errors = errorsOf({ ...valid, title: "   " });
  assert.equal(errors.title, "여행 이름을 입력해 주세요.");

  const result = parseTripInput({ ...valid, notes: "  \n " });
  assert.equal(result.ok, true);
  assert.equal(result.value.notes, null);
});

test("length limits", () => {
  assert.equal(parseTripInput({ ...valid, title: "가".repeat(100) }).ok, true);
  assert.equal(
    errorsOf({ ...valid, title: "가".repeat(101) }).title,
    "100자 이하로 입력해 주세요.",
  );
  assert.equal(parseTripInput({ ...valid, notes: "가".repeat(2000) }).ok, true);
  assert.equal(
    errorsOf({ ...valid, notes: "가".repeat(2001) }).notes,
    "2000자 이하로 입력해 주세요.",
  );
  assert.equal(parseTripInput({ ...valid, title: "😀".repeat(100) }).ok, true);
});

test("missing dates", () => {
  assert.equal(
    errorsOf({ ...valid, startDate: "" }).startDate,
    "시작 날짜를 입력해 주세요.",
  );
  assert.equal(
    errorsOf({ ...valid, endDate: "" }).endDate,
    "끝 날짜를 입력해 주세요.",
  );
});

test("rejects impossible dates", () => {
  for (const date of ["2026-02-30", "2026-13-01", "2026-2-3", "2026/12/20"]) {
    const errors = errorsOf({ ...valid, startDate: date, endDate: date });
    assert.equal(errors.startDate, "날짜를 올바르게 입력해 주세요.", date);
    assert.equal(errors.endDate, "날짜를 올바르게 입력해 주세요.", date);
  }
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("2027-02-29"), false);
});

test("end before start", () => {
  const errors = errorsOf({
    ...valid,
    startDate: "2026-12-23",
    endDate: "2026-12-20",
  });
  assert.equal(errors.endDate, "끝 날짜는 시작 날짜와 같거나 그 뒤여야 해요.");
  assert.equal(errors.startDate, undefined);

  assert.equal(
    parseTripInput({ ...valid, startDate: "2026-12-20", endDate: "2026-12-20" })
      .ok,
    true,
  );
});

test("reports every field at once", () => {
  const errors = errorsOf(EMPTY_TRIP_FIELDS);
  assert.deepEqual(Object.keys(errors).sort(), [
    "endDate",
    "startDate",
    "title",
  ]);
});

test("destination and country code are no longer part of the input", () => {
  const result = parseTripInput({
    ...valid,
    destination: "오사카",
    countryCode: "JP",
  });
  assert.equal(result.ok, true);
  assert.equal("destination" in result.value, false);
  assert.equal("countryCode" in result.value, false);
  assert.equal("destination" in EMPTY_TRIP_FIELDS, false);
  assert.equal("countryCode" in EMPTY_TRIP_FIELDS, false);
});

test("lastAllowedEnd is the 365th day", () => {
  assert.equal(lastAllowedEnd("2027-01-01"), "2027-12-31");
  assert.equal(lastAllowedEnd("2028-01-01"), "2028-12-30"); // 윤년
  assert.equal(lastAllowedEnd("2026-12-31"), "2027-12-30");
  assert.equal(lastAllowedEnd("9999-06-01"), "9999-12-31"); // 9999년 상한
});

test("parseTripInput accepts 365 days", () => {
  const r = parseTripInput({
    title: "길게",
    startDate: "2027-01-01",
    endDate: "2027-12-31",
    notes: "",
  });
  assert.equal(r.ok, true);
});

test("parseTripInput rejects 366 days", () => {
  const r = parseTripInput({
    title: "길게",
    startDate: "2028-01-01",
    endDate: "2028-12-31",
    notes: "",
  });
  assert.equal(r.ok, false);
  assert.equal(r.errors.endDate, "여행 기간은 최대 365일이에요.");
});

const KIND_ERROR = "국내 여행인지 해외 여행인지 골라 주세요.";

test("parseTripKind requires a valid kind when required", () => {
  assert.deepEqual(parseTripKind("", true), { ok: false, error: KIND_ERROR });
  assert.deepEqual(parseTripKind("both", true), {
    ok: false,
    error: KIND_ERROR,
  });
  assert.deepEqual(parseTripKind("domestic", true), {
    ok: true,
    kind: "domestic",
  });
  assert.deepEqual(parseTripKind("overseas", true), {
    ok: true,
    kind: "overseas",
  });
});

test("parseTripKind ignores the value when not required", () => {
  assert.deepEqual(parseTripKind("domestic", false), { ok: true, kind: null });
  assert.deepEqual(parseTripKind("", false), { ok: true, kind: null });
});

test("KIND_VALUES 는 trip-kind.ts 의 TRIP_KINDS 와 같다(순수 모듈이라 다시 적은 목록)", () => {
  assert.deepEqual([...KIND_VALUES], [...TRIP_KINDS]);
});

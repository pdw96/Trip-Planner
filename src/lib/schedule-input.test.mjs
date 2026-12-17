import assert from "node:assert/strict";
import { test } from "node:test";
import {
  KAKAO_PAGE_MAX,
  KAKAO_PLACE_ID_PATTERN,
  KAKAO_QUERY_MAX,
} from "./kakao-local.ts";
import {
  GOOGLE_PLACE_ID_PATTERN,
  PLACE_CATEGORIES,
  PLACE_LABEL_MAX,
} from "./place-input.ts";
import {
  EMPTY_SCHEDULE_FIELDS,
  parseScheduleInput,
  SCHEDULE_GOOGLE_LABEL_MAX,
  SCHEDULE_GOOGLE_PLACE_ID_PATTERN,
  SCHEDULE_KAKAO_PAGE_MAX,
  SCHEDULE_KAKAO_PLACE_ID_PATTERN,
  SCHEDULE_KAKAO_QUERY_MAX,
  SCHEDULE_PLACE_CATEGORIES,
  WHO_INVALID,
} from "./schedule-input.ts";

const range = { startDate: "2026-12-03", endDate: "2026-12-05" };
const valid = {
  date: "2026-12-04",
  time: "09:30",
  title: "박물관",
  place: "",
  placeId: "",
  memo: "",
  googlePlaceId: "",
  googleLabel: "",
  googleCategory: "",
  kakaoPlaceId: "",
  kakaoQuery: "",
  kakaoPage: "",
  kakaoLabel: "",
  kakaoCategory: "",
  estimateAmount: "",
  estimateCurrency: "",
  actualAmount: "",
  actualCurrency: "",
  actualPaidOn: "",
  actualRate: "",
  who: "",
};

const googlePick = {
  googlePlaceId: "ChIJabc",
  googleLabel: "시부야 스카이",
  googleCategory: "sight",
};

const kakaoPick = {
  kakaoPlaceId: "8130213",
  kakaoQuery: "경복궁",
  kakaoPage: "2",
  kakaoLabel: "경복궁",
  kakaoCategory: "sight",
};

function errorsOf(raw, allowed = range) {
  const result = parseScheduleInput(raw, allowed);
  assert.equal(result.ok, false);
  return result.errors;
}

function isOk(raw, allowed = range) {
  return parseScheduleInput(raw, allowed).ok;
}

test("empty fields are all blank", () => {
  assert.deepEqual(EMPTY_SCHEDULE_FIELDS, {
    date: "",
    time: "",
    title: "",
    place: "",
    placeId: "",
    memo: "",
    googlePlaceId: "",
    googleLabel: "",
    googleCategory: "",
    kakaoPlaceId: "",
    kakaoQuery: "",
    kakaoPage: "",
    kakaoLabel: "",
    kakaoCategory: "",
    estimateAmount: "",
    estimateCurrency: "",
    actualAmount: "",
    actualCurrency: "",
    actualPaidOn: "",
    actualRate: "",
    mineEstimateAmount: "",
    mineEstimateCurrency: "",
    mineActualAmount: "",
    mineActualCurrency: "",
    mineActualPaidOn: "",
    mineActualRate: "",
    who: "",
  });
});

test("accepts valid input", () => {
  assert.deepEqual(parseScheduleInput(valid, range), {
    ok: true,
    value: {
      date: "2026-12-04",
      time: "09:30",
      title: "박물관",
      place: null,
      placeId: null,
      memo: null,
      google: null,
      kakao: null,
      mine: false,
    },
  });
});

test("trims and nulls optional fields", () => {
  const result = parseScheduleInput(
    { ...valid, time: "", title: " a ", place: "  역  ", memo: "   " },
    range,
  );
  assert.deepEqual(result, {
    ok: true,
    value: {
      date: "2026-12-04",
      time: null,
      title: "a",
      place: "역",
      placeId: null,
      memo: null,
      google: null,
      kakao: null,
      mine: false,
    },
  });
});

test("title or place is required", () => {
  assert.equal(
    errorsOf({ ...valid, title: "   " }).title,
    "제목이나 장소를 적어 주세요.",
  );
});

test("title is optional when a place is given", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.equal(
    parseScheduleInput({ ...valid, title: "", place: "역" }, range).value.title,
    null,
  );
  assert.equal(isOk({ ...valid, title: "", placeId: id }), true);
  assert.equal(isOk({ ...valid, title: "", ...googlePick }), true);
});

test("google pick wins over placeId and place text", () => {
  const result = parseScheduleInput(
    {
      ...valid,
      placeId: "123e4567-e89b-12d3-a456-426614174000",
      place: "x".repeat(300),
      googlePlaceId: " ChIJabc ",
      googleLabel: " 시부야 스카이 ",
      googleCategory: "sight",
    },
    range,
  );
  assert.deepEqual(result.value.google, {
    googlePlaceId: "ChIJabc",
    label: "시부야 스카이",
    category: "sight",
  });
  assert.equal(result.value.placeId, null);
  assert.equal(result.value.place, null);
});

test("rejects a bad google pick", () => {
  for (const bad of [
    { googlePlaceId: "a/b" },
    { googleLabel: "" },
    { googleLabel: "가".repeat(101) },
    { googleCategory: "shop" },
  ]) {
    assert.equal(
      errorsOf({ ...valid, ...googlePick, ...bad }).place,
      "장소를 찾지 못했어요. 다시 검색해 주세요.",
      JSON.stringify(bad),
    );
  }
});

test("google place rules match place-input", () => {
  assert.deepEqual([...SCHEDULE_PLACE_CATEGORIES], [...PLACE_CATEGORIES]);
  assert.equal(SCHEDULE_GOOGLE_LABEL_MAX, PLACE_LABEL_MAX);
  assert.equal(
    SCHEDULE_GOOGLE_PLACE_ID_PATTERN.source,
    GOOGLE_PLACE_ID_PATTERN.source,
  );
});

test("kakao pick wins over google, placeId and place text (#287)", () => {
  const result = parseScheduleInput(
    {
      ...valid,
      ...googlePick,
      ...kakaoPick,
      kakaoQuery: " 경복궁 ",
      kakaoLabel: " 경복궁 ",
      placeId: "123e4567-e89b-12d3-a456-426614174000",
      place: "x".repeat(300),
    },
    range,
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.kakao, {
    kakaoPlaceId: "8130213",
    query: "경복궁",
    page: 2,
    label: "경복궁",
    category: "sight",
  });
  assert.equal(result.value.google, null);
  assert.equal(result.value.placeId, null);
  assert.equal(result.value.place, null);
});

test("title is optional when only a kakao place is given (#35, #287)", () => {
  const result = parseScheduleInput(
    { ...valid, title: "", ...kakaoPick },
    range,
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.title, null);
  assert.equal(result.value.kakao.kakaoPlaceId, "8130213");
});

test("rejects a bad kakao pick with the same message as google", () => {
  for (const bad of [
    { kakaoPage: "0" },
    { kakaoPage: "46" },
    { kakaoPage: "1.5" },
    { kakaoPlaceId: "abc" },
    { kakaoQuery: "   " },
    { kakaoQuery: "가".repeat(101) },
    { kakaoLabel: "" },
    { kakaoLabel: "가".repeat(101) },
    { kakaoCategory: "shop" },
  ]) {
    assert.equal(
      errorsOf({ ...valid, ...kakaoPick, ...bad }).place,
      "장소를 찾지 못했어요. 다시 검색해 주세요.",
      JSON.stringify(bad),
    );
  }
});

test("kakao place rules match kakao-local", () => {
  assert.equal(
    SCHEDULE_KAKAO_PLACE_ID_PATTERN.source,
    KAKAO_PLACE_ID_PATTERN.source,
  );
  assert.equal(SCHEDULE_KAKAO_QUERY_MAX, KAKAO_QUERY_MAX);
  assert.equal(SCHEDULE_KAKAO_PAGE_MAX, KAKAO_PAGE_MAX);
});

test("limits lengths", () => {
  assert.equal(
    errorsOf({ ...valid, title: "가".repeat(101) }).title,
    "100자 이하로 입력해 주세요.",
  );
  assert.equal(isOk({ ...valid, title: "😀".repeat(100) }), true);
  assert.equal(
    errorsOf({ ...valid, place: "가".repeat(201) }).place,
    "200자 이하로 입력해 주세요.",
  );
  assert.equal(
    errorsOf({ ...valid, memo: "가".repeat(2001) }).memo,
    "2000자 이하로 입력해 주세요.",
  );
});

test("validates time", () => {
  for (const time of ["24:00", "9:30", "12:60", "09:30:00", "ab"]) {
    assert.equal(
      errorsOf({ ...valid, time }).time,
      "시각을 올바르게 입력해 주세요.",
      time,
    );
  }
  assert.equal(isOk({ ...valid, time: "00:00" }), true);
  assert.equal(isOk({ ...valid, time: "23:59" }), true);
});

test("validates date in trip range", () => {
  for (const date of ["2026-12-02", "2026-12-06"]) {
    assert.equal(
      errorsOf({ ...valid, date }).date,
      "여행 기간 안의 날짜를 골라 주세요.",
      date,
    );
  }
  assert.equal(isOk({ ...valid, date: "2026-12-03" }), true);
  assert.equal(isOk({ ...valid, date: "2026-12-05" }), true);
  for (const date of ["2026-02-30", ""]) {
    assert.equal(
      errorsOf({ ...valid, date }).date,
      "날짜를 올바르게 입력해 주세요.",
      date,
    );
  }
});

test("allows keeping an out-of-range current date", () => {
  const allowed = { ...range, currentDate: "2026-12-07" };
  assert.equal(isOk({ ...valid, date: "2026-12-07" }, allowed), true);
  assert.equal(
    errorsOf({ ...valid, date: "2026-12-08" }, allowed).date,
    "여행 기간 안의 날짜를 골라 주세요.",
  );
});

test("collects multiple errors", () => {
  const errors = errorsOf({ ...valid, title: "", time: "25:00" });
  assert.ok(errors.title);
  assert.ok(errors.time);
});

test("placeId: empty becomes null, uuid is kept, others are rejected", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.equal(parseScheduleInput(valid, range).value.placeId, null);
  assert.equal(
    parseScheduleInput({ ...valid, placeId: id }, range).value.placeId,
    id,
  );
  assert.equal(
    errorsOf({ ...valid, placeId: "not-a-uuid" }).place,
    "장소를 다시 골라 주세요.",
  );
});

test("금액 칸은 일정 검증이 보지 않는다(#14, 금액은 budget-input 이 검증)", () => {
  const result = parseScheduleInput(
    { ...valid, estimateAmount: "abc", actualAmount: "-1" },
    range,
  );
  assert.equal(result.ok, true);
  assert.equal("estimateAmount" in result.value, false);
});

test("who: 빈 값·all 은 모두(mine false), mine 은 내 일정", () => {
  for (const who of ["", "  ", "all"]) {
    assert.equal(
      parseScheduleInput({ ...valid, who }, range).value.mine,
      false,
      who,
    );
  }
  assert.equal(
    parseScheduleInput({ ...valid, who: "mine" }, range).value.mine,
    true,
  );
  assert.equal(
    parseScheduleInput({ ...valid, who: " mine " }, range).value.mine,
    true,
  );
});

test("who: 그 밖의 값은 필드 오류", () => {
  for (const bad of ["x", "Mine", "e2e-user-id"]) {
    const r = parseScheduleInput({ ...valid, who: bad }, range);
    assert.equal(r.ok, false, bad);
    assert.equal(r.errors.who, WHO_INVALID, bad);
  }
  assert.equal(WHO_INVALID, "모두의 일정인지 내 일정인지 다시 골라 주세요.");
});

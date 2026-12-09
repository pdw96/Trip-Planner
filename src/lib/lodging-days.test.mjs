import assert from "node:assert/strict";
import { test } from "node:test";
import { deletePlaceConfirmText, lodgingStartDays } from "./lodging-days.ts";

const night = (dayNumber, nightBaseId) => ({
  dayNumber,
  hasNight: true,
  nightBaseId,
});
const lastDay = (dayNumber, nightBaseId = null) => ({
  dayNumber,
  hasNight: false,
  nightBaseId,
});

test("이어진 날은 첫 일차만", () => {
  const days = [
    night(1, "A"),
    night(2, "A"),
    night(3, "X"),
    night(4, "X"),
    lastDay(5),
  ];
  assert.deepEqual(lodgingStartDays(days, "X"), [3]);
});

test("떨어진 구간은 각각의 첫 일차", () => {
  const days = [night(1, "X"), night(2, "Y"), night(3, "X"), lastDay(4)];
  assert.deepEqual(lodgingStartDays(days, "X"), [1, 3]);
});

test("숙소로 정하지 않은 장소는 빈 목록", () => {
  assert.deepEqual(lodgingStartDays([night(1, "A"), night(2, null)], "X"), []);
});

test("밤이 없는 날(마지막 날)은 세지 않는다", () => {
  assert.deepEqual(lodgingStartDays([night(1, "A"), lastDay(2, "X")], "X"), []);
});

test("확인 창 문구", () => {
  assert.equal(deletePlaceConfirmText([]), "이 장소를 삭제할까요?");
  assert.equal(
    deletePlaceConfirmText([3]),
    "이 장소를 삭제할까요?\n3일차부터 숙소가 비게 됩니다.",
  );
  assert.equal(
    deletePlaceConfirmText([3, 5]),
    "이 장소를 삭제할까요?\n3일차, 5일차부터 숙소가 비게 됩니다.",
  );
});

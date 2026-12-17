import assert from "node:assert/strict";
import { test } from "node:test";
import { scheduleDaysByPlace, splitByScheduled } from "./place-groups.ts";

const scheduledRow = (row) => row.days.length > 0;

test("splitByScheduled: 빈 목록", () => {
  assert.deepEqual(splitByScheduled([], scheduledRow), {
    unscheduled: [],
    scheduled: [],
  });
});

test("splitByScheduled: 일정 일차가 없으면 미지정, 있으면 지정 — 순서는 그대로", () => {
  const a = { id: "a", days: [] };
  const b = { id: "b", days: [2] };
  const c = { id: "c", days: [] };
  const d = { id: "d", days: [1, 3] };
  assert.deepEqual(splitByScheduled([a, b, c, d], scheduledRow), {
    unscheduled: [a, c],
    scheduled: [b, d],
  });
});

test("scheduleDaysByPlace: 모두의 일정은 place_id, 나만 일정은 같은 Google 장소로 센다", () => {
  const places = [
    { id: "p1", googlePlaceId: "g1", kakaoPlaceId: null },
    { id: "p2", googlePlaceId: "g2", kakaoPlaceId: null },
    { id: "p3", googlePlaceId: "g3", kakaoPlaceId: null },
  ];
  const dayNumberOf = new Map([
    ["2026-12-31", 1],
    ["2027-01-01", 2],
  ]);
  const items = [
    {
      date: "2027-01-01",
      placeId: "p1",
      forUserId: null,
      placeGoogleId: null,
      placeKakaoId: null,
    },
    {
      date: "2026-12-31",
      placeId: "p1",
      forUserId: null,
      placeGoogleId: null,
      placeKakaoId: null,
    },
    {
      date: "2026-12-31",
      placeId: null,
      forUserId: "u1",
      placeGoogleId: "g2",
      placeKakaoId: null,
    },
    // 남이 나를 함께 가는 사람으로 넣은 나만 일정(보이는 것만 들어온다)
    {
      date: "2027-01-01",
      placeId: null,
      forUserId: "u2",
      placeGoogleId: "g2",
      placeKakaoId: null,
    },
    // 여행 기간 밖
    {
      date: "2027-01-05",
      placeId: "p3",
      forUserId: null,
      placeGoogleId: null,
      placeKakaoId: null,
    },
    // 가 볼 곳에 없는 Google 장소의 나만 일정
    {
      date: "2026-12-31",
      placeId: null,
      forUserId: "u1",
      placeGoogleId: "gx",
      placeKakaoId: null,
    },
    // 장소 없는 나만 일정
    {
      date: "2026-12-31",
      placeId: null,
      forUserId: "u1",
      placeGoogleId: null,
      placeKakaoId: null,
    },
  ];
  assert.deepEqual(
    Object.fromEntries(scheduleDaysByPlace(items, places, dayNumberOf)),
    { p1: [1, 2], p2: [1, 2] },
  );
});

test("scheduleDaysByPlace: 카카오 장소는 척추 place_id 와 같은 카카오 id 의 나만 일정으로 센다(#287)", () => {
  const places = [
    { id: "k1", googlePlaceId: null, kakaoPlaceId: "111" },
    { id: "k2", googlePlaceId: null, kakaoPlaceId: "222" },
    { id: "g1", googlePlaceId: "g1", kakaoPlaceId: null },
  ];
  const dayNumberOf = new Map([
    ["2026-12-31", 1],
    ["2027-01-01", 2],
  ]);
  const items = [
    {
      date: "2026-12-31",
      placeId: "k1",
      forUserId: null,
      placeGoogleId: null,
      placeKakaoId: null,
    },
    // 같은 카카오 장소의 나만 일정
    {
      date: "2027-01-01",
      placeId: null,
      forUserId: "u1",
      placeGoogleId: null,
      placeKakaoId: "111",
    },
    {
      date: "2027-01-01",
      placeId: null,
      forUserId: "u2",
      placeGoogleId: null,
      placeKakaoId: "222",
    },
    // 가 볼 곳에 없는 카카오 장소의 나만 일정
    {
      date: "2026-12-31",
      placeId: null,
      forUserId: "u1",
      placeGoogleId: null,
      placeKakaoId: "999",
    },
  ];
  assert.deepEqual(
    Object.fromEntries(scheduleDaysByPlace(items, places, dayNumberOf)),
    { k1: [1, 2], k2: [2] },
  );
});

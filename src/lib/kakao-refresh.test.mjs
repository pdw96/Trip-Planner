import assert from "node:assert/strict";
import { test } from "node:test";
import {
  KAKAO_REFRESH_MAX_MISSES,
  KAKAO_RETRY_AGO_MS,
  kakaoFetchedAt,
  kakaoRefreshOutcome,
  needsKakaoBoneRefresh,
  needsKakaoRefresh,
  needsKakaoRegionCheck,
} from "./kakao-refresh.ts";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-18T00:00:00Z");
const ago = (days) => new Date(now.getTime() - days * DAY);

const place = (over = {}) => ({
  kakaoPlaceId: "123",
  kakaoName: "해운대암소갈비집",
  coordsFetchedAt: ago(31),
  kakaoMisses: null,
  lat: 35.16,
  lng: 129.16,
  ...over,
});

test("needsKakaoRefresh: 30일 넘으면", () => {
  assert.equal(needsKakaoRefresh(place(), now), true);
  assert.equal(
    needsKakaoRefresh(place({ coordsFetchedAt: ago(29) }), now),
    false,
  );
  assert.equal(
    needsKakaoRefresh(place({ coordsFetchedAt: ago(30) }), now),
    false,
  );
});

test("needsKakaoRefresh: 7번 연속 못 찾으면 그만", () => {
  assert.equal(KAKAO_REFRESH_MAX_MISSES, 7);
  assert.equal(needsKakaoRefresh(place({ kakaoMisses: 6 }), now), true);
  assert.equal(needsKakaoRefresh(place({ kakaoMisses: 7 }), now), false);
});

test("needsKakaoRefresh: Google 장소·좌표 없음·이름 없음은 묻지 않는다", () => {
  assert.equal(
    needsKakaoRefresh(place({ kakaoPlaceId: null, kakaoName: null }), now),
    false,
  );
  assert.equal(needsKakaoRefresh(place({ lat: null, lng: null }), now), false);
  assert.equal(needsKakaoRefresh(place({ kakaoName: "" }), now), false);
});

test("needsKakaoBoneRefresh", () => {
  const bone = (over = {}) => ({
    placeKakaoId: "9",
    placeCoordsFetchedAt: ago(31),
    placeLat: 35,
    placeLng: 129,
    ...over,
  });
  assert.equal(needsKakaoBoneRefresh(bone(), now), true);
  assert.equal(
    needsKakaoBoneRefresh(bone({ placeCoordsFetchedAt: ago(1) }), now),
    false,
  );
  assert.equal(needsKakaoBoneRefresh(bone({ placeKakaoId: null }), now), false);
  assert.equal(
    needsKakaoBoneRefresh(bone({ placeCoordsFetchedAt: null }), now),
    false,
  );
  assert.equal(needsKakaoBoneRefresh(bone({ placeLat: null }), now), false);
});

test("needsKakaoRegionCheck: 코드 없고 안 물었거나 하루 지남", () => {
  const p = (over = {}) => ({
    kakaoPlaceId: "1",
    krSggCode: null,
    regionCheckedAt: null,
    lat: 35,
    lng: 129,
    ...over,
  });
  assert.equal(needsKakaoRegionCheck(p(), now), true);
  assert.equal(
    needsKakaoRegionCheck(p({ regionCheckedAt: ago(0.5) }), now),
    false,
  );
  assert.equal(
    needsKakaoRegionCheck(p({ regionCheckedAt: ago(1.5) }), now),
    true,
  );
  assert.equal(needsKakaoRegionCheck(p({ krSggCode: "26350" }), now), false);
  assert.equal(needsKakaoRegionCheck(p({ kakaoPlaceId: null }), now), false);
  assert.equal(needsKakaoRegionCheck(p({ lat: null }), now), false);
});

test("kakaoRefreshOutcome: 같은 id 만", () => {
  const places = [
    { kakaoPlaceId: "1", name: "다른 집", lat: 35, lng: 129 },
    { kakaoPlaceId: "2", name: "새 이름", lat: 35.1, lng: 129.1 },
  ];
  assert.deepEqual(kakaoRefreshOutcome({ ok: true, places }, "2"), {
    kind: "found",
    name: "새 이름",
    lat: 35.1,
    lng: 129.1,
  });
  assert.deepEqual(kakaoRefreshOutcome({ ok: true, places }, "3"), {
    kind: "miss",
  });
  assert.deepEqual(kakaoRefreshOutcome({ ok: false }, "2"), { kind: "failed" });
});

test("kakaoFetchedAt", () => {
  const retry = new Date(now.getTime() - KAKAO_RETRY_AGO_MS);
  const found = { kind: "found", name: "a", lat: 1, lng: 1 };
  assert.deepEqual(kakaoFetchedAt(found, "place", now), now);
  assert.deepEqual(kakaoFetchedAt({ kind: "miss" }, "place", now), retry);
  assert.deepEqual(kakaoFetchedAt({ kind: "miss" }, "bone", now), now);
  assert.deepEqual(kakaoFetchedAt({ kind: "failed" }, "place", now), retry);
  assert.deepEqual(kakaoFetchedAt({ kind: "failed" }, "bone", now), retry);
});

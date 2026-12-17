import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isTripKind,
  kakaoMapsEnabledFor,
  placeProvider,
  placeSearchAvailable,
  placeSourceFit,
  showsNaverLinks,
  TRIP_KIND_LABELS,
} from "./trip-kind.ts";

test("placeProvider: 국내만 카카오", () => {
  assert.equal(placeProvider("domestic"), "kakao");
  assert.equal(placeProvider("overseas"), "google");
  assert.equal(placeProvider(null), "google");
});

test("showsNaverLinks: 종류가 없는 기존 여행만", () => {
  assert.equal(showsNaverLinks(null), true);
  assert.equal(showsNaverLinks("domestic"), false);
  assert.equal(showsNaverLinks("overseas"), false);
});

test("isTripKind", () => {
  assert.equal(isTripKind("domestic"), true);
  assert.equal(isTripKind("overseas"), true);
  assert.equal(isTripKind("both"), false);
  assert.equal(isTripKind(""), false);
  assert.equal(isTripKind(null), false);
});

test("TRIP_KIND_LABELS", () => {
  assert.deepEqual(TRIP_KIND_LABELS, {
    domestic: "국내 여행",
    overseas: "해외 여행",
  });
});

test("kakaoMapsEnabledFor: 프로덕션은 표지만, 그 밖은 개발 플래그도", () => {
  const f = kakaoMapsEnabledFor;
  assert.equal(
    f({ vercelEnv: "production", devFlag: "1", policyActive: false }),
    false,
  );
  assert.equal(
    f({ vercelEnv: "production", devFlag: undefined, policyActive: true }),
    true,
  );
  assert.equal(
    f({ vercelEnv: undefined, devFlag: "1", policyActive: false }),
    true,
  );
  assert.equal(
    f({ vercelEnv: "preview", devFlag: undefined, policyActive: false }),
    false,
  );
  assert.equal(
    f({ vercelEnv: undefined, devFlag: "0", policyActive: false }),
    false,
  );
});

test("placeSourceFit: 카카오 장소는 카카오 여행(국내)에만 맞는다", () => {
  assert.equal(placeSourceFit("kakao", true, false), "ok");
  assert.equal(placeSourceFit("google", true, false), "mismatch");
});

test("placeSourceFit: Google 장소는 카카오 여행(국내)에 맞지 않는다", () => {
  assert.equal(placeSourceFit("kakao", false, true), "mismatch");
  assert.equal(placeSourceFit("google", false, true), "ok");
});

test("placeSourceFit: 고른 장소가 없으면 어느 여행이든 맞다(직접 적은 장소)", () => {
  assert.equal(placeSourceFit("kakao", false, false), "ok");
  assert.equal(placeSourceFit("google", false, false), "ok");
});

test("placeSourceFit: 둘 다 오면 카카오 장소로 판단한다(일정 입력 검사가 카카오를 먼저 본다)", () => {
  assert.equal(placeSourceFit("kakao", true, true), "ok");
  assert.equal(placeSourceFit("google", true, true), "mismatch");
});

test("placeSearchAvailable: 카카오는 켜짐만, Google 은 브라우저 키만 본다", () => {
  for (const googleKey of [true, false]) {
    assert.equal(
      placeSearchAvailable("kakao", { kakaoSearch: true, googleKey }),
      true,
    );
    assert.equal(
      placeSearchAvailable("kakao", { kakaoSearch: false, googleKey }),
      false,
    );
  }
  for (const kakaoSearch of [true, false]) {
    assert.equal(
      placeSearchAvailable("google", { kakaoSearch, googleKey: true }),
      true,
    );
    assert.equal(
      placeSearchAvailable("google", { kakaoSearch, googleKey: false }),
      false,
    );
  }
});

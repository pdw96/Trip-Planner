import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isTripKind,
  kakaoMapsEnabledFor,
  placeProvider,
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

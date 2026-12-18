import assert from "node:assert/strict";
import { test } from "node:test";
import { kakaoMapConfig, kakaoSdkUrl } from "./kakao-map.ts";

test("kakaoSdkUrl: https, autoload=false, 키를 쿼리 값으로 감싼다", () => {
  assert.equal(
    kakaoSdkUrl("abc123"),
    "https://dapi.kakao.com/v2/maps/sdk.js?appkey=abc123&autoload=false",
  );
  assert.equal(
    kakaoSdkUrl("a&b=c"),
    "https://dapi.kakao.com/v2/maps/sdk.js?appkey=a%26b%3Dc&autoload=false",
  );
});

test("kakaoMapConfig: 켜졌고 키가 있을 때만 지도를 띄운다", () => {
  assert.deepEqual(kakaoMapConfig({ enabled: true, jsKey: "k" }), {
    jsKey: "k",
  });
  assert.deepEqual(kakaoMapConfig({ enabled: true, jsKey: " k " }), {
    jsKey: "k",
  });
  assert.equal(kakaoMapConfig({ enabled: false, jsKey: "k" }), null);
  assert.equal(kakaoMapConfig({ enabled: true, jsKey: undefined }), null);
  assert.equal(kakaoMapConfig({ enabled: true, jsKey: "  " }), null);
});

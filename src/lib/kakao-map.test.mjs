import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendKakaoSdkScript,
  kakaoMapConfig,
  kakaoSdkUrl,
} from "./kakao-map.ts";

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

test("카카오 SDK 스크립트는 삽입 전에 문서의 nonce를 쓰고 실패한 요소를 지운다", () => {
  const appended = [];
  let nonce = "document-nonce";
  const doc = {
    createElement(tag) {
      assert.equal(tag, "script");
      return {
        remove() {
          this.removed = true;
        },
      };
    },
    querySelector(selector) {
      assert.equal(selector, "script[nonce]");
      return nonce ? { nonce, getAttribute: () => "" } : null;
    },
    head: {
      appendChild(script) {
        appended.push(script);
        assert.equal(script.nonce, nonce);
        assert.equal(script.src, kakaoSdkUrl("fixture"));
        assert.equal(script.async, true);
      },
    },
  };
  let calls = 0;
  appendKakaoSdkScript(doc, "fixture", assert.fail, () => {
    assert.equal(appended[0].removed, true);
    calls++;
  });
  appended[0].onerror();
  assert.equal(calls, 1);

  nonce = undefined;
  appendKakaoSdkScript(doc, "fixture", () => calls++, assert.fail);
  appended[1].onload();
  assert.equal(calls, 2);
  assert.notEqual(appended[0], appended[1]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseKakaoRegionCode } from "./kakao-region.ts";

const doc = (region_type, code) => ({
  region_type,
  address_name: "경기도 성남시 분당구 삼평동",
  region_1depth_name: "경기도",
  region_2depth_name: "성남시 분당구",
  region_3depth_name: "삼평동",
  region_4depth_name: "",
  code,
  x: 127.1,
  y: 37.4,
});

test("공식 문서 예: 행정동 코드 앞 5자리", () => {
  const body = {
    meta: { total_count: 2 },
    documents: [doc("B", "4113510900"), doc("H", "4113565500")],
  };
  assert.equal(parseKakaoRegionCode(body), "41135");
});

test("행정동이 없으면 법정동", () => {
  assert.equal(
    parseKakaoRegionCode({ documents: [doc("B", "2635010500")] }),
    "26350",
  );
});

test("문서 없음(바다)·모양 틀림은 null", () => {
  assert.equal(parseKakaoRegionCode({ meta: {}, documents: [] }), null);
  assert.equal(parseKakaoRegionCode(null), null);
  assert.equal(parseKakaoRegionCode({ documents: [doc("H", "41135")] }), null);
  assert.equal(
    parseKakaoRegionCode({ documents: [doc("H", 4113565500)] }),
    null,
  );
});

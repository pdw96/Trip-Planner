import assert from "node:assert/strict";
import { test } from "node:test";
import { sameOrigin } from "./save-origin.ts";

const check = (origin, extra = {}) =>
  sameOrigin(
    new Request("https://travel.example/api", {
      headers: {
        host: "travel.example",
        ...(origin ? { origin } : {}),
        ...extra,
      },
    }),
  );

test("저장 API는 같은 HTTPS 출처와 로컬 개발 서버만 허용한다", () => {
  assert.equal(check("https://travel.example"), true);
  assert.equal(check("http://travel.example"), false);
  assert.equal(
    check("http://127.0.0.1:3000", { host: "127.0.0.1:3000" }),
    true,
  );
  assert.equal(
    check("http://127.0.0.1:3001", { host: "127.0.0.1:3000" }),
    false,
  );
});
test("출처 누락과 다른 출처는 전달 헤더와 관계없이 거절한다", () => {
  for (const origin of [
    null,
    "null",
    "https://other.example",
    "https://travel.example.other.example",
  ])
    assert.equal(check(origin, { "x-forwarded-host": "other.example" }), false);
  assert.equal(
    check("https://travel.example", { "sec-fetch-site": "cross-site" }),
    false,
  );
});

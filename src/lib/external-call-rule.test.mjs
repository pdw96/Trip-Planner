import assert from "node:assert/strict";
import { test } from "node:test";
import { limitDecision, limitHeaders } from "./external-call-rule.ts";

const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });

for (const [name, answer, allow, log] of [
  ["상한 안", { rateLimited: false }, true, "none"],
  ["상한 넘음", { rateLimited: true }, false, "warn"],
  ["blocked 는 통과", { rateLimited: true, error: "blocked" }, true, "error"],
  [
    "규칙 없음은 통과",
    { rateLimited: false, error: "not-found" },
    true,
    "error",
  ],
  ["시간 초과는 통과", { thrown: timeout }, true, "warn"],
  ["그 밖의 예외는 통과", { thrown: new Error("boom") }, true, "error"],
  ["Error 가 아닌 예외도 통과", { thrown: "boom" }, true, "error"],
]) {
  test(`limitDecision: ${name}`, () => {
    const got = limitDecision(answer);
    assert.equal(got.allow, allow);
    assert.equal(got.log, log);
  });
}

test("limitDecision: 예외의 메시지는 기록 글자에 넣지 않는다", () => {
  assert.doesNotMatch(
    limitDecision({ thrown: new Error("secret-id") }).note,
    /secret-id/,
  );
});

test("limitDecision: 패키지가 던진 뜻밖의 HTTP 상태는 숫자만 남긴다", () => {
  const thrown = new Error(
    "Unexpected rate-limit API response status 'external-search': 302",
  );
  assert.equal(limitDecision({ thrown }).note, "확인 실패, 통과 HTTP 302");
});

test("limitHeaders: 앱 주소의 호스트만 보낸다", () => {
  assert.deepEqual(limitHeaders("https://app.example.com", null), {
    host: "app.example.com",
  });
});

test("limitHeaders: 쿠키를 주면 _vercel_jwt 하나만 고른다", () => {
  assert.deepEqual(
    limitHeaders(
      "https://app.example.com",
      "__Secure-better-auth.session_token=s; _vercel_jwt=a.b=c; x_vercel_jwt=n",
    ),
    { host: "app.example.com", cookie: "_vercel_jwt=a.b=c" },
  );
  assert.deepEqual(limitHeaders("https://app.example.com", "session=s"), {
    host: "app.example.com",
  });
});

test("limitHeaders: 앱 주소가 없거나 틀리면 null", () => {
  assert.equal(limitHeaders(undefined, null), null);
  assert.equal(limitHeaders("not a url", null), null);
});

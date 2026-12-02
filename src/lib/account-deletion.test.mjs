import assert from "node:assert/strict";
import { test } from "node:test";
import { FRESH_SIGN_IN_SECONDS, isFreshSignIn } from "./account-deletion.ts";

test("FRESH_SIGN_IN_SECONDS 는 Better Auth freshAge 기본값(하루)", () => {
  assert.equal(FRESH_SIGN_IN_SECONDS, 86400);
});

test("isFreshSignIn: 하루 안은 true", () => {
  const at = new Date("2026-12-01T00:00:00Z");
  assert.equal(isFreshSignIn(at, new Date("2026-12-01T23:59:59Z")), true);
});

test("isFreshSignIn: 정확히 하루면 false (Better Auth freshAge 와 같은 경계)", () => {
  const at = new Date("2026-12-01T00:00:00Z");
  assert.equal(isFreshSignIn(at, new Date("2026-12-02T00:00:00Z")), false);
});

test("isFreshSignIn: 미래 시각(시계 어긋남)은 true", () => {
  const at = new Date("2026-12-02T00:00:10Z");
  assert.equal(isFreshSignIn(at, new Date("2026-12-02T00:00:00Z")), true);
});

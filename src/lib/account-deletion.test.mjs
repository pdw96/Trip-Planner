import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FRESH_SIGN_IN_SECONDS,
  isFreshSignIn,
  MAX_HEIR_CHOICES,
  parseHeirChoices,
} from "./account-deletion.ts";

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

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

test("parseHeirChoices: heir: 필드만 여행마다 하나씩 읽는다", () => {
  assert.deepEqual(
    parseHeirChoices([
      ["confirm", "yes"],
      [`heir:${T1}`, "user-a"],
      [`heir:${T2}`, "user-b"],
    ]),
    [
      { tripId: T1, userId: "user-a" },
      { tripId: T2, userId: "user-b" },
    ],
  );
});

test("parseHeirChoices: 고른 것이 없으면 빈 목록", () => {
  assert.deepEqual(parseHeirChoices([["confirm", "yes"]]), []);
});

test("parseHeirChoices: 여행 id 는 소문자로 맞춘다", () => {
  assert.deepEqual(parseHeirChoices([[`heir:${T1.toUpperCase()}`, "u"]]), [
    { tripId: T1, userId: "u" },
  ]);
});

test("parseHeirChoices: 틀린 값이 하나라도 있으면 null", () => {
  assert.equal(parseHeirChoices([["heir:not-a-uuid", "u"]]), null);
  assert.equal(parseHeirChoices([[`heir:${T1}`, ""]]), null);
  assert.equal(parseHeirChoices([[`heir:${T1}`, "x".repeat(201)]]), null);
  assert.equal(parseHeirChoices([[`heir:${T1}`, { name: "file" }]]), null);
  assert.equal(
    parseHeirChoices([
      [`heir:${T1}`, "a"],
      [`heir:${T1}`, "b"],
    ]),
    null,
    "같은 여행을 두 번 보내면",
  );
});

test("parseHeirChoices: 상한을 넘으면 null", () => {
  const entries = Array.from({ length: MAX_HEIR_CHOICES + 1 }, (_, i) => [
    `heir:${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
    "u",
  ]);
  assert.equal(parseHeirChoices(entries), null);
  assert.equal(
    parseHeirChoices(entries.slice(0, MAX_HEIR_CHOICES)).length,
    MAX_HEIR_CHOICES,
  );
});

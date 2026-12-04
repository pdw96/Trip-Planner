import assert from "node:assert/strict";
import { test } from "node:test";
import { bearerToken, keyMatches, kstDate } from "./stats-guard.ts";

test("kstDate uses Asia/Seoul", () => {
  assert.equal(kstDate(new Date("2026-12-01T15:30:00Z")), "2026-12-02");
  assert.equal(kstDate(new Date("2026-12-01T14:59:00Z")), "2026-12-01");
});

test("keyMatches rejects missing given", () => {
  assert.equal(keyMatches(null, "secret"), false);
  assert.equal(keyMatches("", "secret"), false);
});

test("keyMatches rejects empty expected", () => {
  assert.equal(keyMatches("", ""), false);
  assert.equal(keyMatches("anything", undefined), false);
  assert.equal(keyMatches("anything", ""), false);
});

test("keyMatches rejects different key", () => {
  assert.equal(keyMatches("secret2", "secret"), false);
  assert.equal(keyMatches("secre", "secret"), false);
});

test("keyMatches accepts same key", () => {
  assert.equal(keyMatches("secret", "secret"), true);
});

test("bearerToken extracts token", () => {
  assert.equal(bearerToken("Bearer abc"), "abc");
});

test("bearerToken rejects others", () => {
  for (const h of [null, "", "Bearer ", "bearer abc", "Basic abc", "abc"]) {
    assert.equal(bearerToken(h), null);
  }
});

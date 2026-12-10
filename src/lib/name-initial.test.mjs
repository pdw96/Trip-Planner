import assert from "node:assert/strict";
import { test } from "node:test";
import { nameInitial } from "./name-initial.ts";

test("한글 이름은 첫 음절", () => {
  assert.equal(nameInitial("박도원"), "박");
});

test("로마자는 대문자로, 앞뒤 공백은 무시", () => {
  assert.equal(nameInitial("  dowon park "), "D");
});

test("이모지·결합 문자를 반쪽으로 자르지 않는다", () => {
  assert.equal(nameInitial("👨‍👩‍👧 가족"), "👨‍👩‍👧");
  assert.equal(nameInitial("émile"), "É");
});

test("빈 이름은 빈 문자열", () => {
  assert.equal(nameInitial(""), "");
  assert.equal(nameInitial("   "), "");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  INQUIRY_BODY_MAX,
  isOperatorEmail,
  parseText,
  parseTripChoice,
} from "./inquiry-input.ts";

test("parseText: 앞뒤 공백을 지우고 1~max 글자만", () => {
  assert.equal(parseText("  안녕  ", 10), "안녕");
  assert.equal(parseText("   ", 10), null);
  assert.equal(parseText("", 10), null);
  assert.equal(parseText(null, 10), null);
  assert.equal(parseText(3, 10), null);
  assert.equal(
    parseText("가".repeat(INQUIRY_BODY_MAX), INQUIRY_BODY_MAX)?.length,
    INQUIRY_BODY_MAX,
  );
  assert.equal(
    parseText("가".repeat(INQUIRY_BODY_MAX + 1), INQUIRY_BODY_MAX),
    null,
  );
  // 이모지 하나는 한 글자(DB char_length 와 같음)
  assert.equal(parseText("😀😀", 2), "😀😀");
});

test("parseTripChoice: 빈 값은 여행 없음, uuid 만 받는다", () => {
  assert.equal(parseTripChoice(""), null);
  assert.equal(parseTripChoice(null), null);
  assert.equal(
    parseTripChoice("3F2504E0-4F89-11D3-9A0C-0305E82C3301"),
    "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
  );
  assert.equal(parseTripChoice("abc"), false);
  assert.equal(parseTripChoice({}), false);
});

test("isOperatorEmail: 설정과 같은 이메일만, 설정이 없으면 아무도 아님", () => {
  assert.equal(isOperatorEmail("Op@Example.com", " op@example.com "), true);
  assert.equal(isOperatorEmail("other@example.com", "op@example.com"), false);
  assert.equal(isOperatorEmail("op@example.com", undefined), false);
  assert.equal(isOperatorEmail("op@example.com", ""), false);
  assert.equal(isOperatorEmail("", ""), false);
  assert.equal(isOperatorEmail(null, "op@example.com"), false);
});

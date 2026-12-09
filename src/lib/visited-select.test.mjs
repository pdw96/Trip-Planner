import assert from "node:assert/strict";
import { test } from "node:test";
import { pickSelection } from "./visited-select.ts";

test("국내가 있으면 국내 첫째", () => {
  assert.deepEqual(pickSelection({}, ["A"], ["JP"]), {
    scope: "kr",
    unit: "A",
  });
});
test("국내가 없으면 해외", () => {
  assert.deepEqual(pickSelection({}, [], ["JP"]), {
    scope: "abroad",
    unit: "JP",
  });
});
test("해외에서 목록에 있는 unit", () => {
  assert.deepEqual(
    pickSelection({ scope: "abroad", unit: "TH" }, ["A"], ["JP", "TH"]),
    { scope: "abroad", unit: "TH" },
  );
});
test("목록에 없는 unit 은 첫째", () => {
  assert.deepEqual(
    pickSelection({ scope: "abroad", unit: "XX" }, ["A"], ["JP", "TH"]),
    { scope: "abroad", unit: "JP" },
  );
});
test("모르는 scope 는 국내", () => {
  assert.deepEqual(pickSelection({ scope: "zzz" }, ["A"], []), {
    scope: "kr",
    unit: "A",
  });
});
test("kr 인데 목록이 비면 null", () => {
  assert.deepEqual(pickSelection({ scope: "kr" }, [], ["JP"]), {
    scope: "kr",
    unit: null,
  });
});

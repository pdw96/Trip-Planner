import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultSide,
  defaultSideFor,
  entryMode,
  isBudgetMode,
  itemSides,
  personalTotalFor,
  splitByOwner,
  visibleSides,
} from "./budget-wallets.ts";

test("isBudgetMode", () => {
  assert.equal(isBudgetMode("both"), true);
  assert.equal(isBudgetMode("x"), false);
  assert.equal(isBudgetMode(null), false);
});

test("visibleSides: 방식의 쪽과 행이 남은 쪽", () => {
  assert.deepEqual(visibleSides("shared", { shared: false, mine: false }), [
    "shared",
  ]);
  assert.deepEqual(visibleSides("personal", { shared: false, mine: false }), [
    "mine",
  ]);
  assert.deepEqual(visibleSides("both", { shared: false, mine: false }), [
    "shared",
    "mine",
  ]);
  assert.deepEqual(visibleSides("personal", { shared: true, mine: false }), [
    "shared",
    "mine",
  ]);
  assert.deepEqual(visibleSides("shared", { shared: false, mine: true }), [
    "shared",
    "mine",
  ]);
});

test("splitByOwner: 남의 행은 버리고 센다", () => {
  const r = splitByOwner(
    [{ ownerUserId: null }, { ownerUserId: "me" }, { ownerUserId: "other" }],
    "me",
  );
  assert.equal(r.shared.length, 1);
  assert.equal(r.mine.length, 1);
  assert.equal(r.dropped, 1);
});

test("personalTotalFor: 통화가 바뀌면 stale", () => {
  assert.deepEqual(personalTotalFor(null, "KRW"), { total: null, stale: null });
  assert.deepEqual(
    personalTotalFor({ totalAmount: 1_000_000, currency: "KRW" }, "KRW"),
    { total: 1_000_000, stale: null },
  );
  assert.deepEqual(
    personalTotalFor({ totalAmount: 1_000_000, currency: "KRW" }, "USD"),
    { total: null, stale: { amount: 1_000_000, currency: "KRW" } },
  );
});

test("defaultSide", () => {
  assert.equal(defaultSide("personal"), "mine");
  assert.equal(defaultSide("both"), "shared");
  assert.equal(defaultSide("shared"), "shared");
});

test("defaultSideFor: 잔뼈는 내 돈, 아니면 방식의 기본", () => {
  assert.equal(defaultSideFor("both", true), "mine");
  assert.equal(defaultSideFor("shared", true), "mine");
  assert.equal(defaultSideFor("both", false), "shared");
  assert.equal(defaultSideFor("personal", false), "mine");
});

test("itemSides: 잔뼈는 내 돈 칸만, 척추는 visibleSides", () => {
  const none = { shared: false, mine: false };
  assert.deepEqual(itemSides("shared", true, none), ["mine"]);
  assert.deepEqual(itemSides("both", true, { shared: true, mine: true }), [
    "mine",
  ]);
  for (const mode of ["shared", "personal", "both"]) {
    assert.deepEqual(itemSides(mode, false, none), visibleSides(mode, none));
  }
});

test("entryMode: 함께 가는 모임 통장 여행은 적을 때 두 쪽을 고른다(#368)", () => {
  const none = { shared: false, mine: false };
  assert.equal(entryMode("shared", true), "both");
  assert.equal(entryMode("shared", false), "shared");
  for (const together of [true, false]) {
    assert.equal(entryMode("personal", together), "personal");
    assert.equal(entryMode("both", together), "both");
  }
  // 두 쪽이 보여도 처음 고른 쪽은 모임이다.
  assert.deepEqual(itemSides(entryMode("shared", true), false, none), [
    "shared",
    "mine",
  ]);
  assert.equal(defaultSideFor(entryMode("shared", true), false), "shared");
});

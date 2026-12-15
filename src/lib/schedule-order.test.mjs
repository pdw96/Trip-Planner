import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hangBones,
  insertByTime,
  isReorderOf,
  keepsTimeOrder,
  orderWithItem,
  settledDayOrder,
  sortTimesInPlace,
} from "./schedule-order.ts";

const o = (id, time = null) => ({ id, time });
const ids = (items) => items.map((x) => x.id);

test("keepsTimeOrder allows untimed anywhere", () => {
  assert.equal(
    keepsTimeOrder([o("a"), o("b", "09:30"), o("c"), o("d", "18:00")]),
    true,
  );
});

test("keepsTimeOrder rejects later above earlier", () => {
  assert.equal(
    keepsTimeOrder([o("a", "10:00"), o("b"), o("c", "09:00")]),
    false,
  );
});

test("keepsTimeOrder allows equal times", () => {
  assert.equal(keepsTimeOrder([o("a", "12:00"), o("b", "12:00:00")]), true);
});

const day = [o("g", "09:30:00"), o("i"), o("b"), o("r", "18:00:00")];

test("insertByTime puts untimed last", () => {
  assert.deepEqual(ids(insertByTime(day, o("n"))), ["g", "i", "b", "r", "n"]);
});

test("insertByTime puts timed right before next later item", () => {
  assert.deepEqual(ids(insertByTime(day, o("n", "12:00"))), [
    "g",
    "i",
    "b",
    "n",
    "r",
  ]);
});

test("insertByTime goes after equal times", () => {
  assert.deepEqual(ids(insertByTime(day, o("n", "09:30"))), [
    "g",
    "i",
    "b",
    "n",
    "r",
  ]);
});

test("insertByTime with no later item goes last", () => {
  assert.deepEqual(ids(insertByTime(day, o("n", "20:00"))), [
    "g",
    "i",
    "b",
    "r",
    "n",
  ]);
});

test("insertByTime does not change the given array", () => {
  const copy = [...day];
  insertByTime(day, o("n"));
  assert.deepEqual(day, copy);
});

test("orderWithItem new item uses insertByTime", () => {
  assert.deepEqual(orderWithItem(day, o("n", "12:00")), [
    "g",
    "i",
    "b",
    "n",
    "r",
  ]);
});

test("orderWithItem into an empty day", () => {
  assert.deepEqual(orderWithItem([], o("n", "12:00")), ["n"]);
});

test("orderWithItem returns null when time unchanged", () => {
  assert.equal(orderWithItem(day, o("g", "09:30")), null);
  assert.equal(orderWithItem(day, o("i", null)), null);
});

test("orderWithItem treats HH:MM and HH:MM:SS as equal", () => {
  assert.equal(orderWithItem([o("a", "09:30:00")], o("a", "09:30")), null);
});

test("orderWithItem keeps place when time removed", () => {
  assert.deepEqual(orderWithItem(day, o("g", null)), ["g", "i", "b", "r"]);
});

test("orderWithItem keeps place when new time still fits", () => {
  assert.deepEqual(orderWithItem(day, o("b", "12:00")), ["g", "i", "b", "r"]);
});

test("orderWithItem reinserts when new time breaks order", () => {
  assert.deepEqual(orderWithItem(day, o("g", "19:00")), ["i", "b", "r", "g"]);
  assert.deepEqual(orderWithItem(day, o("i", "20:00")), ["g", "b", "r", "i"]);
});

test("isReorderOf accepts permutation", () => {
  assert.equal(isReorderOf(["b", "a"], ["a", "b"]), true);
});

test("isReorderOf rejects missing/extra/duplicate", () => {
  assert.equal(isReorderOf(["a"], ["a", "b"]), false);
  assert.equal(isReorderOf(["a", "b", "c"], ["a", "b"]), false);
  assert.equal(isReorderOf(["a", "a"], ["a", "b"]), false);
  assert.equal(isReorderOf(["a", "c"], ["a", "b"]), false);
});

// 잔뼈 걸기(#104)
const sp = (id, time = null) => ({ id, time, forUserId: null });
const bn = (id, time = null) => ({ id, time, forUserId: "b" });
const hung = (items) => ids(hangBones(items));

test("hangBones hangs a bone after the last spine whose base time <= its time", () => {
  assert.deepEqual(
    hung([
      sp("A", "10:00"),
      sp("B", "13:00"),
      sp("C", "18:00"),
      bn("x", "11:30"),
      bn("y", "15:00"),
    ]),
    ["A", "x", "B", "y", "C"],
  );
});

test("hangBones compares DB-style HH:MM:SS times with HH:MM", () => {
  assert.deepEqual(
    hung([
      sp("A", "10:00"),
      sp("B", "13:00"),
      sp("C", "18:00"),
      bn("x", "13:00:00"),
    ]),
    ["A", "B", "x", "C"],
  );
});

test("hangBones puts an equal-time bone after the spine item", () => {
  assert.deepEqual(
    hung([
      sp("A", "10:00"),
      sp("B", "13:00"),
      sp("C", "18:00"),
      bn("x", "13:00"),
    ]),
    ["A", "B", "x", "C"],
  );
});

test("hangBones uses the previous base time for untimed spine items", () => {
  assert.deepEqual(hung([sp("U"), sp("A", "10:00"), bn("x", "08:00")]), [
    "U",
    "x",
    "A",
  ]);
  assert.deepEqual(
    hung([sp("A", "10:00"), sp("U"), sp("B", "13:00"), bn("x", "11:00")]),
    ["A", "U", "x", "B"],
  );
});

test("hangBones puts an early bone first", () => {
  assert.deepEqual(hung([sp("A", "10:00"), bn("x", "09:00")]), ["x", "A"]);
});

test("hangBones puts untimed bones last in input order", () => {
  assert.deepEqual(
    hung([sp("A", "10:00"), sp("B", "13:00"), bn("x"), bn("y")]),
    ["A", "B", "x", "y"],
  );
});

test("hangBones keeps bone input order with no spine and with no bones", () => {
  assert.deepEqual(hung([bn("x", "12:00"), bn("y", "09:00")]), ["x", "y"]);
  assert.deepEqual(hung([sp("A", "10:00"), sp("B")]), ["A", "B"]);
});

test("sortTimesInPlace sorts timed items within their slots", () => {
  const out = sortTimesInPlace([
    o("a", "10:00"),
    o("u"),
    o("c", "16:00"),
    o("b", "14:00"),
  ]);
  assert.deepEqual(ids(out), ["a", "u", "b", "c"]);
  assert.equal(keepsTimeOrder(out), true);
});

test("sortTimesInPlace keeps equal times in their order", () => {
  const out = sortTimesInPlace([o("x", "10:00:00"), o("y", "10:00")]);
  assert.deepEqual(ids(out), ["x", "y"]);
});

// 동시 고치기(#120): 두 사람이 같은 날 다른 일정의 시각을 거의 같은 순간에 고친다.
test("settledDayOrder fixes order broken by a concurrent time edit", () => {
  // 고치기 전: p 10:00, q 12:00, r 14:00. 나는 q 를 16:00 으로, 그 사이 남이 r 을 11:00 으로 고쳤다.
  const before = [o("p", "10:00"), o("q", "12:00"), o("r", "14:00")];
  const current = [o("p", "10:00"), o("q", "16:00"), o("r", "11:00")];
  const out = settledDayOrder(before, "q", current);
  assert.deepEqual(out, ["p", "r", "q"]);
});

test("settledDayOrder follows the edit when nothing else changed", () => {
  const before = [o("p", "10:00"), o("q", "12:00"), o("r", "14:00")];
  const current = [o("p", "19:00"), o("q", "12:00"), o("r", "14:00")];
  assert.deepEqual(settledDayOrder(before, "p", current), ["q", "r", "p"]);
});

test("settledDayOrder keeps an untimed item where the edit put it", () => {
  const before = [o("p", "10:00"), o("u"), o("q", "12:00")];
  const current = [o("p", "13:00"), o("u"), o("q", "12:00")];
  // orderWithItem: p 를 빼고 시각대로 → u, q, p. 시각 순이라 그대로.
  assert.deepEqual(settledDayOrder(before, "p", current), ["u", "q", "p"]);
});

test("settledDayOrder returns null when stored order is already right", () => {
  const current = [o("p", "10:00"), o("q", "12:00")];
  assert.equal(settledDayOrder(current, "q", current), null);
  // 읽기 실패로 before 가 없어도 지금 순서만 맞으면 쓸 것이 없다.
  assert.equal(settledDayOrder(null, "q", current), null);
});

test("settledDayOrder starts from stored order when items changed meanwhile", () => {
  // 그 사이 남이 n(13:00)을 넣어 묶음이 다르다. 지금 순서에서 시각만 바로잡는다.
  const before = [o("p", "10:00"), o("q", "12:00")];
  const current = [o("p", "10:00"), o("q", "15:00"), o("n", "13:00")];
  assert.deepEqual(settledDayOrder(before, "q", current), ["p", "n", "q"]);
});

test("settledDayOrder places a new item by time", () => {
  const before = [o("p", "10:00"), o("q", "12:00")];
  // 새 일정은 순서가 없어(position NULL) 지금 순서의 맨 뒤에 있다.
  const current = [o("p", "10:00"), o("q", "12:00"), o("n", "11:00")];
  assert.deepEqual(settledDayOrder(before, "n", current), ["p", "n", "q"]);
});

test("settledDayOrder keeps a drag made meanwhile by someone else", () => {
  // 쓰기 전 순서는 p, q, u. 그 사이 남이 시각 없는 u 를 맨 위로 끌었다. 나는 q 를 12:00 → 12:30.
  const before = [o("p", "10:00"), o("q", "12:00"), o("u")];
  const current = [o("u"), o("p", "10:00"), o("q", "12:30")];
  assert.equal(settledDayOrder(before, "q", current), null);
});

test("settledDayOrder moves only the edited item when it no longer fits", () => {
  const before = [o("u"), o("p", "10:00"), o("q", "12:00")];
  const current = [o("u"), o("p", "13:00"), o("q", "12:00")];
  assert.deepEqual(settledDayOrder(before, "p", current), ["u", "q", "p"]);
});

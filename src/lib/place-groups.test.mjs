import assert from "node:assert/strict";
import { test } from "node:test";
import { splitByScheduled } from "./place-groups.ts";

const days = (row) => row.days;

test("splitByScheduled: 빈 목록", () => {
  assert.deepEqual(splitByScheduled([], days), {
    unscheduled: [],
    scheduled: [],
  });
});

test("splitByScheduled: 일정 일차가 없으면 미지정, 있으면 지정 — 순서는 그대로", () => {
  const a = { id: "a", days: [] };
  const b = { id: "b", days: [2] };
  const c = { id: "c", days: [] };
  const d = { id: "d", days: [1, 3] };
  assert.deepEqual(splitByScheduled([a, b, c, d], days), {
    unscheduled: [a, c],
    scheduled: [b, d],
  });
});

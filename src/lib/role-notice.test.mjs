import assert from "node:assert/strict";
import { test } from "node:test";
import { nextRoleNotice } from "./role-notice.ts";

// #279: 화면을 연 사이 고치기 → 보기만으로 바뀐 것을 다시 그린 화면에서 알아챈다.
test("고치기였다가 보기만이 되면 알림을 켠다", () => {
  assert.deepEqual(nextRoleNotice({ canEdit: true, shown: false }, false), {
    canEdit: false,
    shown: true,
  });
});

test("권한이 그대로면 알림 상태도 그대로다", () => {
  const before = { canEdit: false, shown: true };
  assert.equal(nextRoleNotice(before, false), before);
  const editing = { canEdit: true, shown: false };
  assert.equal(nextRoleNotice(editing, true), editing);
});

test("처음부터 보기만이면 알림이 없다", () => {
  const first = { canEdit: false, shown: false };
  assert.equal(nextRoleNotice(first, false), first);
});

test("다시 고치기가 되면 알림을 끈다", () => {
  assert.deepEqual(nextRoleNotice({ canEdit: false, shown: true }, true), {
    canEdit: true,
    shown: false,
  });
});

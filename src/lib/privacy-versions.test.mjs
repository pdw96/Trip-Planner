import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentPrivacyVersion,
  findPrivacyVersion,
  PRIVACY_VERSIONS,
} from "./privacy-versions.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

test("첫 판은 2026-12-12 이고 지금 판이다", () => {
  assert.deepEqual(currentPrivacyVersion(), {
    effective: "2026-12-12",
    until: null,
  });
});

test("목록에 없는 날짜·형식이 틀린 값은 null", () => {
  for (const v of ["2026-12-11", "abc", "", "2026-12-12/", "../2026-12-12"]) {
    assert.equal(findPrivacyVersion(v), null);
  }
});

test("목록에 있는 시행일은 그 판을 돌려준다", () => {
  assert.deepEqual(findPrivacyVersion("2026-12-12"), {
    effective: "2026-12-12",
    until: null,
  });
});

test("목록 규칙: 날짜 형식, 지금 판은 맨 앞 하나, 앞 판의 끝난 날 = 다음 판의 시행일", () => {
  for (const v of PRIVACY_VERSIONS) {
    assert.match(v.effective, DATE);
    if (v.until !== null) assert.match(v.until, DATE);
  }
  const open = PRIVACY_VERSIONS.map((v, i) => [v, i]).filter(
    ([v]) => v.until === null,
  );
  assert.equal(open.length, 1);
  assert.equal(open[0][1], 0);
  for (let i = 1; i < PRIVACY_VERSIONS.length; i++) {
    assert.equal(PRIVACY_VERSIONS[i].until, PRIVACY_VERSIONS[i - 1].effective);
    assert.ok(
      PRIVACY_VERSIONS[i].effective < PRIVACY_VERSIONS[i - 1].effective,
    );
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findPrivacyVersion,
  kstDate,
  memberAccessLogActive,
  memberAccessLogActiveIn,
  PRIVACY_VERSIONS,
  privacyVersionAt,
  privacyVersionAtIn,
  upcomingPrivacyVersionIn,
} from "./privacy-versions.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

test("첫 판은 2026-12-12 이고 지금 판이다", () => {
  assert.deepEqual(privacyVersionAt(new Date("2026-12-12T00:00:00+09:00")), {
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

const LIST = [
  { effective: "2027-01-10", until: null, memberAccessLog: true },
  { effective: "2026-12-20", until: "2027-01-10" },
  { effective: "2026-12-12", until: "2026-12-20" },
];

test("kstDate 는 UTC+9 날짜", () => {
  assert.equal(kstDate(new Date("2027-01-09T14:59:59Z")), "2027-01-09");
  assert.equal(kstDate(new Date("2027-01-09T15:00:00Z")), "2027-01-10");
});

test("시행일 전날 23:59 KST 는 앞 판, 당일 0시 KST 는 새 판", () => {
  assert.equal(
    privacyVersionAtIn(LIST, new Date("2027-01-09T14:59:59Z")).effective,
    "2026-12-20",
  );
  assert.equal(
    privacyVersionAtIn(LIST, new Date("2027-01-09T15:00:00Z")).effective,
    "2027-01-10",
  );
});

test("시행 예정 판", () => {
  assert.equal(
    upcomingPrivacyVersionIn(LIST, new Date("2027-01-03T00:00:00Z"))?.effective,
    "2027-01-10",
  );
  assert.equal(
    upcomingPrivacyVersionIn(LIST, new Date("2027-01-10T00:00:00Z")),
    null,
  );
});

test("접속기록 수집은 표지 판 시행일부터", () => {
  assert.equal(
    memberAccessLogActiveIn(LIST, new Date("2027-01-09T14:59:59Z")),
    false,
  );
  assert.equal(
    memberAccessLogActiveIn(LIST, new Date("2027-01-09T15:00:00Z")),
    true,
  );
});

test("지금 목록에는 표지 판이 없어 수집하지 않는다", () => {
  assert.equal(memberAccessLogActive(new Date("2030-01-01T00:00:00Z")), false);
});

test("첫 판의 시행일 전에는 첫 판이 시행 중이고 예정 판은 없다", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  assert.equal(privacyVersionAt(now).effective, "2026-12-12");
  assert.equal(upcomingPrivacyVersionIn(PRIVACY_VERSIONS, now), null);
  assert.equal(memberAccessLogActiveIn(PRIVACY_VERSIONS, now), false);
});

test("예정 판이 둘이면 시행일이 가장 가까운 판", () => {
  assert.equal(
    upcomingPrivacyVersionIn(LIST, new Date("2026-12-15T00:00:00Z"))?.effective,
    "2026-12-20",
  );
});

test("시행 중인 판이 아직 없으면(첫 판 시행일 전) 가장 오래된 판을 돌려준다", () => {
  assert.equal(
    privacyVersionAtIn(LIST, new Date("2026-12-04T00:00:00Z")).effective,
    "2026-12-12",
  );
});

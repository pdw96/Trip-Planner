import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appInquiryActiveIn,
  findPrivacyVersion,
  isPastVersion,
  isUpcomingVersionIn,
  kakaoMapsActiveIn,
  kstDate,
  memberAccessLogActive,
  memberAccessLogActiveIn,
  memberWithdrawalRecordActive,
  memberWithdrawalRecordActiveIn,
  naverLocalSearchActiveIn,
  PRIVACY_VERSIONS,
  previousPrivacyVersionsIn,
  privacyVersionAt,
  privacyVersionAtIn,
  upcomingPrivacyVersionIn,
} from "./privacy-versions.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

test("12/12 첫 판, 12/13 문의 판, 12/23 부터 접속기록 판(2026-12-23)", () => {
  assert.deepEqual(privacyVersionAt(new Date("2026-12-12T00:00:00+09:00")), {
    effective: "2026-12-12",
    until: "2026-12-13",
  });
  assert.deepEqual(privacyVersionAt(new Date("2026-12-22T23:59:59+09:00")), {
    effective: "2026-12-13",
    until: "2026-12-23",
  });
  assert.deepEqual(privacyVersionAt(new Date("2026-12-23T00:00:00+09:00")), {
    effective: "2026-12-23",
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
    until: "2026-12-13",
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

test("지금 목록: 접속 기록은 2026-12-23 판의 시행일(한국 날짜)부터 수집한다", () => {
  // 12/22 23:59:59 KST = 12/22 14:59:59Z, 12/23 0시 KST = 12/22 15:00Z
  assert.equal(memberAccessLogActive(new Date("2026-12-22T14:59:59Z")), false);
  assert.equal(memberAccessLogActive(new Date("2026-12-22T15:00:00Z")), true);
});

test("지금 목록: 2026-12-23 판 공지 기간에는 예정 판으로 안내한다", () => {
  const now = new Date("2026-12-16T00:00:00Z");
  assert.equal(privacyVersionAt(now).effective, "2026-12-13");
  assert.equal(
    upcomingPrivacyVersionIn(PRIVACY_VERSIONS, now)?.effective,
    "2026-12-23",
  );
});

test("첫 판의 시행일 전에는 첫 판이 시행 중이고, 첫 판은 예정 판으로 세지 않는다", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  assert.equal(privacyVersionAt(now).effective, "2026-12-12");
  assert.equal(
    upcomingPrivacyVersionIn(PRIVACY_VERSIONS, now)?.effective,
    "2026-12-13",
  );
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

test("공지 기간의 시행 중인 판은 지난 판이 아니고, 시행 뒤에 지난 판이 된다", () => {
  const during = kstDate(new Date("2027-01-03T00:00:00Z"));
  const inForce = privacyVersionAtIn(LIST, new Date("2027-01-03T00:00:00Z"));
  assert.equal(inForce.effective, "2026-12-20");
  assert.equal(isPastVersion(inForce, during), false);
  assert.equal(isPastVersion(inForce, "2027-01-10"), true);
  assert.equal(isPastVersion({ until: null }, "2099-01-01"), false);
});

test("이전 판 목록은 시행 중인 판과 예정 판을 뺀다", () => {
  const eff = (d) =>
    previousPrivacyVersionsIn(LIST, kstDate(new Date(d))).map(
      (v) => v.effective,
    );
  assert.deepEqual(eff("2027-01-03T00:00:00Z"), ["2026-12-12"]);
  assert.deepEqual(eff("2027-01-10T00:00:00Z"), ["2026-12-20", "2026-12-12"]);
});

test("예정 판 판별", () => {
  const now = new Date("2027-01-03T00:00:00Z");
  assert.equal(isUpcomingVersionIn(LIST, "2027-01-10", now), true);
  assert.equal(isUpcomingVersionIn(LIST, "2026-12-20", now), false);
  assert.equal(
    isUpcomingVersionIn(
      PRIVACY_VERSIONS,
      "2026-12-12",
      new Date("2026-12-04T00:00:00Z"),
    ),
    false,
  );
});

test("표지 판이 하나뿐이고 시행일이 미래면 그 전에는 수집하지 않는다", () => {
  const one = [{ effective: "2027-01-10", until: null, memberAccessLog: true }];
  assert.equal(
    memberAccessLogActiveIn(one, new Date("2027-01-09T14:59:59Z")),
    false,
  );
  assert.equal(
    memberAccessLogActiveIn(one, new Date("2027-01-09T15:00:00Z")),
    true,
  );
});

// 표지 판 2027-01-10 ~ 2027-03-01(다음 판 시행일). 2027-03-01 + 92일 = 2027-06-01, + 93일 = 2027-06-02.
const ENDED = [
  { effective: "2027-03-01", until: null },
  { effective: "2027-01-10", until: "2027-03-01", memberAccessLog: true },
  { effective: "2026-12-12", until: "2027-01-10" },
];

test("탈퇴 기록: 표지 판 시행일 전에는 남기지 않는다(접속 파일이 아직 없다)", () => {
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-01-09T14:59:59Z")),
    false,
  );
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2026-12-01T00:00:00Z")),
    false,
  );
});

test("탈퇴 기록: 표지 판이 시행되는 동안 남긴다", () => {
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-01-09T15:00:00Z")),
    true,
  );
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-02-28T14:59:59Z")),
    true,
  );
});

test("탈퇴 기록: 표지 판이 끝난 뒤 92일째(KST)까지 남기고 93일째부터 멈춘다", () => {
  // 끝난 날(2027-03-01 KST)부터 접속 기록은 멈추지만 탈퇴 기록은 계속한다.
  const endDay = new Date("2027-02-28T15:00:00Z");
  assert.equal(memberAccessLogActiveIn(ENDED, endDay), false);
  assert.equal(memberWithdrawalRecordActiveIn(ENDED, endDay), true);
  // 2027-06-01 23:59:59 KST = 끝난 지 92일째 마지막 순간.
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-06-01T14:59:59Z")),
    true,
  );
  // 2027-06-02 00:00 KST = 끝난 지 93일: 마지막 접속 파일(2027-02-28 23:59 KST)도 93일이 지났다.
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-06-01T15:00:00Z")),
    false,
  );
  assert.equal(
    memberWithdrawalRecordActiveIn(ENDED, new Date("2027-12-01T00:00:00Z")),
    false,
  );
});

test("탈퇴 기록: 표지 판이 시행 중(until 이 null)이면 남긴다", () => {
  const one = [{ effective: "2027-01-10", until: null, memberAccessLog: true }];
  assert.equal(
    memberWithdrawalRecordActiveIn(one, new Date("2030-01-01T00:00:00Z")),
    true,
  );
});

test("탈퇴 기록: 지금 목록에서는 2026-12-23 판의 시행일(한국 날짜)부터 남긴다", () => {
  assert.equal(
    memberWithdrawalRecordActive(new Date("2026-12-22T14:59:59Z")),
    false,
  );
  assert.equal(
    memberWithdrawalRecordActive(new Date("2026-12-22T15:00:00Z")),
    true,
  );
});

test("naverLocalSearchActiveIn: 표지 판의 시행일(한국 날짜)부터", () => {
  const list = [
    { effective: "2026-12-12", until: null, naverLocalSearch: true },
  ];
  assert.equal(
    naverLocalSearchActiveIn(list, new Date("2026-12-11T14:59:59Z")),
    false,
  );
  assert.equal(
    naverLocalSearchActiveIn(list, new Date("2026-12-11T15:00:00Z")),
    true,
  );
  const later = [
    { effective: "2027-01-10", until: null },
    { effective: "2026-12-12", until: "2027-01-10", naverLocalSearch: true },
  ];
  assert.equal(
    naverLocalSearchActiveIn(later, new Date("2027-01-10T00:00:00Z")),
    false,
  );
});

test("appInquiryActiveIn: 표지 판의 시행일(한국 날짜)부터, 뒤 판이 빼면 꺼짐", () => {
  const list = [
    { effective: "2026-12-13", until: null, appInquiry: true },
    { effective: "2026-12-12", until: "2026-12-13" },
  ];
  assert.equal(
    appInquiryActiveIn(list, new Date("2026-12-12T14:59:59Z")),
    false,
  );
  assert.equal(
    appInquiryActiveIn(list, new Date("2026-12-12T15:00:00Z")),
    true,
  );
  const later = [
    { effective: "2027-01-10", until: null },
    { effective: "2026-12-13", until: "2027-01-10", appInquiry: true },
  ];
  assert.equal(
    appInquiryActiveIn(later, new Date("2027-01-10T00:00:00Z")),
    false,
  );
});

test("kakaoMapsActiveIn: 표지 판의 시행일(한국 날짜)부터, 표지 없는 판은 꺼짐", () => {
  const list = [{ effective: "2026-12-12", until: null, kakaoMaps: true }];
  assert.equal(
    kakaoMapsActiveIn(list, new Date("2026-12-11T14:59:59Z")),
    false,
  );
  assert.equal(kakaoMapsActiveIn(list, new Date("2026-12-11T15:00:00Z")), true);
  const later = [
    { effective: "2027-01-10", until: null },
    { effective: "2026-12-12", until: "2027-01-10", kakaoMaps: true },
  ];
  assert.equal(
    kakaoMapsActiveIn(later, new Date("2027-01-10T00:00:00Z")),
    false,
  );
});

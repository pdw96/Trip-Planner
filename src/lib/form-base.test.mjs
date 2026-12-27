import assert from "node:assert/strict";
import test from "node:test";
import {
  baseName,
  keepScheduleFields,
  readBase,
  remainingBase,
  untouched,
} from "./form-base.ts";

const BASE = {
  date: "2026-12-31",
  time: "10:00",
  title: "",
  memo: "",
  place: "광안리해수욕장",
  placeId: "p1",
  googlePlaceId: "",
  kakaoPlaceId: "",
};
const CURRENT = {
  date: "2027-01-01",
  time: "11:00:00",
  title: "드론쇼",
  memo: "8시, 만남의 광장 앞",
  place: "민락수변공원",
  placeId: "p2",
};

test("양식을 열 때의 값과 같으면 손대지 않은 칸이다", () => {
  assert.equal(untouched({ memo: "a" }, { memo: "a" }, "memo"), true);
  assert.equal(untouched({ memo: "a" }, { memo: "b" }, "memo"), false);
  // 지운 것도 고친 것이다.
  assert.equal(untouched({ memo: "a" }, { memo: "" }, "memo"), false);
});

test("열 때의 값을 보내지 않은 양식(배포 전에 연 화면)은 모두 고친 칸으로 본다", () => {
  assert.equal(untouched({}, { memo: "" }, "memo"), false);
});

test("전송하며 바뀐 줄바꿈은 고친 것으로 보지 않는다", () => {
  assert.equal(untouched({ memo: "a\nb" }, { memo: "a\r\nb" }, "memo"), true);
});

test("보낸 칸만 읽는다", () => {
  const form = new FormData();
  form.set(baseName("memo"), "");
  form.set("title", "제목");
  assert.deepEqual(readBase(form, ["title", "memo"]), { memo: "" });
});

test("시각만 고치면 그 사이 남이 고친 나머지 칸은 지금 값으로 둔다(#347)", () => {
  // 이어진 장소를 고른 양식은 place 글자를 보내지 않는다.
  const sent = { ...BASE, place: "", time: "19:30", estimateAmount: "100" };
  assert.deepEqual(keepScheduleFields(sent, BASE, CURRENT), {
    ...sent,
    date: "2027-01-01",
    title: "드론쇼",
    memo: "8시, 만남의 광장 앞",
    place: "민락수변공원",
    placeId: "p2",
  });
});

test("손대지 않은 시각은 양식 모양(시:분)으로, 빈 값은 빈 글자로 둔다", () => {
  const empty = { ...CURRENT, title: null, memo: null, placeId: null };
  const kept = keepScheduleFields({ ...BASE, memo: "내 메모" }, BASE, empty);
  assert.equal(kept.time, "11:00");
  assert.equal(kept.title, "");
  assert.equal(kept.placeId, "");
  assert.equal(kept.memo, "내 메모");
  assert.equal(
    keepScheduleFields(BASE, BASE, { ...CURRENT, time: null }).time,
    "",
  );
});

test("장소는 한 덩어리다: 다른 장소·직접 적기·새 장소를 고르면 고친 값을 쓴다", () => {
  for (const change of [
    { placeId: "p3", place: "" },
    { placeId: "", place: "직접 적은 곳" },
    { placeId: "", place: "" },
    { googlePlaceId: "g1" },
    { kakaoPlaceId: "123" },
  ]) {
    const sent = { ...BASE, ...change };
    const kept = keepScheduleFields(sent, BASE, CURRENT);
    assert.equal(kept.placeId, sent.placeId);
    assert.equal(kept.place, sent.place);
  }
});

test("직접 적은 장소는 글자까지 같아야 손대지 않은 것이다", () => {
  const base = { ...BASE, placeId: "", place: "숙소 근처" };
  assert.equal(keepScheduleFields(base, base, CURRENT).placeId, "p2");
  const sent = { ...base, place: "역 근처" };
  assert.equal(keepScheduleFields(sent, base, CURRENT).place, "역 근처");
});

test("한 번 고쳐 보낸 칸은 처음 값으로 되돌려도 고친 칸으로 남는다", () => {
  // 저장됐지만 응답이 끊긴 뒤 처음 값으로 되돌려 저장하면, 되돌린 값이 저장돼야 한다.
  const left = remainingBase(
    { memo: "처음", title: "제목" },
    { memo: "고침", title: "제목" },
  );
  assert.deepEqual(left, { title: "제목" });
  assert.equal(untouched(left, { memo: "처음" }, "memo"), false);
});

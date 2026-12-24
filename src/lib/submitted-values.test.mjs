import assert from "node:assert/strict";
import test from "node:test";
import { submittedValues } from "./submitted-values.ts";

test("보낸 글자를 상태의 칸마다 옮긴다", () => {
  const form = new FormData();
  form.set("title", "고친 제목");
  form.set("memo", "");
  assert.deepEqual(
    submittedValues({ title: "옛 제목", memo: "옛 메모" }, form),
    {
      title: "고친 제목",
      memo: "",
    },
  );
});

test("보내지 않은 칸은 서버가 읽는 것처럼 빈 글자다(지난 결과의 고른 장소가 되살아나지 않게)", () => {
  const form = new FormData();
  form.set("place", "직접 적은 곳");
  assert.deepEqual(
    submittedValues({ place: "", googlePlaceId: "지난번에 고른 id" }, form),
    { place: "직접 적은 곳", googlePlaceId: "" },
  );
});

test("상태에 없는 칸과 파일은 옮기지 않는다", () => {
  const form = new FormData();
  form.set("sides", "mine");
  form.set("title", new File(["x"], "x.txt"));
  assert.deepEqual(submittedValues({ title: "옛 제목" }, form), { title: "" });
});

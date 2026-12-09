import assert from "node:assert/strict";
import { test } from "node:test";
import { drawMap, toneOf } from "./geo-svg.ts";

// 상자 고리: [경도, 위도, …], 닫는 점 없음.
const box = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const points = (d) => {
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out = [];
  for (let i = 0; i < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  return out;
};
const allPaths = (frame) => [frame.outline.d, ...frame.layers.map((l) => l.d)];
const base = {
  outline: [],
  outlineTone: 0,
  shapes: [],
  keepFarIslands: false,
  width: 358,
  height: 300,
};

test("맞춤: fits one square into the frame with a 14px margin, centered", () => {
  const map = drawMap({ ...base, outline: [box(0, 0, 1, 1)] });
  const pts = points(map.main.outline.d);
  assert.ok(pts.length >= 4);
  for (const [x, y] of pts) {
    assert.ok(x >= 14 && x <= 344, `x ${x}`);
    assert.ok(y >= 14 && y <= 286, `y ${y}`);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs) - 358) <= 0.2);
  assert.ok(Math.abs(Math.min(...ys) + Math.max(...ys) - 300) <= 0.2);
  // 세로가 막는 축: 위아래 여백이 정확히 14px.
  assert.equal(Math.min(...ys), 14);
  assert.equal(Math.max(...ys), 286);
  assert.equal(map.inset, null);
});

const far = (tone, keepFarIslands) =>
  drawMap({
    ...base,
    keepFarIslands,
    shapes: [
      { id: "big", rings: [box(0, 0, 10, 10)], tone: 0, label: null },
      { id: "far", rings: [box(30, 0, 30.5, 0.5)], tone, label: null },
    ],
  });

test("먼 섬: 한국은 상자로", () => {
  const map = far(0, true);
  assert.notEqual(map.inset, null);
  // 본토 그림에는 큰 고리(네 점)만 있다.
  const mainPts = allPaths(map.main).flatMap(points);
  assert.equal(mainPts.length, 4);
  const insetPts = allPaths(map.inset).flatMap(points);
  assert.equal(insetPts.length, 4);
  const { x, y, w, h } = map.inset;
  for (const [px, py] of insetPts) {
    assert.ok(px >= x && px <= x + w && py >= y && py <= y + h);
  }
});

test("먼 섬: 해외 안 간 곳은 버림", () => {
  assert.equal(far(0, false).inset, null);
});

test("먼 섬: 해외 간 곳은 상자로", () => {
  const map = far(1, false);
  assert.notEqual(map.inset, null);
  assert.deepEqual(
    map.inset.layers.map((l) => l.tone),
    [1],
  );
});

test("아주 작은 섬은 점", () => {
  const map = drawMap({
    ...base,
    shapes: [
      { id: "big", rings: [box(0, 0, 10, 10)], tone: 0, label: null },
      {
        id: "dokdo",
        rings: [[10.5, 5, 10.501, 5, 10.501, 5.001, 10.5, 5.001]],
        tone: 2,
        label: null,
      },
    ],
  });
  assert.equal(map.main.dots.length, 1);
  assert.equal(map.main.dots[0].tone, 2);
  // 점이 된 고리는 path 에 다시 넣지 않는다.
  assert.deepEqual(
    map.main.layers.map((l) => l.tone),
    [0],
  );
});

test("겹치는 이름", () => {
  const map = drawMap({
    ...base,
    outline: [box(0, 0, 100, 100)],
    shapes: [
      { id: "a", rings: [box(50, 50, 55, 55)], tone: 1, label: "강릉" },
      { id: "b", rings: [box(55, 50, 60, 55)], tone: 1, label: "속초" },
    ],
  });
  assert.equal(map.main.labels.length, 1);
});

test("toneOf", () => {
  assert.equal(toneOf(0), 0);
  assert.equal(toneOf(1), 1);
  assert.equal(toneOf(5), 2);
});

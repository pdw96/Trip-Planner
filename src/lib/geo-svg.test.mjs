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

test("먼 섬: 작은 섬 사슬은 본토를 늘리지 않음", () => {
  // 0.8도 간격으로 멀어지는 작은 섬 25개. 첫 섬만 본토 상자 가까이 있다.
  const chain = Array.from({ length: 25 }, (_, i) =>
    box(10.5 + i * 0.8, 5, 10.8 + i * 0.8, 5.3),
  );
  const map = drawMap({
    ...base,
    shapes: [
      { id: "big", rings: [box(0, 0, 10, 10)], tone: 0, label: null },
      { id: "chain", rings: chain, tone: 0, label: null },
    ],
  });
  assert.equal(map.inset, null);
  // 본토 path = 큰 고리 + 첫 섬(각 네 점). 먼 끝(경도 30 근처)은 없다.
  const mainPts = allPaths(map.main).flatMap(points);
  assert.equal(mainPts.length, 8);
});

test("본토의 안 간 작은 바위섬은 점을 찍지 않음", () => {
  const islets = [0, 1, 2, 3].map((i) => [
    10.3 + i * 0.2,
    3,
    10.301 + i * 0.2,
    3,
    10.301 + i * 0.2,
    3.001,
  ]);
  const map = drawMap({
    ...base,
    shapes: [
      { id: "big", rings: [box(0, 0, 10, 10)], tone: 0, label: null },
      { id: "islets", rings: islets, tone: 0, label: null },
    ],
  });
  assert.equal(map.main.dots.length, 0);
});

test("귀퉁이 상자: 먼 고리 쪽 귀퉁이, 그 아래 이름은 뺌", () => {
  const big = { id: "big", rings: [box(0, 0, 10, 10)], tone: 0, label: null };
  const corner = { id: "c", rings: [box(9, 9, 10, 10)], tone: 1, label: "가" };
  // 북동쪽 먼 섬 → 오른쪽 위. 오른쪽 위 구석의 이름은 상자와 겹쳐 뺀다.
  const ne = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [
      big,
      corner,
      { id: "f", rings: [box(30, 20, 30.5, 20.5)], tone: 0, label: null },
    ],
  });
  assert.ok(ne.inset.x > 0);
  assert.equal(ne.inset.y, 0);
  assert.equal(ne.main.labels.length, 0);
  // 남서쪽 먼 섬 → 왼쪽 아래. 이름은 상자와 멀어 남는다.
  const sw = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [
      big,
      corner,
      { id: "f", rings: [box(-20, -20, -19.5, -19.5)], tone: 0, label: null },
    ],
  });
  assert.equal(sw.inset.x, 0);
  assert.equal(sw.inset.y + sw.inset.h, 300);
  assert.equal(sw.main.labels.length, 1);
});

test("귀퉁이 상자: 작은 고리마다 점, 테두리에서 4px 안", () => {
  const map = drawMap({
    ...base,
    keepFarIslands: true,
    outline: [
      box(0, 0, 10, 10),
      box(30, 5, 30.5, 5.5),
      [33, 5, 33.001, 5, 33.001, 5.001],
    ],
  });
  assert.equal(map.inset.dots.length, 1);
  const { x, y, w, h, dots } = map.inset;
  for (const d of dots) {
    assert.ok(
      d.x >= x + 4 && d.x <= x + w - 4 && d.y >= y + 4 && d.y <= y + h - 4,
    );
  }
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

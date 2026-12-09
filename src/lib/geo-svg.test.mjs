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

const bigShape = {
  id: "big",
  rings: [box(0, 0, 10, 10)],
  tone: 0,
  label: null,
};
const farAt = (x, y) => ({
  id: "f",
  rings: [box(x, y, x + 0.5, y + 0.5)],
  tone: 0,
  label: null,
});

test("귀퉁이 상자: 겹침이 같으면 먼 고리 쪽 귀퉁이", () => {
  // 네 귀퉁이에 본토 꼭짓점이 하나씩(같음) → 먼 고리 방향으로 고른다.
  const ne = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [bigShape, farAt(30, 20)],
  });
  assert.ok(ne.inset.x > 0);
  assert.equal(ne.inset.y, 0);
  const sw = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [bigShape, farAt(-20, -20)],
  });
  assert.equal(sw.inset.x, 0);
  assert.equal(sw.inset.y + sw.inset.h, 300);
});

test("귀퉁이 상자: 본토가 채운 귀퉁이는 피함", () => {
  // 먼 고리는 북동쪽이지만 오른쪽 위 귀퉁이에 본토가 있다.
  const fill = { id: "ne", rings: [box(8, 8, 9.5, 9.5)], tone: 0, label: null };
  const map = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [bigShape, fill, farAt(30, 20)],
  });
  assert.ok(!(map.inset.x > 0 && map.inset.y === 0), JSON.stringify(map.inset));
});

test("귀퉁이 상자: 상자와 겹치는 이름은 뺌", () => {
  // 다른 세 귀퉁이를 본토로 채워 상자가 오른쪽 위로 가게 하고,
  // 꼭짓점은 귀퉁이 밖이지만 상자 가운데가 귀퉁이 안인 삼각형에 이름을 단다.
  const fillers = [
    box(0.5, 8.5, 1.5, 9.5),
    box(0.5, 0.5, 1.5, 1.5),
    box(8.5, 0.5, 9.5, 1.5),
  ].map((r, i) => ({ id: `fill${i}`, rings: [r], tone: 0, label: null }));
  const tri = {
    id: "tri",
    rings: [[5, 10, 10, 10, 10, 5]],
    tone: 1,
    label: "가",
  };
  const shapes = [bigShape, ...fillers, tri];
  assert.equal(drawMap({ ...base, shapes }).main.labels.length, 1);
  const map = drawMap({
    ...base,
    keepFarIslands: true,
    shapes: [...shapes, farAt(30, 20)],
  });
  assert.ok(map.inset.x > 0);
  assert.equal(map.inset.y, 0);
  assert.equal(map.main.labels.length, 0);
});

test("먼 섬: 한국은 가까운 작은 섬을 본토에 둠", () => {
  // 큰 고리(긴 변 10)에서 2도 떨어진 작은 섬: 0.1 × 10 보다 멀고 0.35 × 10 보다 가깝다.
  const shapes = [
    bigShape,
    { id: "near", rings: [box(12, 5, 12.5, 5.5)], tone: 0, label: null },
  ];
  const kr = drawMap({ ...base, keepFarIslands: true, shapes });
  assert.equal(kr.inset, null);
  assert.equal(allPaths(kr.main).flatMap(points).length, 8);
  const overseas = drawMap({ ...base, keepFarIslands: false, shapes });
  assert.equal(overseas.inset, null);
  assert.equal(allPaths(overseas.main).flatMap(points).length, 4);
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

test("긴 이름은 칸 밖으로 나가지 않게 안쪽으로 민다", () => {
  const text = "라스알카이마 토후국";
  const map = drawMap({
    ...base,
    outline: [box(0, 0, 100, 10)],
    shapes: [{ id: "edge", rings: [box(99, 4, 100, 5)], tone: 1, label: text }],
  });
  assert.equal(map.main.labels.length, 1);
  const { x, y } = map.main.labels[0];
  const half = (text.length * 12) / 2;
  assert.ok(x - half >= 0 && x + half <= 358, `x ${x}`);
  assert.ok(y - 7 >= 0 && y + 7 <= 300, `y ${y}`);
});

test("빈 입력", () => {
  const map = drawMap(base);
  assert.equal(map.inset, null);
  assert.deepEqual(map.main.outline, { id: "outline", tone: 0, d: "" });
  assert.deepEqual(map.main.layers, []);
  assert.deepEqual(map.main.dots, []);
  assert.deepEqual(map.main.labels, []);
});

test("윤곽만(광역시·지역 없는 나라): outline 색으로, layers·점 없음", () => {
  const map = drawMap({
    ...base,
    outlineTone: 2,
    outline: [box(0, 0, 10, 10), [10.5, 5, 10.501, 5, 10.501, 5.001]],
  });
  assert.equal(map.main.outline.tone, 2);
  assert.equal(points(map.main.outline.d).length, 4);
  assert.deepEqual(map.main.layers, []);
  assert.deepEqual(map.main.dots, []);
  assert.equal(map.inset, null);
});

// 바깥 고리는 반시계, 구멍은 시계 방향(경계 자료와 같음).
const hole = (x0, y0, x1, y1) => [x0, y0, x0, y1, x1, y1, x1, y0];

test("바깥 고리와 구멍은 한 d 안의 두 하위 경로", () => {
  const map = drawMap({
    ...base,
    outline: [box(0, 0, 10, 10), hole(3, 3, 7, 7)],
  });
  assert.equal(map.main.outline.d.match(/M/g).length, 2);
  assert.equal(map.main.outline.d.match(/Z/g).length, 2);
});

test("작은 구멍은 점이 되지 않음", () => {
  // 귀퉁이 상자: 먼 섬 안의 작은 구멍.
  const inset = drawMap({
    ...base,
    keepFarIslands: true,
    outline: [
      box(0, 0, 10, 10),
      box(30, 0, 30.5, 0.5),
      hole(30.2, 0.2, 30.201, 0.201),
    ],
  });
  assert.notEqual(inset.inset, null);
  assert.deepEqual(inset.inset.dots, []);
  // 본토: 넓은 고리가 귀퉁이 상자로 간 다녀온 shape 의, 본토 쪽 작은 구멍.
  const main = drawMap({
    ...base,
    shapes: [
      bigShape,
      {
        id: "v",
        rings: [box(30, 0, 30.5, 0.5), hole(5, 5, 5.001, 5.001)],
        tone: 1,
        label: null,
      },
    ],
  });
  assert.notEqual(main.inset, null);
  assert.deepEqual(main.main.dots, []);
});

test("toneOf", () => {
  assert.equal(toneOf(0), 0);
  assert.equal(toneOf(1), 1);
  assert.equal(toneOf(5), 2);
});

test("같은 횟수로 겹친 지역: shape 마다 path 를 따로 둔다(evenodd 로 지워지지 않게)", () => {
  // 바깥 shape 는 구멍(반대 방향 고리)이 있고 안쪽 shape 가 그 구멍을 채운다.
  const hole = box(4, 4, 6, 6).reverse();
  const map = drawMap({
    ...base,
    shapes: [
      { id: "outer", rings: [box(0, 0, 10, 10), hole], tone: 1, label: null },
      { id: "inner", rings: [box(4, 4, 6, 6)], tone: 1, label: null },
    ],
  });
  const layers = map.main.layers;
  assert.deepEqual(layers.map((l) => l.id).sort(), ["inner", "outer"]);
  const inner = layers.find((l) => l.id === "inner");
  assert.equal(points(inner.d).length, 4);
});

test("shape 별 layer 는 tone 이 낮은 것부터(진한 색이 위)", () => {
  const map = drawMap({
    ...base,
    shapes: [
      { id: "a", rings: [box(0, 0, 4, 4)], tone: 2, label: null },
      { id: "b", rings: [box(4, 0, 8, 4)], tone: 1, label: null },
      { id: "c", rings: [box(0, 4, 4, 8)], tone: 0, label: null },
    ],
  });
  assert.deepEqual(
    map.main.layers.map((l) => l.id),
    ["c", "b", "a"],
  );
});

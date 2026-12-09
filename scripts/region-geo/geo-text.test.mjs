import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGeo } from "../../src/lib/region-geo/index.ts";
import { encodeLine, joinAntimeridian } from "./geo-text.mjs";

test("encodeLine → parseGeo: 소수 3자리로 되돌아오고 닫는 점은 뺀다", () => {
  const ring = [
    [126.9784, 37.5665],
    [127.0011, 37.5],
    [126.95, 37.4996],
    [126.9784, 37.5665],
  ];
  const hole = [
    [-0.1, -0.2],
    [0.3, -0.2],
    [0.3, 0.1],
    [-0.1, -0.2],
  ];
  const text = [
    encodeLine("u", "ChIJ-a_b", [ring]),
    encodeLine("p", "ChIJc", [ring, hole]),
  ].join("\n");
  const geo = parseGeo(`\n${text}\n`);
  assert.deepEqual(geo.units["ChIJ-a_b"], [
    [126.978, 37.567, 127.001, 37.5, 126.95, 37.5],
  ]);
  assert.deepEqual(geo.parts.ChIJc[1], [-0.1, -0.2, 0.3, -0.2, 0.3, 0.1]);
});

test("encodeLine: 둘째 점부터 앞 점과의 차를 천분의 1도 정수로 적는다", () => {
  const line = encodeLine("u", "x", [
    [
      [127.5, 37.25],
      [127.501, 37.249],
      [127.4995, 37.2484],
      [127.5, 37.25],
    ],
  ]);
  // 127.4995 → 127500(반올림), 37.2484 → 37248
  assert.equal(line, "u\tx\t127500 37250 1 -1 -1 -1");
});

test("encodeLine: 반올림해서 같아진 점은 하나로 줄인다", () => {
  const line = encodeLine("u", "x", [
    [
      [1, 1],
      [1.0001, 1.0001],
      [2, 1],
      [2, 2],
      [1, 1],
    ],
  ]);
  assert.equal(line, "u\tx\t1000 1000 1000 0 0 1000");
});

test("encodeLine: 점이 셋 아래로 줄어든 고리는 뺀다", () => {
  const line = encodeLine("u", "x", [
    [
      [1, 1],
      [1.0001, 1.0002],
      [1.0002, 1.0001],
      [1, 1],
    ],
    [
      [2, 2],
      [3, 2],
      [3, 3],
      [2, 2],
    ],
  ]);
  assert.equal(line, "u\tx\t2000 2000 1000 0 0 1000");
});

test("encodeLine: 나눔 글자·템플릿 글자가 든 ID 는 거절", () => {
  const ring = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
  ];
  for (const id of ["a\tb", "a\nb", "a;b", "a b", "a`b", "a$b", "a\\b", ""]) {
    assert.throws(() => encodeLine("u", id, [ring]), id);
  }
  assert.throws(() => encodeLine("u", "x", [[[Number.NaN, 0], ...ring]]));
});

test("joinAntimeridian: 180도 양쪽에 걸친 나라는 작은 쪽 고리를 ±360 옮긴다", () => {
  const big = [
    [170, 60],
    [180, 60],
    [180, 70],
    [170, 70],
    [170, 60],
  ];
  const small = [
    [-180, 65],
    [-178, 65],
    [-178, 66],
    [-180, 65],
  ];
  const [a, b] = joinAntimeridian([big, small]);
  assert.deepEqual(a, big);
  assert.deepEqual(b, [
    [180, 65],
    [182, 65],
    [182, 66],
    [180, 65],
  ]);
});

test("joinAntimeridian: 걸치지 않은 나라는 그대로", () => {
  const r1 = [
    [-10, 0],
    [10, 0],
    [10, 5],
    [-10, 0],
  ];
  const r2 = [
    [100, 0],
    [110, 0],
    [110, 5],
    [100, 0],
  ];
  assert.deepEqual(joinAntimeridian([r1, r2]), [r1, r2]);
});

test("joinAntimeridian: 이미 180도 넘게 펼쳐진 고리가 있으면(남극) 옮기지 않는다", () => {
  const main = [
    [-180, -90],
    [180, -90],
    [180, -70],
    [-180, -70],
    [-180, -90],
  ];
  const island = [
    [175, -65],
    [176, -65],
    [176, -64],
    [175, -65],
  ];
  const west = [
    [-175, -65],
    [-174, -65],
    [-174, -64],
    [-175, -65],
  ];
  assert.deepEqual(joinAntimeridian([main, island, west]), [
    main,
    island,
    west,
  ]);
});

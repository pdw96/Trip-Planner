// 다녀온 곳 지도 그리기(#126, 설계 §6.4): 경계 고리 → SVG path 글자. 순수 함수라 아무 모듈도 가져오지 않는다.
// 좌표는 모두 한 SVG 좌표계(0,0 ~ width,height)의 값이다. 귀퉁이 상자(inset)의 path 도 그 좌표계 안의 절대 좌표.
// 귀퉁이 상자는 고른 귀퉁이(본토 꼭짓점이 가장 적게 드는 곳)에 테두리를 붙여 놓이고(폭·높이 각 34%),
// 여백 6px 은 상자 안쪽에 둔다. 본토 칸은 상자 때문에 줄지 않는다(귀퉁이가 겹칠 수 있다).
// path 는 fill-rule="evenodd" 로 그린다(바깥 고리와 구멍 고리가 한 목록에 섞여 있다).

export type Tone = 0 | 1 | 2; // 0 안 감, 1 = 1번, 2 = 2번 넘게
export type GeoRing = readonly number[]; // region-geo 의 Ring 과 같은 모양(타입만 다시 적음, import 금지)
export type MapShape = {
  id: string;
  rings: readonly GeoRing[];
  tone: Tone;
  label: string | null;
};
export type MapInput = {
  outline: readonly GeoRing[];
  outlineTone: Tone;
  shapes: readonly MapShape[];
  keepFarIslands: boolean;
  width: number;
  height: number;
};
// layers 는 shape 마다 하나(id = shape id). evenodd 로 그리므로 서로 겹친 shape 의 고리가 섞여 지워지지 않게 나눈다.
export type MapLayer = { id: string; tone: Tone; d: string };
export type MapFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
  outline: MapLayer;
  layers: MapLayer[];
  dots: { x: number; y: number; tone: Tone }[];
  labels: { x: number; y: number; text: string }[];
};
export type MapDrawing = { main: MapFrame; inset: MapFrame | null };

const MARGIN = 14;
const INSET_MARGIN = 6;
const INSET_SHARE = 0.34;
const NEAR_SHARE = 0.1; // 본토 상자 긴 변 × 0.1 안이면 본토
const KEEP_NEAR_SHARE = 0.35; // keepFarIslands 일 때 본토 상자 긴 변 × 0.35 안의 먼 고리도 본토(제주 마라도·가파도)
const GROW_SHARE = 0.05; // 가장 넓은 고리의 5% 이상인 고리만 본토 상자를 넓힌다(작은 섬 사슬이 상자를 끌고 가지 않게)
const DOT_INSET_PX = 4; // 점 가운데는 칸 테두리에서 이만큼 안쪽(지도는 반지름 3 으로 그린다)
const DOT_PX = 3; // 투영 뒤 가로·세로가 모두 이보다 작으면 작은 고리(색은 그 shape 의 tone, outline 고리면 outlineTone)
const LABEL_CHAR_PX = 12;
const LABEL_H_PX = 14;

type Box = { minX: number; minY: number; maxX: number; maxY: number };
type Item = {
  ring: GeoRing;
  box: Box;
  area: number; // 위도 cos 로 가로를 줄인 도 단위 넓이
  hole: boolean; // 그 shape(또는 outline)의 가장 넓은 고리와 감긴 방향이 반대 = 구멍. 점이 되지 않는다.
  tone: Tone;
  shape: MapShape | null; // null = outline 고리
};

export function toneOf(tripCount: number): Tone {
  if (tripCount >= 2) return 2;
  return tripCount >= 1 ? 1 : 0;
}

const cosLat = (box: Box) =>
  Math.cos((((box.minY + box.maxY) / 2) * Math.PI) / 180);

function ringBox(ring: GeoRing): Box {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    const x = ring[i];
    const y = ring[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/** 부호 있는 넓이(감긴 방향에 따라 +/-). */
function ringArea(ring: GeoRing, k: number): number {
  let sum = 0;
  const n = Math.floor(ring.length / 2);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sum +=
      ring[i * 2] * k * ring[j * 2 + 1] - ring[j * 2] * k * ring[i * 2 + 1];
  }
  return sum / 2;
}

const unionBox = (a: Box, b: Box): Box => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

const boxesTouch = (a: Box, b: Box) =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

const clamp = (v: number, lo: number, hi: number) =>
  lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi);

const round1 = (v: number) => String(Math.round(v * 10) / 10);

const boxGap = (mb: Box, b: Box, k: number) =>
  Math.max(
    Math.max(0, b.minX - mb.maxX, mb.minX - b.maxX) * k,
    Math.max(0, b.minY - mb.maxY, mb.minY - b.maxY),
  );
const longSide = (mb: Box, k: number) =>
  Math.max((mb.maxX - mb.minX) * k, mb.maxY - mb.minY);
const nearLimit = (mb: Box, k: number) => longSide(mb, k) * NEAR_SHARE;

/**
 * 본토 고리들. 가장 넓은 고리의 상자에서 시작해, 넓은 고리(가장 넓은 것의 5% 이상)가 상자 가장자리에서
 * (상자 긴 변 × 0.1) 안에 들면 더하며 상자를 넓힌다. 작은 고리는 마지막 상자 안이나 같은 거리 안이면 본토지만
 * 상자를 넓히지 않는다. keepFarIslands(한국)이면 마지막 상자에서 (긴 변 × 0.35) 안의 고리도 한 번에 더한다
 * (사슬로 늘리지 않음). 나머지 = 먼 고리.
 */
function mainland(items: readonly Item[], keepFarIslands: boolean): Set<Item> {
  const main = new Set<Item>();
  if (items.length === 0) return main;
  let start = items[0];
  for (const it of items) if (it.area > start.area) start = it;
  main.add(start);
  let mb = start.box;
  const k = cosLat(start.box);
  const big = items.filter((it) => it.area >= start.area * GROW_SHARE);
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of big) {
      if (main.has(it)) continue;
      if (boxGap(mb, it.box, k) <= nearLimit(mb, k)) {
        main.add(it);
        mb = unionBox(mb, it.box);
        grew = true;
      }
    }
  }
  const limit = nearLimit(mb, k);
  for (const it of items) {
    if (!main.has(it) && boxGap(mb, it.box, k) <= limit) main.add(it);
  }
  if (keepFarIslands) {
    const keepLimit = longSide(mb, k) * KEEP_NEAR_SHARE;
    for (const it of items) {
      if (!main.has(it) && boxGap(mb, it.box, k) <= keepLimit) main.add(it);
    }
  }
  return main;
}

type Rect = { x: number; y: number; w: number; h: number };

/** 고리들의 상자를 칸 안 여백 안에 가운데 맞추는 등장방형 투영. items 는 비어 있지 않아야 한다. */
function fit(items: readonly Item[], frame: Rect, margin: number) {
  let bb = items[0].box;
  for (const it of items) bb = unionBox(bb, it.box);
  const k = cosLat(bb);
  const bw = (bb.maxX - bb.minX) * k;
  const bh = bb.maxY - bb.minY;
  const availW = Math.max(frame.w - margin * 2, 0);
  const availH = Math.max(frame.h - margin * 2, 0);
  const scales = [bw > 0 ? availW / bw : null, bh > 0 ? availH / bh : null];
  const finite = scales.filter((v): v is number => v !== null);
  const s = finite.length > 0 ? Math.min(...finite) : 1;
  const offX = frame.x + (frame.w - bw * s) / 2;
  const offY = frame.y + (frame.h - bh * s) / 2;
  const px = (lng: number) => offX + (lng - bb.minX) * k * s;
  const py = (lat: number) => offY + (bb.maxY - lat) * s;
  return { k, s, px, py };
}

type FrameOptions = {
  margin: number;
  outlineTone: Tone;
  /** true: 작은 고리마다 점(귀퉁이 상자). false: 보이는 고리가 하나도 없는 outline·다녀온 shape 만 점 하나(본토). */
  dotEveryTiny: boolean;
  labels: boolean;
  /** 이름 상자가 이 사각형(귀퉁이 상자)과 겹치면 뺀다. */
  avoid: Box | null;
};

function drawFrame(
  items: readonly Item[],
  frame: Rect,
  opt: FrameOptions,
): MapFrame {
  const out: MapFrame = {
    x: Number(round1(frame.x)),
    y: Number(round1(frame.y)),
    w: Number(round1(frame.w)),
    h: Number(round1(frame.h)),
    outline: { id: "outline", tone: opt.outlineTone, d: "" },
    layers: [],
    dots: [],
    labels: [],
  };
  if (items.length === 0) return out;
  const { k, s, px, py } = fit(items, frame, opt.margin);

  const outlineParts: string[] = [];
  const byShape = new Map<MapShape, string[]>();
  const dots: { x: number; y: number; tone: Tone }[] = [];
  const addDot = (it: Item) => {
    const x = Number(
      round1(
        clamp(
          px((it.box.minX + it.box.maxX) / 2),
          frame.x + DOT_INSET_PX,
          frame.x + frame.w - DOT_INSET_PX,
        ),
      ),
    );
    const y = Number(
      round1(
        clamp(
          py((it.box.minY + it.box.maxY) / 2),
          frame.y + DOT_INSET_PX,
          frame.y + frame.h - DOT_INSET_PX,
        ),
      ),
    );
    // 3px 안에 이미 점이 있으면 새로 찍지 않고 더 진한 색만 남긴다(outline·shape 의 같은 섬, 붙은 바위섬).
    const near = dots.find((p) => Math.hypot(p.x - x, p.y - y) < DOT_PX);
    if (!near) dots.push({ x, y, tone: it.tone });
    else if (near.tone < it.tone) near.tone = it.tone;
  };

  // 그릴 것(outline = null, 아니면 shape)마다: 보이는 고리가 있었는지, 가장 넓은 작은 고리.
  const visible = new Set<MapShape | null>();
  const largestTiny = new Map<MapShape | null, Item>();
  for (const it of items) {
    const { box } = it;
    if (
      (box.maxX - box.minX) * k * s < DOT_PX &&
      (box.maxY - box.minY) * s < DOT_PX
    ) {
      if (it.hole) continue;
      if (opt.dotEveryTiny) addDot(it);
      else {
        const prev = largestTiny.get(it.shape);
        if (!prev || it.area > prev.area) largestTiny.set(it.shape, it);
      }
      continue;
    }
    const pts: string[] = [];
    for (let i = 0; i + 1 < it.ring.length; i += 2) {
      const p = `${round1(px(it.ring[i]))} ${round1(py(it.ring[i + 1]))}`;
      if (pts[pts.length - 1] !== p) pts.push(p);
    }
    if (pts.length > 1 && pts[0] === pts[pts.length - 1]) pts.pop();
    if (pts.length < 3) continue;
    visible.add(it.shape);
    const d = `M${pts.join("L")}Z`;
    if (it.shape === null) outlineParts.push(d);
    else {
      const list = byShape.get(it.shape) ?? [];
      list.push(d);
      byShape.set(it.shape, list);
    }
  }
  // 본토: 작은 고리만 있는 outline·다녀온 shape 에 점 하나(그 밖의 작은 고리는 버린다).
  for (const [shape, it] of largestTiny) {
    if (visible.has(shape)) continue;
    if (shape !== null && shape.tone === 0) continue;
    addDot(it);
  }

  out.outline.d = outlineParts.join("");
  // 낮은 tone 부터(같으면 입력 순서): 다녀온 곳이 위에 그려진다.
  out.layers = [...byShape.entries()]
    .map(([shape, parts]) => ({
      id: shape.id,
      tone: shape.tone,
      d: parts.join(""),
    }))
    .sort((a, b) => a.tone - b.tone);
  out.dots = dots.sort((a, b) => a.tone - b.tone);

  if (opt.labels) {
    // 다녀온 shape 마다 본토 안 가장 넓은 고리의 상자 가운데. 넓은 것부터 놓고,
    // 앞서 놓인 이름이나 귀퉁이 상자와 겹치면 뺀다.
    const best = new Map<MapShape, Item>();
    for (const it of items) {
      const shape = it.shape;
      if (!shape || shape.tone === 0 || !shape.label) continue;
      const prev = best.get(shape);
      if (!prev || it.area > prev.area) best.set(shape, it);
    }
    const overlaps = (a: Box, b: Box) =>
      a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
    const placed: Box[] = [];
    for (const [shape, it] of [...best.entries()].sort(
      (a, b) => b[1].area - a[1].area,
    )) {
      const text = shape.label as string;
      const halfW = (text.length * LABEL_CHAR_PX) / 2;
      const halfH = LABEL_H_PX / 2;
      // 칸 가장자리의 이름("라스알카이마 토후국")이 잘리지 않게 이름 상자를 칸 안으로 민다.
      const x = clamp(
        px((it.box.minX + it.box.maxX) / 2),
        frame.x + halfW,
        frame.x + frame.w - halfW,
      );
      const y = clamp(
        py((it.box.minY + it.box.maxY) / 2),
        frame.y + halfH,
        frame.y + frame.h - halfH,
      );
      const lb = {
        minX: x - halfW,
        maxX: x + halfW,
        minY: y - halfH,
        maxY: y + halfH,
      };
      if (opt.avoid && overlaps(lb, opt.avoid)) continue;
      if (placed.some((p) => overlaps(p, lb))) continue;
      placed.push(lb);
      out.labels.push({ x: Number(round1(x)), y: Number(round1(y)), text });
    }
  }
  return out;
}

const boxOf = (list: readonly Item[]) =>
  list.reduce((acc, it) => unionBox(acc, it.box), list[0].box);

export function drawMap(input: MapInput): MapDrawing {
  const items: Item[] = [];
  const signs = new Map<Item, number>();
  const add = (ring: GeoRing, tone: Tone, shape: MapShape | null) => {
    if (ring.length < 2) return;
    const box = ringBox(ring);
    const signed = ringArea(ring, cosLat(box));
    const it = { ring, box, area: Math.abs(signed), hole: false, tone, shape };
    items.push(it);
    signs.set(it, Math.sign(signed));
  };
  for (const ring of input.outline) add(ring, input.outlineTone, null);
  for (const shape of input.shapes) {
    for (const ring of shape.rings) add(ring, shape.tone, shape);
  }
  // 구멍: 같은 shape(또는 outline)의 가장 넓은 고리와 감긴 방향이 반대인 고리.
  const largest = new Map<MapShape | null, Item>();
  for (const it of items) {
    const prev = largest.get(it.shape);
    if (!prev || it.area > prev.area) largest.set(it.shape, it);
  }
  for (const it of items) {
    const ref = largest.get(it.shape);
    const sign = signs.get(it) ?? 0;
    if (ref && sign !== 0 && sign === -(signs.get(ref) ?? 0)) it.hole = true;
  }

  const main = mainland(items, input.keepFarIslands);
  const farShapes = items.filter(
    (it) =>
      !main.has(it) &&
      it.shape !== null &&
      (input.keepFarIslands || it.tone > 0),
  );
  // 먼 outline 고리: keepFarIslands 이면 모두, 아니면 상자로 가는 shape 고리와 겹치는 것만(그 칸의 바탕).
  const farOutline = items.filter(
    (it) =>
      !main.has(it) &&
      it.shape === null &&
      (input.keepFarIslands ||
        farShapes.some((f) => boxesTouch(f.box, it.box))),
  );
  const mainItems = items.filter((it) => main.has(it));
  const farItems = [...farOutline, ...farShapes];

  const { width, height, outlineTone } = input;
  const mainRect = { x: 0, y: 0, w: width, h: height };
  let insetRect: Rect | null = null;
  if (farItems.length > 0) {
    // 귀퉁이: 본토 고리의 꼭짓점이 가장 적게 드는 귀퉁이. 같으면 먼 고리 상자 가운데가
    // 본토 상자 가운데의 어느 쪽인지(왼·오른, 위·아래)에 맞는 것.
    const w = width * INSET_SHARE;
    const h = height * INSET_SHARE;
    const fb = boxOf(farItems);
    const mb = mainItems.length > 0 ? boxOf(mainItems) : fb;
    const right = fb.minX + fb.maxX >= mb.minX + mb.maxX;
    const top = fb.minY + fb.maxY >= mb.minY + mb.maxY;
    const corners = [
      { right: true, top: true },
      { right: false, top: true },
      { right: false, top: false },
      { right: true, top: false },
    ].map((c) => ({
      ...c,
      rect: { x: c.right ? width - w : 0, y: c.top ? 0 : height - h, w, h },
      score: 0,
      miss: Number(c.right !== right) + Number(c.top !== top),
    }));
    if (mainItems.length > 0) {
      const { px, py } = fit(mainItems, mainRect, MARGIN);
      for (const it of mainItems) {
        for (let i = 0; i + 1 < it.ring.length; i += 2) {
          const x = px(it.ring[i]);
          const y = py(it.ring[i + 1]);
          for (const c of corners) {
            const r = c.rect;
            if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
              c.score++;
            }
          }
        }
      }
    }
    corners.sort((a, b) => a.score - b.score || a.miss - b.miss);
    insetRect = corners[0].rect;
  }
  const mainFrame = drawFrame(mainItems, mainRect, {
    margin: MARGIN,
    outlineTone,
    dotEveryTiny: false,
    labels: true,
    avoid: insetRect && {
      minX: insetRect.x,
      minY: insetRect.y,
      maxX: insetRect.x + insetRect.w,
      maxY: insetRect.y + insetRect.h,
    },
  });
  if (insetRect === null) return { main: mainFrame, inset: null };
  const inset = drawFrame(farItems, insetRect, {
    margin: INSET_MARGIN,
    outlineTone,
    dotEveryTiny: true,
    labels: false,
    avoid: null,
  });
  return { main: mainFrame, inset };
}

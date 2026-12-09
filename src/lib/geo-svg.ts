// 다녀온 곳 지도 그리기(#126, 설계 §6.4): 경계 고리 → SVG path 글자. 순수 함수라 아무 모듈도 가져오지 않는다.
// 좌표는 모두 한 SVG 좌표계(0,0 ~ width,height)의 값이다. 귀퉁이 상자(inset)의 path 도 그 좌표계 안의 절대 좌표.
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
export type MapLayer = { tone: Tone; d: string };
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
const NEAR_SHARE = 0.25; // 본토 상자 긴 변 × 0.25 안이면 본토
const DOT_PX = 3; // 투영 뒤 가로·세로가 모두 이보다 작으면 점(색은 그 shape 의 tone, outline 고리면 outlineTone)
const LABEL_CHAR_PX = 12;
const LABEL_H_PX = 14;

type Box = { minX: number; minY: number; maxX: number; maxY: number };
type Item = {
  ring: GeoRing;
  box: Box;
  area: number; // 위도 cos 로 가로를 줄인 도 단위 넓이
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

function ringArea(ring: GeoRing, k: number): number {
  let sum = 0;
  const n = Math.floor(ring.length / 2);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sum +=
      ring[i * 2] * k * ring[j * 2 + 1] - ring[j * 2] * k * ring[i * 2 + 1];
  }
  return Math.abs(sum) / 2;
}

const unionBox = (a: Box, b: Box): Box => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

const boxesTouch = (a: Box, b: Box) =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

const round1 = (v: number) => String(Math.round(v * 10) / 10);

/** 가장 넓은 고리의 상자에서 시작해 가까운 고리를 더하며 넓힌다. 돌려주는 것 = 본토 고리들. */
function mainland(items: readonly Item[]): Set<Item> {
  const main = new Set<Item>();
  if (items.length === 0) return main;
  let start = items[0];
  for (const it of items) if (it.area > start.area) start = it;
  main.add(start);
  let mb = start.box;
  const k = cosLat(start.box);
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of items) {
      if (main.has(it)) continue;
      const limit =
        Math.max((mb.maxX - mb.minX) * k, mb.maxY - mb.minY) * NEAR_SHARE;
      const dx = Math.max(0, it.box.minX - mb.maxX, mb.minX - it.box.maxX) * k;
      const dy = Math.max(0, it.box.minY - mb.maxY, mb.minY - it.box.maxY);
      if (Math.max(dx, dy) <= limit) {
        main.add(it);
        mb = unionBox(mb, it.box);
        grew = true;
      }
    }
  }
  return main;
}

function drawFrame(
  items: readonly Item[],
  frame: { x: number; y: number; w: number; h: number },
  margin: number,
  outlineTone: Tone,
  withLabels: boolean,
): MapFrame {
  const out: MapFrame = {
    x: Number(round1(frame.x)),
    y: Number(round1(frame.y)),
    w: Number(round1(frame.w)),
    h: Number(round1(frame.h)),
    outline: { tone: outlineTone, d: "" },
    layers: [],
    dots: [],
    labels: [],
  };
  if (items.length === 0) return out;

  let bb = items[0].box;
  for (const it of items) bb = unionBox(bb, it.box);
  const k = cosLat(bb);
  const bw = (bb.maxX - bb.minX) * k;
  const bh = bb.maxY - bb.minY;
  const availW = Math.max(frame.w - margin * 2, 0);
  const availH = Math.max(frame.h - margin * 2, 0);
  const scales = [bw > 0 ? availW / bw : null, bh > 0 ? availH / bh : null];
  const finite = scales.filter((s): s is number => s !== null);
  const s = finite.length > 0 ? Math.min(...finite) : 1;
  const offX = frame.x + (frame.w - bw * s) / 2;
  const offY = frame.y + (frame.h - bh * s) / 2;
  const px = (lng: number) => offX + (lng - bb.minX) * k * s;
  const py = (lat: number) => offY + (bb.maxY - lat) * s;

  const outlineParts: string[] = [];
  const byTone = new Map<Tone, string[]>();
  const dots: { x: number; y: number; tone: Tone }[] = [];

  for (const it of items) {
    const { box } = it;
    if (
      (box.maxX - box.minX) * k * s < DOT_PX &&
      (box.maxY - box.minY) * s < DOT_PX
    ) {
      const x = Number(round1(px((box.minX + box.maxX) / 2)));
      const y = Number(round1(py((box.minY + box.maxY) / 2)));
      // 3px 안에 이미 점이 있으면 새로 찍지 않고 더 진한 색만 남긴다(outline·shape 의 같은 섬, 붙은 바위섬).
      const near = dots.find((p) => Math.hypot(p.x - x, p.y - y) < DOT_PX);
      if (!near) dots.push({ x, y, tone: it.tone });
      else if (near.tone < it.tone) near.tone = it.tone;
      continue;
    }
    const pts: string[] = [];
    for (let i = 0; i + 1 < it.ring.length; i += 2) {
      const p = `${round1(px(it.ring[i]))} ${round1(py(it.ring[i + 1]))}`;
      if (pts[pts.length - 1] !== p) pts.push(p);
    }
    if (pts.length > 1 && pts[0] === pts[pts.length - 1]) pts.pop();
    if (pts.length < 3) continue;
    const d = `M${pts.join("L")}Z`;
    if (it.shape === null) outlineParts.push(d);
    else {
      const list = byTone.get(it.tone) ?? [];
      list.push(d);
      byTone.set(it.tone, list);
    }
  }

  out.outline.d = outlineParts.join("");
  out.layers = [...byTone.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tone, parts]) => ({ tone, d: parts.join("") }));
  out.dots = dots.sort((a, b) => a.tone - b.tone);

  if (withLabels) {
    // 다녀온 shape 마다 본토 안 가장 넓은 고리의 상자 가운데. 넓은 것부터 놓고, 앞서 놓인 이름과 겹치면 뺀다.
    const best = new Map<MapShape, Item>();
    for (const it of items) {
      const shape = it.shape;
      if (!shape || shape.tone === 0 || !shape.label) continue;
      const prev = best.get(shape);
      if (!prev || it.area > prev.area) best.set(shape, it);
    }
    const placed: Box[] = [];
    for (const [shape, it] of [...best.entries()].sort(
      (a, b) => b[1].area - a[1].area,
    )) {
      const text = shape.label as string;
      const x = px((it.box.minX + it.box.maxX) / 2);
      const y = py((it.box.minY + it.box.maxY) / 2);
      const halfW = (text.length * LABEL_CHAR_PX) / 2;
      const halfH = LABEL_H_PX / 2;
      const lb = {
        minX: x - halfW,
        maxX: x + halfW,
        minY: y - halfH,
        maxY: y + halfH,
      };
      if (
        placed.some(
          (p) =>
            p.minX < lb.maxX &&
            lb.minX < p.maxX &&
            p.minY < lb.maxY &&
            lb.minY < p.maxY,
        )
      ) {
        continue;
      }
      placed.push(lb);
      out.labels.push({ x: Number(round1(x)), y: Number(round1(y)), text });
    }
  }
  return out;
}

export function drawMap(input: MapInput): MapDrawing {
  const items: Item[] = [];
  const add = (ring: GeoRing, tone: Tone, shape: MapShape | null) => {
    if (ring.length < 2) return;
    const box = ringBox(ring);
    items.push({ ring, box, area: ringArea(ring, cosLat(box)), tone, shape });
  };
  for (const ring of input.outline) add(ring, input.outlineTone, null);
  for (const shape of input.shapes) {
    for (const ring of shape.rings) add(ring, shape.tone, shape);
  }

  const main = mainland(items);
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
  const mainFrame = drawFrame(
    mainItems,
    { x: 0, y: 0, w: width, h: height },
    MARGIN,
    outlineTone,
    true,
  );
  if (farItems.length === 0) return { main: mainFrame, inset: null };
  const w = width * INSET_SHARE;
  const h = height * INSET_SHARE;
  const inset = drawFrame(
    farItems,
    { x: width - w, y: 0, w, h },
    INSET_MARGIN,
    outlineTone,
    false,
  );
  return { main: mainFrame, inset };
}

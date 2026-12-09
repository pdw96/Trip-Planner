// 다녀온 곳 지도의 경계 표(src/lib/region-geo/<CC>.ts, index.ts)를 다시 만들 때 쓴다(#126, 설계
// docs/superpowers/specs/2026-12-09-visited-places-map-design.md §6.3).
//
// 열쇠는 지금 커밋된 지역 표(src/lib/region-table.ts)의 Google 지역 Place ID 다. 지역 표는 다시 만들지 않는다.
// - 나라: Natural Earth admin-0 한국 관점 판을 나라 코드(ISO_A2_EH)로 표의 country 행에 잇는다.
// - 해외 광역 지역: Natural Earth admin-1 줄을 (나라 코드, 이름)으로 표의 region 행에 잇고(match.mjs),
//   못 맞춘 줄만 지역 표 스크립트와 같은 방법(NE 대표점 역지오코딩 → administrative_area_level_1 의 placeId)으로 잇는다.
//   Google 이 준 이름·주소·좌표·경계는 읽지 않는다. 같은 ID 의 줄은 합치고, 나라 경계 안으로 자른다.
// - 한국: admdongkor 행정동을 표의 이름 규칙(scripts/region-table/korea-names.mjs)으로 도·시군에 잇는다. Google 호출 없음.
// 줄이기는 mapshaper(npx 로 버전 고정, package.json 에 넣지 않음). 작은 섬은 지우지 않는다(keep-shapes).
//
// Google Geocoding API v4. 키는 X-Goog-Api-Key 머리글(환경 변수 GOOGLE_MAPS_SERVER_KEY, 또는 프록시가 넣어 줌).
// 실행(클라우드 세션은 프록시를 쓰도록 NODE_USE_ENV_PROXY=1):
//   NODE_USE_ENV_PROXY=1 node scripts/region-geo/build.mjs \
//     --ne0 <ne_10m_admin_0_countries_kor.geojson> --ne1 <ne_10m_admin_1_states_provinces.geojson> \
//     --hjd <HangJeongDong_ver20261001.geojson> --cache <캐시 폴더> --review <검토 목록 파일> \
//     [--manual scripts/region-geo/manual-pairs.json] [--work <작업 폴더>] --out src/lib/region-geo
// 받은 응답은 --cache 폴더에 남겨 다시 돌릴 때 Google 을 다시 부르지 않는다(커밋하지 않는다).
// 손으로 정한 짝은 manual-pairs.json: { "<NE iso_3166_2 또는 ne_id>": "<표의 광역 지역 ID>" } (이름 짝보다 앞선다).

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, promisify } from "node:util";
import { REGION_ROWS } from "../../src/lib/region-table.ts";
import { encodeLine, joinAntimeridian } from "./geo-text.mjs";
import { matchKorea, matchOverseas, neName } from "./match.mjs";

const MAPSHAPER = "mapshaper@0.8.21";
// 줄이는 정도. 지도 칸(약 358×480 CSS px)에 나라의 본토 덩어리를 맞췄을 때 화소 하나 크기(m)에 곱한다.
// 휴대폰 화면(2~3배 화소)에서 경계가 뭉개지지 않는 값을 눈으로 보고 정했다.
const MAP_W = 358;
const MAP_H = 480;
const DETAIL = 0.6;
// 한국은 도 하나를 지도 칸에 채운다. 가장 작은 도(제주, 약 75km)를 채우면 화소 하나가 약 210m 이고, 좌표는
// 소수 3자리(약 100m)로 저장한다. 150m 는 KR.ts 가 300KB 를 넘어(약 360KB) 250m 로 정했다(약 250KB).
const KR_INTERVAL = 250;
// 작은 섬 근처 점: 이 근처에 작은 고리(섬 하나)가 그 도(와 시·군)에 없으면 실패한다(작은 섬을 지우지 않았는지 확인).
// 독도·백령도는 꼭 있어야 하고, 설계 §6.3 의 울릉도·서해5도·제주 부속 섬도 함께 본다.
const ISLANDS = [
  { name: "독도", lng: 131.868, lat: 37.242, region: "경상북도", city: "울릉" },
  { name: "울릉도", lng: 130.87, lat: 37.5, region: "경상북도", city: "울릉" },
  { name: "백령도", lng: 124.7, lat: 37.97, region: "인천", city: null },
  { name: "대청도", lng: 124.7, lat: 37.83, region: "인천", city: null },
  { name: "연평도", lng: 125.7, lat: 37.665, region: "인천", city: null },
  {
    name: "마라도",
    lng: 126.267,
    lat: 33.118,
    region: "제주특별자치도",
    city: "서귀포",
  },
  {
    name: "우도",
    lng: 126.95,
    lat: 33.505,
    region: "제주특별자치도",
    city: "제주",
  },
];

const { values: args } = parseArgs({
  options: {
    ne0: { type: "string" },
    ne1: { type: "string" },
    hjd: { type: "string" },
    cache: { type: "string" },
    review: { type: "string" },
    manual: {
      type: "string",
      default: "scripts/region-geo/manual-pairs.json",
    },
    work: { type: "string" },
    out: { type: "string" },
  },
});
for (const k of ["ne0", "ne1", "hjd", "cache", "review", "out"]) {
  if (!args[k]) throw new Error(`--${k} 가 필요하다`);
}
// --out 의 생성물만 바꾼다(다른 폴더를 잘못 주어 지우는 일이 없게).
if (basename(resolve(args.out)) !== "region-geo") {
  throw new Error(`--out 은 region-geo 폴더여야 한다: ${args.out}`);
}
const OUT_FILE = /^([A-Z]{2}|index)\.ts$/;
const KEY = process.env.GOOGLE_MAPS_SERVER_KEY ?? "proxy-injected";
mkdirSync(args.cache, { recursive: true });
const work = args.work ?? mkdtempSync(join(tmpdir(), "region-geo-"));
// --work 를 주지 않아 스스로 만든 작업 폴더는 성공하면 지우고, 실패하면 남겨 경로를 알린다.
let succeeded = false;
process.on("exit", () => {
  if (!succeeded && !args.work) console.error(`작업 폴더를 남김: ${work}`);
});
rmSync(join(work, "in"), { recursive: true, force: true });
rmSync(join(work, "out"), { recursive: true, force: true });
mkdirSync(join(work, "in"), { recursive: true });
mkdirSync(join(work, "out"), { recursive: true });

// --- Geocoding (캐시). scripts/region-table/build.mjs 와 같다 ---

const BASE = "https://geocode.googleapis.com/v4/geocode";
let calls = 0;

async function geocode(path, params = {}) {
  const url = `${BASE}/${path}?${new URLSearchParams(params)}`;
  const file = join(
    args.cache,
    `${createHash("sha256").update(url).digest("hex")}.json`,
  );
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  let last = 0;
  for (let attempt = 0; attempt < 7; attempt++) {
    calls++;
    const res = await fetch(url, {
      headers: {
        "X-Goog-Api-Key": KEY,
        "X-Goog-FieldMask": "results.placeId,results.types",
      },
      signal: AbortSignal.timeout(30_000),
    }).catch((e) => ({ ok: false, status: 0, error: e }));
    if (res.ok) {
      const body = await res.json();
      writeFileSync(file, JSON.stringify(body));
      return body;
    }
    last = res.status || res.error?.name;
    // 0 = 응답 없음(시간 초과·연결 끊김): 다시 해 본다.
    if (res.status !== 0 && res.status !== 429 && res.status < 500) {
      throw new Error(`geocode HTTP ${res.status}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`geocode: 재시도 끝 HTTP ${last} (${url.split("?")[0]})`);
}

const at = (lat, lng) => geocode(`location/${lat},${lng}`);

function firstId(body, type) {
  for (const r of body.results ?? []) {
    if (r.types?.includes(type)) return r.placeId;
  }
  return null;
}

async function pool(items, worker, size = 4) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await worker(items[i], i);
        if (i % 250 === 0)
          console.error(`  ${i}/${items.length} (호출 ${calls})`);
      }
    }),
  );
  return out;
}

// --- mapshaper ---

const run = promisify(execFile);
async function mapshaper(cmd) {
  try {
    await run("npx", ["-y", MAPSHAPER, "-quiet", ...cmd], {
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    throw new Error(`mapshaper 실패: ${cmd.join(" ")}\n${e.stderr ?? e}`);
  }
}

// --- 도형 ---

const polysOf = (g) =>
  !g ? [] : g.type === "Polygon" ? [g.coordinates] : g.coordinates;

function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
}

// 줄이는 간격(m): 가장 큰 덩어리와 그 30% 넘는 덩어리(본토)의 경계 상자를 지도 칸에 맞췄을 때 화소 크기 × DETAIL.
// 멀리 떨어진 작은 섬·해외 영토(지도에서 뺄 수 있는 것)는 간격을 정하는 데 넣지 않는다.
function intervalOf(features) {
  const boxes = features.flatMap((f) =>
    polysOf(f.geometry).map(([outer]) => {
      let [x0, y0, x1, y1] = [180, 90, -180, -90];
      for (const [x, y] of outer) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
      return { area: ringArea(outer) * k, x0, y0, x1, y1 };
    }),
  );
  const max = Math.max(...boxes.map((b) => b.area));
  const main = boxes.filter((b) => b.area >= max * 0.3);
  const x0 = Math.min(...main.map((b) => b.x0));
  const x1 = Math.max(...main.map((b) => b.x1));
  const y0 = Math.min(...main.map((b) => b.y0));
  const y1 = Math.max(...main.map((b) => b.y1));
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const w = (x1 - x0) * k * 111_320;
  const h = (y1 - y0) * 111_320;
  return Math.max(30, Math.round(Math.max(w / MAP_W, h / MAP_H) * DETAIL));
}

const readLayer = (file) =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).features : [];

// --- 실행 ---

const review = [];
const rowOf = new Map(REGION_ROWS.map((r) => [r[0], r]));
const countryRow = new Map(); // 나라 코드 → country 행
for (const r of REGION_ROWS) if (r[1] === "country") countryRow.set(r[2], r);
const manual = existsSync(args.manual)
  ? Object.fromEntries(
      Object.entries(JSON.parse(readFileSync(args.manual, "utf8"))).filter(
        ([k]) => !k.startsWith("_"),
      ),
    )
  : {};

// 1. 해외 광역 지역: 이름 짝 → 못 맞춘 줄만 역지오코딩
const ne1 = JSON.parse(readFileSync(args.ne1, "utf8"));
const featureOf = new Map();
for (const f of ne1.features) {
  const p = f.properties;
  if (p.iso_a2 !== "KR" && /^[A-Z]{2}$/.test(p.iso_a2)) featureOf.set(p, f);
}
const { byId, unmatched } = matchOverseas(
  [...featureOf.keys()],
  REGION_ROWS,
  manual,
);
const byName = [...byId.values()].reduce((n, l) => n + l.length, 0);
console.error(
  `NE admin-1 ${featureOf.size}줄: 이름·손 짝 ${byName}, 역지오코딩 ${unmatched.length}`,
);
await pool(unmatched, async (p) => {
  const body = await at(p.latitude, p.longitude);
  const id = firstId(body, "administrative_area_level_1");
  const row = id ? rowOf.get(id) : null;
  if (row?.[1] !== "region" || row[2] === "KR") {
    review.push(
      `NE 줄 짝 없음: ${p.iso_3166_2} ne_id=${p.ne_id} ${neName(p)} (Google 도 ID ${id ?? "없음"}${row ? `, 표 ${row[1]} ${row[2]} ${row[3]}` : ", 표에 없음"})`,
    );
    return;
  }
  byId.set(id, [...(byId.get(id) ?? []), p]);
});

// 2. 나라별 입력 파일: u = 나라 경계(admin-0 한국 관점), p = 광역 지역(admin-1, 표 ID 로 묶음)
const byCountry = new Map(); // 나라 코드 → { unit: [], parts: [] }
const slot = (cc) => {
  if (!byCountry.has(cc)) byCountry.set(cc, { unit: [], parts: [] });
  return byCountry.get(cc);
};
for (const [id, list] of byId) {
  const cc = rowOf.get(id)[2];
  for (const p of list) {
    slot(cc).parts.push({
      type: "Feature",
      properties: { id },
      geometry: featureOf.get(p).geometry,
    });
  }
}
const ne0 = JSON.parse(readFileSync(args.ne0, "utf8"));
for (const f of ne0.features) {
  const cc = f.properties.ISO_A2_EH;
  if (cc === "KR" || !countryRow.has(cc) || !f.geometry) continue;
  slot(cc).unit.push({
    type: "Feature",
    properties: { id: countryRow.get(cc)[0] },
    geometry: f.geometry,
  });
}

const lines = new Map(); // 나라 코드 → 표 글자 줄들
const vanished = [];
await pool(
  [...byCountry.keys()].sort(),
  async (cc) => {
    const { unit, parts } = byCountry.get(cc);
    const dir = join(work, "out", cc);
    mkdirSync(dir, { recursive: true }); // mapshaper 는 없는 폴더를 -o 로 받지 않는다
    const write = (name, features) => {
      const file = join(work, "in", `${cc}-${name}.json`);
      writeFileSync(
        file,
        JSON.stringify({ type: "FeatureCollection", features }),
      );
      return file;
    };
    const names = [];
    const files = [];
    if (unit.length > 0) {
      names.push("u");
      files.push(write("u", unit));
    }
    if (parts.length > 0) {
      names.push("p");
      files.push(write("p", parts));
    }
    // 두 층을 한 데이터로 묶어야(combine-files) 자른 경계와 나라 경계가 같은 선으로 줄어든다.
    const cmd = [
      "-i",
      ...files,
      "combine-files",
      "-rename-layers",
      names.join(","),
    ];
    for (const n of names) cmd.push("-dissolve", "id", `target=${n}`);
    if (names.length === 2) cmd.push("-clip", "u", "target=p");
    // keep-shapes 는 지물 하나에 고리 하나만 지켜 주므로, 덩어리마다 나눠 줄인 뒤 다시 합친다(작은 섬을 지키려고).
    for (const n of names) cmd.push("-explode", `target=${n}`);
    cmd.push(
      "-simplify",
      `interval=${intervalOf(unit.length > 0 ? unit : parts)}`,
      "keep-shapes",
    );
    for (const n of names) cmd.push("-dissolve", "id", `target=${n}`);
    cmd.push(
      "-o",
      `${dir}/`,
      "format=geojson",
      "precision=0.001",
      `target=${names.join(",")}`,
    );
    await mapshaper(cmd);
    const units = readLayer(join(dir, "u.json"));
    const outParts = readLayer(join(dir, "p.json"));
    for (const id of new Set(parts.map((f) => f.properties.id))) {
      if (!outParts.some((f) => f.properties.id === id && f.geometry)) {
        vanished.push(`${cc} ${id} ${rowOf.get(id)[3]}`);
      }
    }
    const rings = (fs) =>
      fs.map((f) => ({
        id: f.properties.id,
        rings: polysOf(f.geometry).flat(),
      }));
    const u = rings(units);
    const p = rings(outParts);
    // 나라 경계가 없는 나라(프랑스 해외 레지옹 등, NE 가 본국에 넣음)는 광역 지역 고리들을 나라 경계로 쓴다.
    if (u.length === 0) {
      u.push({ id: countryRow.get(cc)[0], rings: p.flatMap((x) => x.rings) });
    }
    const all = [...u, ...p];
    const joined = joinAntimeridian(all.flatMap((x) => x.rings));
    let i = 0;
    for (const x of all) x.rings = x.rings.map(() => joined[i++]);
    lines.set(
      cc,
      [
        ...u.map((x) => encodeLine("u", x.id, x.rings)),
        ...p.map((x) => encodeLine("p", x.id, x.rings)),
      ].filter(Boolean),
    );
  },
  4,
);
for (const v of vanished)
  review.push(`나라 경계로 자르니 없어진 광역 지역: ${v}`);

// 3. 한국: 행정동 → 도·광역시(u), 도 아래 시·군(p)
const hjd = JSON.parse(readFileSync(args.hjd, "utf8"));
const sggUnits = new Map();
for (const f of hjd.features) {
  const { sgg, sido, sggnm } = f.properties;
  if (!sggUnits.has(sgg)) sggUnits.set(sgg, { sgg, sido, sggnm });
}
const kr = matchKorea([...sggUnits.values()], REGION_ROWS);
for (const m of kr.missing) review.push(`한국 시군구 짝 없음: ${m}`);
for (const m of kr.moved) review.push(`표를 따라 도 아래 시·군으로 넣음: ${m}`);
const unitOfSgg = new Map();
const partOfSgg = new Map();
for (const [id, list] of kr.units)
  for (const u of list) unitOfSgg.set(u.sgg, id);
for (const [id, list] of kr.parts)
  for (const u of list) partOfSgg.set(u.sgg, id);
const krIn = join(work, "in", "KR-dong.json");
writeFileSync(
  krIn,
  JSON.stringify({
    type: "FeatureCollection",
    features: hjd.features
      .filter((f) => unitOfSgg.has(f.properties.sgg))
      .map((f) => ({
        type: "Feature",
        properties: {
          u: unitOfSgg.get(f.properties.sgg),
          p: partOfSgg.get(f.properties.sgg) ?? "",
        },
        geometry: f.geometry,
      })),
  }),
);
const krDir = join(work, "out", "KR");
mkdirSync(krDir, { recursive: true });
await mapshaper([
  "-i",
  krIn,
  "name=g",
  "-dissolve",
  "u",
  "target=g",
  "+",
  "name=u",
  "-filter",
  'p !== ""',
  "target=g",
  "+",
  "name=pp",
  "-dissolve",
  "p",
  "target=pp",
  "+",
  "name=p",
  "-explode",
  "target=u",
  "-explode",
  "target=p",
  "-simplify",
  `interval=${KR_INTERVAL}`,
  "keep-shapes",
  "-dissolve",
  "u",
  "target=u",
  "-dissolve",
  "p",
  "target=p",
  "-o",
  `${krDir}/`,
  "format=geojson",
  "precision=0.001",
  "target=u,p",
]);
lines.set(
  "KR",
  [
    ...readLayer(join(krDir, "u.json")).map((f) =>
      encodeLine("u", f.properties.u, polysOf(f.geometry).flat()),
    ),
    ...readLayer(join(krDir, "p.json")).map((f) =>
      encodeLine("p", f.properties.p, polysOf(f.geometry).flat()),
    ),
  ].filter(Boolean),
);

// --- 출력 ---

const today = new Date().toISOString().slice(0, 10);
const RECIPE = `// 다시 만들기: NODE_USE_ENV_PROXY=1 node scripts/region-geo/build.mjs --ne0 <ne_10m_admin_0_countries_kor.geojson> \\
//   --ne1 <ne_10m_admin_1_states_provinces.geojson> --hjd <HangJeongDong_ver20261001.geojson> --cache <캐시 폴더> \\
//   --review <검토 목록 파일> --out src/lib/region-geo (자세한 것은 그 파일 머리 주석)`;
const SOURCES = `// 열쇠는 지역 표(src/lib/region-table.ts)의 Google 지역 Place ID. Google 의 경계·이름·좌표는 쓰지 않았다. 경계 출처:
// - 나라: Natural Earth admin-0 countries 한국 관점 판(ne_10m_admin_0_countries_kor, nvkelso/natural-earth-vector, ${today} 받음), 퍼블릭 도메인.
// - 해외 광역 지역: Natural Earth admin-1 states/provinces(ne_10m, 같은 곳·같은 날 받음), 퍼블릭 도메인.
// - 한국 시도·시군: 통계청 SGIS 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor ver20261001(${today} 받음), CC BY 4.0.`;

// 임시 폴더에 먼저 쓰고 확인한 뒤에만 --out 을 바꾼다(확인이 실패하면 --out 은 그대로).
const stage = mkdtempSync(join(tmpdir(), "region-geo-out-"));
const codes = [...lines.keys()].filter((cc) => lines.get(cc).length > 0).sort();
for (const cc of codes) {
  const name = countryRow.get(cc)?.[3] ?? cc;
  writeFileSync(
    join(stage, `${cc}.ts`),
    `// 다녀온 곳 지도 경계 표(#126): ${name}(${cc}). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: ${today}.
${SOURCES}
${RECIPE}
// 글자 형식은 index.ts 의 parseGeo 주석.
import { parseGeo, type RegionGeo } from "./index.ts";

export const GEO: RegionGeo = parseGeo(\`
${lines.get(cc).join("\n")}
\`);
`,
  );
}
writeFileSync(
  join(stage, "index.ts"),
  `// 다녀온 곳 지도 경계 표(#126): 나라 코드 → 그 나라 경계 파일. 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다.
// 만든 날짜: ${today}.
${SOURCES}
${RECIPE}

/**
 * 고리 하나: [경도, 위도, 경도, 위도, …], 소수 3자리. 닫는 점(첫 점 반복)은 없다.
 * 한 지역의 고리 목록에는 바깥 고리와 구멍 고리가 섞여 있다: fill-rule="evenodd" 로 그린다.
 * 날짜변경선에서 나뉜 나라(러시아·피지·미국 등)는 작은 쪽 고리를 ±360 옮겨 두었다(경도가 ±180 을 넘을 수 있다).
 */
export type Ring = readonly number[];
/**
 * units: 큰 단위(해외는 나라, 한국은 도·광역시) ID → 고리들.
 * parts: 작은 단위(해외는 광역 지역, 한국은 도 아래 시·군. 광역시 아래 군은 없다) ID → 고리들.
 */
export type RegionGeo = {
  units: Readonly<Record<string, readonly Ring[]>>;
  parts: Readonly<Record<string, readonly Ring[]>>;
};

/**
 * 나라 파일의 글자를 읽는다. 한 줄 = 종류(u·p), 지역 ID, 고리들(";" 로 나눔)을 탭으로 나눈 것.
 * 고리 = 천분의 1도 정수를 " " 로 나눈 것. 첫 점은 그대로, 둘째 점부터는 앞 점과의 차.
 * 같은 ID 가 다시 나오면 고리를 이어 붙인다.
 */
export function parseGeo(text: string): RegionGeo {
  const units: Record<string, Ring[]> = {};
  const parts: Record<string, Ring[]> = {};
  for (const line of text.trim().split("\\n")) {
    const [kind, id, body] = line.split("\\t");
    if ((kind !== "u" && kind !== "p") || !id || !body) {
      throw new Error(\`경계 표 줄이 틀림: \${line.slice(0, 40)}\`);
    }
    const rings = body.split(";").map((s) => {
      const nums = s.split(" ");
      const ring: number[] = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i < nums.length; i += 2) {
        x += Number(nums[i]);
        y += Number(nums[i + 1]);
        ring.push(x / 1000, y / 1000);
      }
      return ring;
    });
    const target = kind === "u" ? units : parts;
    target[id] = [...(target[id] ?? []), ...rings];
  }
  return { units, parts };
}

export const GEO_LOADERS: Readonly<
  Record<string, () => Promise<{ GEO: RegionGeo }>>
> = {
${codes.map((cc) => `  ${cc}: () => import("./${cc}.ts"),`).join("\n")}
};
`,
);

// --- 확인: 만든 모듈을 실제로 읽어 본다 ---

const { GEO_LOADERS } = await import(
  pathToFileURL(join(stage, "index.ts")).href
);
const units = new Set();
const parts = new Set();
for (const cc of codes) {
  const { GEO } = await GEO_LOADERS[cc]();
  for (const id of Object.keys(GEO.units)) units.add(id);
  for (const id of Object.keys(GEO.parts)) parts.add(id);
}

// 표에서 경계가 없는 ID. 한국 나라 행(한국은 도로 그린다)과 광역시 아래 군(설계상 넣지 않음)은 따로 센다.
const metroIds = new Set(
  REGION_ROWS.filter((r) => r[1] === "metro").map((r) => r[0]),
);
const missing = { country: [], region: [], metro: [], city: [] };
let skipped = 0;
for (const [id, kind, cc, name, parentId] of REGION_ROWS) {
  const isKr = cc === "KR";
  if (
    (isKr && kind === "country") ||
    (kind === "city" && metroIds.has(parentId))
  ) {
    skipped++;
    continue;
  }
  const has =
    kind === "country" || (isKr && kind !== "city")
      ? units.has(id)
      : parts.has(id);
  if (!has) {
    missing[kind].push(id);
    review.push(`경계 없음: ${kind} ${cc} ${name} ${id}`);
  }
}

// 작은 섬: 근처(0.02도 안)에 걸친, 가로·세로 0.3도 안의 고리(본섬·본토 고리가 아닌 섬 하나)가 있어야 한다.
const { GEO: KR } = await GEO_LOADERS.KR();
const idByName = (name, kinds) =>
  REGION_ROWS.find(
    (r) => r[2] === "KR" && kinds.includes(r[1]) && r[3] === name,
  )?.[0];
const near = (rings, { lng, lat }) =>
  (rings ?? []).some((r) => {
    let [x0, y0, x1, y1] = [999, 99, -999, -99];
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]);
      x1 = Math.max(x1, r[i]);
      y0 = Math.min(y0, r[i + 1]);
      y1 = Math.max(y1, r[i + 1]);
    }
    const d = 0.02;
    if (x1 - x0 > 0.3 || y1 - y0 > 0.3) return false;
    return x0 <= lng + d && x1 >= lng - d && y0 <= lat + d && y1 >= lat - d;
  });
const islandErrors = [];
for (const isl of ISLANDS) {
  const regionId = idByName(isl.region, ["region", "metro"]);
  if (!near(KR.units[regionId], isl))
    islandErrors.push(`${isl.name}: ${isl.region} 경계에 없음`);
  if (isl.city) {
    const cityId = idByName(isl.city, ["city"]);
    if (!near(KR.parts[cityId], isl))
      islandErrors.push(`${isl.name}: ${isl.city} 경계에 없음`);
  }
}

writeFileSync(args.review, `${review.join("\n")}\n`);
const sizes = readdirSync(stage).map((f) => [f, statSync(join(stage, f)).size]);
const total = sizes.reduce((s, [, n]) => s + n, 0);
const kb = (n) => `${(n / 1024).toFixed(1)}KB`;
const largest = [...sizes].sort((a, b) => b[1] - a[1]).slice(0, 5);
console.error(
  [
    `Google 호출 ${calls}`,
    `나라 파일 ${codes.length}개, 합계 ${kb(total)}, KR.ts ${kb(sizes.find(([f]) => f === "KR.ts")?.[1] ?? 0)}`,
    `큰 파일: ${largest.map(([f, n]) => `${f} ${kb(n)}`).join(", ")}`,
    `경계 없는 표 ID: country ${missing.country.length}, region ${missing.region.length}, metro ${missing.metro.length}, city ${missing.city.length} (한국 나라 행·광역시 군 ${skipped}개는 설계상 없음)`,
    `검토 ${review.length}줄 → ${args.review}`,
  ].join("\n"),
);
// 나라별 경도 폭(남극 말고는 날짜변경선을 이어 180도 안이어야 한다)과 종류별 ID 가 한 번씩만 나오는지.
const spanErrors = [];
const seen = { u: new Set(), p: new Set() };
for (const cc of codes) {
  const { GEO } = await GEO_LOADERS[cc]();
  let lo = Infinity;
  let hi = -Infinity;
  for (const rings of [
    ...Object.values(GEO.units),
    ...Object.values(GEO.parts),
  ]) {
    for (const r of rings) {
      for (let i = 0; i < r.length; i += 2) {
        lo = Math.min(lo, r[i]);
        hi = Math.max(hi, r[i]);
      }
    }
  }
  if (cc !== "AQ" && hi - lo > 180) {
    spanErrors.push(`${cc} 경도 폭 ${(hi - lo).toFixed(1)}도`);
  }
  for (const line of lines.get(cc)) {
    const [kind, id] = line.split("\t");
    if (seen[kind].has(id)) spanErrors.push(`ID 가 두 번: ${kind} ${id}`);
    seen[kind].add(id);
  }
}

const krMissing = REGION_ROWS.filter(
  ([id, kind, cc]) => cc === "KR" && missing[kind]?.includes(id),
);
if (islandErrors.length > 0 || krMissing.length > 0 || spanErrors.length > 0) {
  throw new Error(
    `확인 실패(${stage} 에 남김, --out 은 그대로): ${[
      ...islandErrors.map((e) => `작은 섬이 없어졌다: ${e}`),
      ...krMissing.map((r) => `한국 경계 없음: ${r[3]} ${r[0]}`),
      ...spanErrors,
    ].join(", ")}`,
  );
}
console.error(`작은 섬 고리 확인됨: ${ISLANDS.map((x) => x.name).join(", ")}`);

// 확인을 지났으니 --out 의 생성물(<CC>.ts, index.ts)만 지우고 새것으로 바꾼다.
mkdirSync(args.out, { recursive: true });
for (const f of readdirSync(args.out)) {
  if (OUT_FILE.test(f)) rmSync(join(args.out, f));
}
for (const f of readdirSync(stage))
  copyFileSync(join(stage, f), join(args.out, f));
rmSync(stage, { recursive: true, force: true });
succeeded = true;
if (!args.work) rmSync(work, { recursive: true, force: true });
console.error(`${args.out} 에 ${readdirSync(args.out).length}개 파일`);

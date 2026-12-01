// 지역 표(src/lib/region-table.ts)를 다시 만들 때 쓴다(#133, 설계 docs/superpowers/specs/2026-12-01-place-region-ids-design.md §6.2).
//
// 이름이 아니라 위치로 Google 지역 Place ID 를 받는다. 우리 데이터(Natural Earth 대표점, 행정동 경계의 안쪽 점)를
// Geocoding 역지오코딩에 넣고, 결과에서 place_id 만 쓴다. Google 이 준 이름·주소는 읽지 않는다.
//
// Google Geocoding API v4(GA). 키는 X-Goog-Api-Key 머리글로 보낸다(환경 변수 GOOGLE_MAPS_SERVER_KEY, 또는 프록시가 넣어 줌).
// 실행:
//   node scripts/region-table/build.mjs --ne <ne_10m_admin_1_states_provinces.geojson> \
//     --hjd <HangJeongDong_ver20261001.geojson> --cache <캐시 폴더> --review <검토 목록 파일> \
//     [--manual scripts/region-table/manual-names.json] --out src/lib/region-table.ts
// 받은 응답은 --cache 폴더에 남겨 다시 돌릴 때 Google 을 다시 부르지 않는다(커밋하지 않는다).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { COUNTRY_CODES } from "../../src/lib/countries.ts";

const { values: args } = parseArgs({
  options: {
    ne: { type: "string" },
    hjd: { type: "string" },
    cache: { type: "string" },
    review: { type: "string" },
    manual: { type: "string" },
    out: { type: "string" },
  },
});
for (const k of ["ne", "hjd", "cache", "review", "out"]) {
  if (!args[k]) throw new Error(`--${k} 가 필요하다`);
}
const KEY = process.env.GOOGLE_MAPS_SERVER_KEY ?? "proxy-injected";
mkdirSync(args.cache, { recursive: true });

// --- Geocoding (캐시) ---

const BASE = "https://geocode.googleapis.com/v4/geocode";
let calls = 0;

// path: "location/<lat>,<lng>" 또는 "address/<주소>". 결과는 placeId·types 만 받는다.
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
    });
    if (res.ok) {
      const body = await res.json();
      writeFileSync(file, JSON.stringify(body));
      return body;
    }
    last = res.status;
    if (res.status !== 429 && res.status < 500) {
      throw new Error(`geocode HTTP ${res.status}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`geocode: 재시도 끝 HTTP ${last} (${url.split("?")[0]})`);
}

const at = (lat, lng) => geocode(`location/${lat},${lng}`);

// 종류별 첫 placeId(src/lib/region-ids.ts 의 pickRegionIds 와 같은 규칙).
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

// --- 도형: 폴리곤 무게중심(가장 큰 고리) ---

function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
}

function ringCentroid(ring) {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f;
    x += (ring[j][0] + ring[i][0]) * f;
    y += (ring[j][1] + ring[i][1]) * f;
  }
  return { lng: x / (3 * a), lat: y / (3 * a) };
}

function largestRing(geometry) {
  const polys =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  for (const poly of polys) {
    const area = ringArea(poly[0]);
    if (!best || area > best.area) best = { ring: poly[0], area };
  }
  return best;
}

// --- 한국 ---

// 행안부 시도 코드 → 표의 이름(사용자 결정: 광역시급은 짧게, 도는 지금 공식 이름). 12(전남광주통합특별시)는
// Google 이 아직 광주·전남을 따로 두므로 시군구로 나눈다(광주 자치구 12210~12330 → 광주, 나머지 → 전라남도).
const SIDO = {
  11: "서울",
  26: "부산",
  27: "대구",
  28: "인천",
  30: "대전",
  31: "울산",
  36: "세종",
  41: "경기도",
  43: "충청북도",
  44: "충청남도",
  47: "경상북도",
  48: "경상남도",
  50: "제주특별자치도",
  51: "강원특별자치도",
  52: "전북특별자치도",
};
const METRO = new Set([
  "서울",
  "부산",
  "대구",
  "인천",
  "광주",
  "대전",
  "울산",
  "세종",
]);

function sidoName(sido, sgg) {
  if (sido === "12") {
    const n = Number(sgg);
    return n >= 12210 && n <= 12330 ? "광주" : "전라남도";
  }
  return SIDO[sido];
}

// "수원시장안구" → "수원", "강릉시" → "강릉", "기장군" → "기장". 자치구는 null.
function cityName(sggnm, metro) {
  if (metro) return sggnm.endsWith("군") ? sggnm.slice(0, -1) : null;
  const m = sggnm.match(/^(.+?)(시|군)/);
  return m ? m[1] : null;
}

function koreaUnits(hjd) {
  const bySgg = new Map();
  for (const f of hjd.features) {
    const p = f.properties;
    const best = largestRing(f.geometry);
    const unit = bySgg.get(p.sgg) ?? {
      sgg: p.sgg,
      sido: p.sido,
      sggnm: p.sggnm,
      dongs: [],
    };
    unit.dongs.push({ area: best.area, point: ringCentroid(best.ring) });
    bySgg.set(p.sgg, unit);
  }
  for (const u of bySgg.values()) u.dongs.sort((a, b) => b.area - a.area);
  return [...bySgg.values()];
}

// --- 실행 ---

const review = [];
const rows = new Map(); // placeId → [placeId, kind, countryCode, name, parentId]
function addRow(row, why) {
  const prev = rows.get(row[0]);
  if (prev) {
    if (prev[3] !== row[3] || prev[4] !== row[4]) {
      review.push(
        `같은 ID ${row[0]}: "${prev[3]}"(${prev[4]}) / "${row[3]}"(${row[4]}) ${why}`,
      );
    }
    return;
  }
  rows.set(row[0], row);
}

const manual =
  args.manual && existsSync(args.manual)
    ? JSON.parse(readFileSync(args.manual, "utf8"))
    : {};

// 1. 나라
const names = new Intl.DisplayNames(["ko"], { type: "region" });
const enNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryIdOf = new Map();
await pool(COUNTRY_CODES, async (code) => {
  const body = await geocode(
    `address/${encodeURIComponent(enNames.of(code) ?? code)}`,
    { regionCode: code },
  );
  const id = firstId(body, "country");
  if (!id) {
    review.push(`나라 ID 없음: ${code}`);
    return;
  }
  countryIdOf.set(code, id);
  // 한국은 화면 문구("한국 · 지역 모름")에 맞춰 짧게 쓴다(Intl 은 "대한민국").
  const name = code === "KR" ? "한국" : (names.of(code) ?? code);
  addRow([id, "country", code, name, null], `나라 ${code}`);
});
console.error(`나라 ${countryIdOf.size}/${COUNTRY_CODES.length}`);

// 2. 해외 광역 지역(Natural Earth 대표점). 한국은 3에서 따로 만든다.
const ne = JSON.parse(readFileSync(args.ne, "utf8"));
const neRows = ne.features
  .map((f) => f.properties)
  .filter((p) => p.iso_a2 !== "KR" && /^[A-Z]{2}$/.test(p.iso_a2));
const groups = new Map(); // Google 도 ID → NE 줄들
await pool(neRows, async (p) => {
  const body = await at(p.latitude, p.longitude);
  const regionId = firstId(body, "administrative_area_level_1");
  const countryId = firstId(body, "country");
  if (!regionId) {
    review.push(`도 ID 없음: ${p.iso_3166_2} ${p.name_ko ?? p.name}`);
    return;
  }
  const list = groups.get(regionId) ?? [];
  list.push({ p, countryId });
  groups.set(regionId, list);
});
for (const [regionId, list] of groups) {
  const codes = new Set(list.map((x) => x.p.iso_a2));
  const countryIds = new Set(list.map((x) => x.countryId).filter(Boolean));
  // 여러 줄이면 광역 단위(County·Region·Province 등) 줄을 시 줄보다 앞세운다. 주요 나라는 manual-names.json 이 정한다.
  const admin = (x) =>
    /county|region|province|state|prefecture|department|governorate|district/i.test(
      x.p.type_en ?? "",
    ) && !/urban|city|municipal/i.test(x.p.type_en ?? "");
  const { p } = list.find(admin) ?? list[0];
  const countryId = [...countryIds][0] ?? countryIdOf.get(p.iso_a2) ?? null;
  const country = countryId ? rows.get(countryId) : null;
  if (!country) {
    review.push(`나라를 모르는 도: ${regionId} ${p.name_ko ?? p.name}`);
    continue;
  }
  let name = p.name_ko || p.name_en || p.name;
  if (list.length > 1 && !manual[regionId]) {
    review.push(
      `여러 NE 줄 → 한 도 ${regionId} [${country[2]}] ${list.length}줄: ${list
        .map((x) => x.p.name_ko || x.p.name)
        .slice(0, 6)
        .join(", ")}${codes.size > 1 ? ` (나라 ${[...codes].join("/")})` : ""}`,
    );
  }
  if (manual[regionId]) name = manual[regionId];
  addRow(
    [regionId, "region", country[2], name, countryId],
    `NE ${p.iso_3166_2}`,
  );
}

// 3. 한국(행정동 경계 안쪽 점, 시군구마다 큰 동부터 세 곳까지)
const korea = koreaUnits(JSON.parse(readFileSync(args.hjd, "utf8")));
const krId = countryIdOf.get("KR");
const regionVotes = new Map(); // Google 도 ID → { 이름: 표 수 }
const cityRows = [];
await pool(korea, async (u) => {
  const sido = sidoName(u.sido, u.sgg);
  for (const d of u.dongs.slice(0, 3)) {
    const body = await at(d.point.lat, d.point.lng);
    const regionId = firstId(body, "administrative_area_level_1");
    if (!regionId) continue;
    const votes = regionVotes.get(regionId) ?? {};
    votes[sido] = (votes[sido] ?? 0) + 1;
    regionVotes.set(regionId, votes);
    cityRows.push({ u, sido, regionId, body });
    return;
  }
  review.push(`한국 도 ID 없음: ${u.sgg} ${u.sggnm}`);
});
const regionName = new Map();
for (const [regionId, votes] of regionVotes) {
  const [name, n] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  const others = Object.entries(votes).filter(([k]) => k !== name);
  if (others.length > 0) {
    review.push(
      `한국 도 ${regionId} = ${name}(${n}), 다른 표: ${others.map(([k, v]) => `${k}(${v})`).join(", ")}`,
    );
  }
  regionName.set(regionId, name);
  addRow(
    [regionId, METRO.has(name) ? "metro" : "region", "KR", name, krId],
    "한국 도",
  );
}
for (const { u, regionId, body } of cityRows) {
  const metro = METRO.has(regionName.get(regionId));
  const name = cityName(u.sggnm, metro);
  if (!name) continue; // 자치구
  const id = metro
    ? firstId(body, "sublocality_level_1")
    : firstId(body, "locality");
  if (!id || id === regionId) {
    review.push(`한국 시군 ID 없음: ${u.sgg} ${u.sggnm}`);
    continue;
  }
  addRow([id, "city", "KR", name, regionId], `시군 ${u.sgg}`);
}

// --- 출력 ---

const order = { country: 0, metro: 1, region: 1, city: 2 };
const sorted = [...rows.values()].sort(
  (a, b) =>
    a[2].localeCompare(b[2]) ||
    order[a[1]] - order[b[1]] ||
    (a[4] ?? "").localeCompare(b[4] ?? "") ||
    a[3].localeCompare(b[3], "ko"),
);
const today = new Date().toISOString().slice(0, 10);
const header = `// 지역 표(#133): Google 지역 Place ID → [종류, 나라 코드, 우리 이름, 위 지역 ID]. 생성물이니 손으로 고치지 말고
// scripts/region-table/build.mjs 로 다시 만든다(손으로 정한 이름은 scripts/region-table/manual-names.json).
// 만든 날짜: ${today}. 저장한 Google 값은 Place ID 뿐이다(서비스별 약관 일반 조항 3). 이름은 아래 데이터와 Intl 에서 왔다.
// - 해외 광역 지역: Natural Earth admin-1 (nvkelso/natural-earth-vector 5.2.0-pre, ${today} 받음), 퍼블릭 도메인.
// - 한국 시도·시군: 통계청 SGIS 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor ver20261001 (${today} 받음), CC BY 4.0.
// - 나라 이름: Intl.DisplayNames("ko").
// 한 줄 = 지역 ID, 종류, 나라 코드, 이름, 위 지역 ID(없으면 빈칸)를 탭으로 나눈 것.
import type { RegionKind, RegionRow } from "./regions.ts";

const DATA = \`
${sorted.map((r) => r.map((v) => v ?? "").join("\t")).join("\n")}
\`;

export const REGION_ROWS: readonly RegionRow[] = DATA.trim()
  .split("\\n")
  .map((line) => {
    const [id, kind, countryCode, name, parentId] = line.split("\\t");
    return [id, kind as RegionKind, countryCode, name, parentId || null];
  });
`;
for (const r of sorted) {
  if (r.some((v) => typeof v === "string" && /[\t\n`$\\]/.test(v))) {
    throw new Error(`표에 쓸 수 없는 글자: ${JSON.stringify(r)}`);
  }
}
writeFileSync(args.out, header);
writeFileSync(args.review, `${review.join("\n")}\n`);
console.error(`줄 ${sorted.length}, 검토 ${review.length}, 호출 ${calls}`);

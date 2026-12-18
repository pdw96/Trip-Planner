// 시군구 코드 → 지역 표 열쇠(src/lib/region-sgg.ts)를 만든다(#287 ③, 설계 '지역 (③)').
//
// 카카오 장소의 지역은 카카오 "좌표로 행정구역정보 변환" 이 준 행정기관코드의 앞 5자리(시군구)로 정한다. 이 표가 그 코드를
// 지역 표(src/lib/region-table.ts)의 도·광역시 ID 와 시군 ID 로 잇는다. Google 을 부르지 않는다: 지역 표를 만들 때(build.mjs)와
// 같은 이름 규칙(korea-names.mjs 의 sidoName·cityName)으로 이름을 맞춘다. 지역 표의 한국 이름도 같은 데이터에서 왔다.
// 카카오가 행정구역 개편 전 코드를 줄 수 있어 개편 전 판(광주 29·전남 46·인천 옛 구·화성 41590)도 함께 읽는다.
// 실행(vuski/admdongkor 의 행정동 경계 파일, 저장소에 넣지 않는다):
//   node scripts/region-table/sgg.mjs \
//     --hjd <HangJeongDong_ver20250701.geojson> --hjd <HangJeongDong_ver20261001.geojson> \
//     --out src/lib/region-sgg.ts
// 지역 표(build.mjs)를 다시 만들면 이 표도 다시 만든다. 이을 수 없는 시군구가 있으면 멈춘다.

import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { REGION_ROWS } from "../../src/lib/region-table.ts";
import { cityName, METRO, sidoName } from "./korea-names.mjs";

const { values: args } = parseArgs({
  options: {
    hjd: { type: "string", multiple: true },
    out: { type: "string" },
  },
});
if (!args.hjd?.length || !args.out) {
  throw new Error("--hjd(하나 이상)와 --out 이 필요하다");
}

const kr = REGION_ROWS.filter((r) => r[2] === "KR");
const regionByName = new Map(
  kr.filter((r) => r[1] === "region" || r[1] === "metro").map((r) => [r[3], r]),
);
const cityByKey = new Map(
  kr.filter((r) => r[1] === "city").map((r) => [`${r[4]}|${r[3]}`, r]),
);

const rows = new Map(); // 시군구 코드 → [코드, 도 ID, 시군 ID | ""]
const problems = [];
const notes = new Set();
const regionNameOf = (id) => kr.find((r) => r[0] === id)?.[3] ?? id;
for (const file of args.hjd) {
  const hjd = JSON.parse(readFileSync(file, "utf8"));
  for (const f of hjd.features) {
    const { sgg, sido, sggnm } = f.properties;
    if (rows.has(sgg)) continue;
    const region = regionByName.get(sidoName(sido, sgg));
    if (!region) {
      problems.push(`${basename(file)} ${sgg} ${sggnm}: 도 없음`);
      continue;
    }
    const name = cityName(sggnm, METRO.has(region[3]));
    let regionId = region[0];
    let cityId = "";
    if (name) {
      let city = cityByKey.get(`${region[0]}|${name}`);
      if (!city) {
        // 구조는 지역 표(= Google)를 따른다: 군위군(2023 대구 편입)은 Google 이 아직 경상북도 아래에 둔다.
        // 그 이름의 한국 시군이 표에 하나뿐이면 그 시군과 위 도로 잇는다.
        const same = kr.filter((r) => r[1] === "city" && r[3] === name);
        if (same.length === 1) {
          city = same[0];
          regionId = city[4];
          notes.add(
            `${sgg} ${sggnm}: 표의 구조대로 ${regionNameOf(regionId)} · ${name}`,
          );
        }
      }
      if (!city) {
        problems.push(`${basename(file)} ${sgg} ${sggnm}: 시군 "${name}" 없음`);
        continue;
      }
      cityId = city[0];
    }
    const row = [sgg, regionId, cityId];
    if (row.some((v) => /[\t\n`$\\]/.test(v)) || !/^\d{5}$/.test(sgg)) {
      throw new Error(`표에 쓸 수 없는 값: ${JSON.stringify(row)}`);
    }
    rows.set(sgg, row);
  }
}
if (problems.length > 0) {
  throw new Error(`이을 수 없는 시군구:\n${problems.join("\n")}`);
}

const sorted = [...rows.values()].sort((a, b) => a[0].localeCompare(b[0]));
const today = new Date().toISOString().slice(0, 10);
const sources = args.hjd.map((f) => basename(f)).join(", ");
writeFileSync(
  args.out,
  `// 시군구 코드(행정기관코드 앞 5자리) → 지역 표(region-table.ts)의 도·광역시 ID, 시군 ID(없으면 빈칸)(#287 ③).
// 생성물이니 손으로 고치지 말고 scripts/region-table/sgg.mjs 로 다시 만든다. 만든 날짜: ${today}.
// 시군구 코드·이름: 통계청 SGIS 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor (${sources}), CC BY 4.0.
// Google 값을 새로 받지 않았다. ID 는 지역 표에 이미 있는 것을 이름으로 이었다.

const DATA = \`
${sorted.map((r) => r.join("\t")).join("\n")}
\`;

export const SGG_REGION_ROWS: readonly (readonly [
  sggCode: string,
  regionPlaceId: string,
  cityPlaceId: string | null,
])[] = DATA.trim()
  .split("\\n")
  .map((line) => {
    const [code, regionId, cityId] = line.split("\\t");
    return [code, regionId, cityId || null] as const;
  });
`,
);
for (const note of notes) console.error(note);
console.error(`시군구 ${sorted.length}`);

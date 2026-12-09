// 경계 데이터의 줄을 지역 표(src/lib/region-table.ts)의 ID 에 잇는 순수 함수(#126). Google 을 부르지 않는다.
// build.mjs 가 쓰고, match.test.mjs 가 시험한다.
import { cityName, METRO, sidoName } from "../region-table/korea-names.mjs";

// 표 스크립트(scripts/region-table/build.mjs)가 해외 광역 지역 이름을 정한 규칙과 같다.
export const neName = (p) => p.name_ko || p.name_en || p.name;

// 해외 광역 지역. neRows = Natural Earth admin-1 줄(properties), tableRows = REGION_ROWS.
// manual = manual-pairs.json({ "<ne_id 또는 iso_3166_2>": "<표 ID>" }), 이름 짝보다 앞선다. 키는 ne_id 를 먼저 보고,
// iso_3166_2 는 그 코드의 NE 줄이 하나일 때만 받는다. 어느 줄에도 하나로 맞지 않는 키는 오류.
// (나라 코드, 이름)이 그 나라 region 행 이름 하나와만 같고, 같은 나라에 그 이름의 NE 줄도 하나뿐이면 짝.
// 나머지는 unmatched(build.mjs 가 대표점 역지오코딩으로 잇는다).
export function matchOverseas(neRows, tableRows, manual = {}) {
  const regionIds = new Set();
  const byName = new Map(); // "나라\t이름" → [표 ID]
  for (const [id, kind, cc, name] of tableRows) {
    if (kind !== "region") continue;
    regionIds.add(id);
    const key = `${cc}\t${name}`;
    byName.set(key, [...(byName.get(key) ?? []), id]);
  }
  const neCount = new Map();
  for (const p of neRows) {
    const key = `${p.iso_a2}\t${neName(p)}`;
    neCount.set(key, (neCount.get(key) ?? 0) + 1);
  }
  const pinnedOf = new Map(); // NE 줄 → 표 ID
  for (const [key, id] of Object.entries(manual)) {
    let rows = neRows.filter((p) => String(p.ne_id) === key);
    if (rows.length === 0) rows = neRows.filter((p) => p.iso_3166_2 === key);
    if (rows.length !== 1) {
      throw new Error(
        `manual-pairs: 키 ${key} 에 맞는 NE 줄이 ${rows.length}개(ne_id 또는 하나뿐인 iso_3166_2 여야 한다)`,
      );
    }
    if (!regionIds.has(id)) {
      throw new Error(`manual-pairs: 표에 없는 광역 지역 ID ${id} (${key})`);
    }
    pinnedOf.set(rows[0], id);
  }
  const byId = new Map();
  const unmatched = [];
  const add = (id, p) => byId.set(id, [...(byId.get(id) ?? []), p]);
  for (const p of neRows) {
    const pinned = pinnedOf.get(p);
    if (pinned !== undefined) {
      add(pinned, p);
      continue;
    }
    const key = `${p.iso_a2}\t${neName(p)}`;
    const ids = byName.get(key);
    if (ids?.length === 1 && neCount.get(key) === 1) add(ids[0], p);
    else unmatched.push(p);
  }
  return { byId, unmatched };
}

// 한국. sggUnits = [{ sgg, sido, sggnm }](행정동을 시군구로 모은 것), tableRows = REGION_ROWS.
// units: 도·광역시 ID → 시군구들, parts: 시·군 ID → 시군구들(도 아래만; 광역시 아래 군은 넣지 않는다).
// 표의 이름 규칙(korea-names.mjs)으로 (도 이름, 시·군 이름)을 만들어 잇는다. 못 이은 시군구는 missing.
// 광역시의 군인데 표가 그 광역시 아래가 아니라 어느 도 아래에만 둔 군(군위: 2023년 대구로 옮겼지만 표를 만들 때
// Google 이 경상북도로 답함)은 표를 따른다: 그 도의 units·parts 에 넣고 moved 에 적는다.
export function matchKorea(sggUnits, tableRows) {
  const regionByName = new Map();
  const nameOf = new Map(); // 도 ID → 이름
  const cityByKey = new Map(); // "도 ID\t시 이름" → 시 ID
  const cityRows = [];
  for (const [id, kind, cc, name, parentId] of tableRows) {
    if (cc !== "KR") continue;
    if (kind === "region" || kind === "metro") {
      regionByName.set(name, id);
      nameOf.set(id, name);
    }
    if (kind === "city") {
      cityByKey.set(`${parentId}\t${name}`, id);
      cityRows.push([id, name, parentId]);
    }
  }
  const units = new Map();
  const parts = new Map();
  const missing = [];
  const moved = [];
  const add = (map, id, u) => map.set(id, [...(map.get(id) ?? []), u]);
  for (const u of sggUnits) {
    const sido = sidoName(u.sido, u.sgg);
    let regionId = regionByName.get(sido);
    if (!regionId) {
      missing.push(`${u.sgg} ${u.sggnm}`);
      continue;
    }
    if (METRO.has(sido)) {
      const gun = cityName(u.sggnm, true);
      const elsewhere = gun
        ? cityRows.filter(
            ([, name, parentId]) =>
              name === gun && !METRO.has(nameOf.get(parentId)),
          )
        : [];
      if (
        gun &&
        !cityByKey.has(`${regionId}\t${gun}`) &&
        elsewhere.length === 1
      ) {
        const [cityId, , parentId] = elsewhere[0];
        regionId = parentId;
        moved.push(`${u.sgg} ${u.sggnm} → ${nameOf.get(parentId)}`);
        add(units, regionId, u);
        add(parts, cityId, u);
        continue;
      }
      add(units, regionId, u);
      continue;
    }
    add(units, regionId, u);
    const city = cityName(u.sggnm, false);
    const cityId = city ? cityByKey.get(`${regionId}\t${city}`) : undefined;
    if (cityId) add(parts, cityId, u);
    else missing.push(`${u.sgg} ${u.sggnm}`);
  }
  return { units, parts, missing, moved };
}

// 지역 표(#133): Google 지역 Place ID → 종류·나라 코드·우리 이름·위 지역. 화면 이름과 고르기 목록, 고른 값 검증.
// 표는 부르는 쪽이 넘긴다(실제 표는 region-table.ts, 서버에서 묶는 것은 region-lookup.ts).
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다(타입만).
import type { RegionIds } from "./region-ids.ts";

// metro = 한국 특별시·광역시·특별자치시. 그 아래 city 는 군만 둔다(자치구는 시까지만 보이므로 표에 없음).
export type RegionKind = "country" | "region" | "metro" | "city";

export type RegionRow = readonly [
  placeId: string,
  kind: RegionKind,
  countryCode: string,
  name: string,
  parentId: string | null,
];

type Entry = {
  id: string;
  kind: RegionKind;
  countryCode: string;
  name: string;
  parentId: string | null;
};

export type RegionIndex = {
  byId: ReadonlyMap<string, Entry>;
  children: ReadonlyMap<string, readonly Entry[]>;
};

export type RegionOption = { id: string; name: string };

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "ko");

export function indexRegions(rows: readonly RegionRow[]): RegionIndex {
  const byId = new Map<string, Entry>();
  const children = new Map<string, Entry[]>();
  for (const [id, kind, countryCode, name, parentId] of rows) {
    const entry = { id, kind, countryCode, name, parentId };
    byId.set(id, entry);
    if (parentId !== null) {
      const list = children.get(parentId) ?? [];
      list.push(entry);
      children.set(parentId, list);
    }
  }
  for (const list of children.values()) list.sort(byName);
  return { byId, children };
}

function entryOf(index: RegionIndex, id: string | null, kinds: RegionKind[]) {
  if (id === null) return null;
  const e = index.byId.get(id);
  return e && kinds.includes(e.kind) ? e : null;
}

function countryEntry(index: RegionIndex, code: string): Entry | null {
  for (const e of index.byId.values()) {
    if (e.kind === "country" && e.countryCode === code) return e;
  }
  return null;
}

// 한 줄 이름(설계 §6.2): 해외 "일본 · 후쿠오카현", 한국 도 "강원특별자치도 · 강릉", 광역시 "부산"(군이면 "부산 · 기장"),
// 나라만 "한국 · 지역 모름"(도가 없는 나라는 "싱가포르"), 모름 "지역 모름". unknownIds 는 표에 없는 ID(로그용).
export function regionLabel(
  index: RegionIndex,
  ids: RegionIds,
): { countryCode: string | null; label: string; unknownIds: string[] } {
  const region = entryOf(index, ids.regionPlaceId, ["region", "metro"]);
  const country =
    entryOf(index, ids.countryPlaceId, ["country"]) ??
    (region ? countryEntry(index, region.countryCode) : null);
  const countryCode = country?.countryCode ?? region?.countryCode ?? null;
  // 해외 시군과 광역시 자체의 locality ID 는 표에 일부러 넣지 않으므로, 한국 도 아래일 때만 시군 ID 를 "표에 없는 ID" 로 센다
  // (광역시 아래 군은 표에 있어 그대로 이름이 붙는다).
  const checked = [ids.countryPlaceId, ids.regionPlaceId];
  if (countryCode === "KR" && region?.kind !== "metro") {
    checked.push(ids.cityPlaceId);
  }
  const unknownIds = checked
    .filter((id): id is string => id !== null && !index.byId.has(id))
    .filter((id, i, all) => all.indexOf(id) === i);
  if (!region) {
    // Google 에 도 단위가 없는 나라(싱가포르·모나코 등)는 나라 이름만 보인다.
    const label = !country
      ? "지역 모름"
      : hasRegions(index, country)
        ? `${country.name} · 지역 모름`
        : country.name;
    return { countryCode, label, unknownIds };
  }
  if (region.countryCode !== "KR") {
    const countryName = country?.name ?? region.countryCode;
    return {
      countryCode,
      label: `${countryName} · ${region.name}`,
      unknownIds,
    };
  }
  const city = entryOf(index, ids.cityPlaceId, ["city"]);
  const label =
    city && city.parentId === region.id
      ? `${region.name} · ${city.name}`
      : region.name;
  return { countryCode, label, unknownIds };
}

export function isMetroCounty(index: RegionIndex, placeId: string): boolean {
  const e = entryOf(index, placeId, ["city"]);
  if (!e || e.parentId === null) return false;
  return index.byId.get(e.parentId)?.kind === "metro";
}

const option = (e: Entry): RegionOption => ({ id: e.id, name: e.name });

// 장소 고치기의 지역 고르기 목록. 나라는 늘 전부, 도는 고른 나라 것만(한국은 도마다 시군을 단다).
export function regionPickerOptions(
  index: RegionIndex,
  countryPlaceId: string | null,
): {
  countries: RegionOption[];
  regions: (RegionOption & { cities: RegionOption[] })[];
} {
  const countries = [...index.byId.values()]
    .filter((e) => e.kind === "country")
    .sort(byName)
    .map(option);
  const country = entryOf(index, countryPlaceId, ["country"]);
  const regions = country
    ? (index.children.get(country.id) ?? [])
        .filter((e) => e.kind === "region" || e.kind === "metro")
        .map((e) => ({
          ...option(e),
          cities: (index.children.get(e.id) ?? [])
            .filter((c) => c.kind === "city")
            .map(option),
        }))
    : [];
  return { countries, regions };
}

function hasRegions(index: RegionIndex, country: Entry): boolean {
  return (index.children.get(country.id) ?? []).some(
    (e) => e.kind === "region" || e.kind === "metro",
  );
}

// 사용자가 고른 지역이 표에 있고 위 지역이 서로 맞는지. 나라·도는 필수, 시군은 선택.
// 도가 없는 나라(싱가포르 등)는 나라만 고르면 된다.
export function isValidRegionPick(
  index: RegionIndex,
  pick: RegionIds,
): boolean {
  const country = entryOf(index, pick.countryPlaceId, ["country"]);
  if (
    country &&
    pick.regionPlaceId === null &&
    pick.cityPlaceId === null &&
    !hasRegions(index, country)
  ) {
    return true;
  }
  const region = entryOf(index, pick.regionPlaceId, ["region", "metro"]);
  if (!country || !region || region.parentId !== country.id) return false;
  if (pick.cityPlaceId === null) return true;
  const city = entryOf(index, pick.cityPlaceId, ["city"]);
  return city !== null && city.parentId === region.id;
}

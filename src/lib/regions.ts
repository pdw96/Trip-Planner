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

// 네이버 지도 검색어 앞에 붙일 한국 지역 이름(#109). 네이버는 휴대폰 현재 위치 근처부터 찾으므로 지역을 붙여 그 지역 가게가 먼저 나오게 한다.
// 광역시 "부산"(군이면 "부산 기장"), 도 아래 시군 "강원 강릉"(시군 이름이 겹치는 도가 있어 도를 줄여 붙인다), 도만 "강원". 한국이 아니거나 모르면 null.
const SHORT_PROVINCE: Readonly<Record<string, string>> = {
  경기도: "경기",
  충청북도: "충북",
  충청남도: "충남",
  경상북도: "경북",
  경상남도: "경남",
  전라남도: "전남",
  제주특별자치도: "제주",
  강원특별자치도: "강원",
  전북특별자치도: "전북",
};

export function naverRegionHint(
  index: RegionIndex,
  ids: RegionIds,
): string | null {
  const region = entryOf(index, ids.regionPlaceId, ["region", "metro"]);
  if (region?.countryCode !== "KR") return null;
  const name =
    region.kind === "region"
      ? (SHORT_PROVINCE[region.name] ?? region.name)
      : region.name;
  const city = entryOf(index, ids.cityPlaceId, ["city"]);
  if (!city || city.parentId !== region.id) return name;
  // 제주특별자치도 · 제주 → "제주"(같은 낱말을 두 번 붙이지 않는다).
  return city.name === name ? name : `${name} ${city.name}`;
}

// --- 여행 한 줄(#134, 설계 §5·§6.1) ---
export type TripStop = {
  placeId: string;
  date: string;
  lodging: boolean;
  ids: RegionIds;
};

export type TripRegionSummary = {
  full: string; // 여행 화면 제목 아래
  short: string; // 여행 줄·홈 (항목 3개 + " 외 N곳")
  countries: string[]; // 한국 규칙 적용 뒤, 들른 순서의 나라 코드
  mainCountryCode: string | null;
  unknownIds: string[]; // 표에 없는 ID(로그용)
};

const EMPTY_TRIP_LINE = "장소를 더하면 나라가 보여요";
const SHORT_ITEMS = 3;

type ResolvedStop = {
  stop: TripStop;
  code: string;
  region: Entry | null;
  city: Entry | null;
};

const unique = <T>(list: readonly T[]) =>
  list.filter((v, i) => list.indexOf(v) === i);

// 한국을 세는지: 나라를 아는 장소가 모두 한국이거나, 한국 숙소가 있거나, 어느 날 숙소 아닌 장소(같은 장소 한 번,
// 나라 모르는 장소 무시)가 모두 한국이고 둘 이상. 아니면 한국 장소(대개 공항)는 뺀다.
function countsKorea(known: readonly ResolvedStop[]): boolean {
  if (known.every((r) => r.code === "KR")) return true;
  if (known.some((r) => r.stop.lodging && r.code === "KR")) return true;
  const byDate = new Map<string, ResolvedStop[]>();
  for (const r of known) {
    if (r.stop.lodging) continue;
    const day = byDate.get(r.stop.date) ?? [];
    if (!day.some((o) => o.stop.placeId === r.stop.placeId)) day.push(r);
    byDate.set(r.stop.date, day);
  }
  return [...byDate.values()].some(
    (day) => day.length >= 2 && day.every((r) => r.code === "KR"),
  );
}

// 한 나라의 이름 묶음들. 묶음 하나 = 줄이기에서 세는 이름 하나(도·광역시, 해외 지역, 나라만 있는 묶음의 나라 이름)이고,
// 안의 문자열은 최종 줄에서 ", " 로 나뉘는 항목(한국 시군은 도 아래 항목이지 이름이 아니다).
function groupItems(
  index: RegionIndex,
  code: string,
  stops: readonly ResolvedStop[],
  domestic: boolean,
): string[][] {
  if (domestic) {
    const regions = unique(stops.flatMap((r) => (r.region ? [r.region] : [])));
    if (regions.length === 0) return [["한국"]];
    return regions.flatMap((region) => {
      const cities = unique(
        stops.flatMap((r) =>
          r.region === region && r.city?.parentId === region.id
            ? [r.city.name]
            : [],
        ),
      );
      return [
        cities.length === 0
          ? [region.name]
          : cities.map((c, i) => (i === 0 ? `${region.name} · ${c}` : c)),
      ];
    });
  }
  const name = countryEntry(index, code)?.name ?? code;
  const names = unique(stops.flatMap((r) => (r.region ? [r.region.name] : [])));
  return names.length === 0
    ? [[name]]
    : names.map((n, i) => [i === 0 ? `${name} · ${n}` : n]);
}

// 해석 + 한국 빼기 + 같은 장소 한 번. 여행 한 줄과 다녀온 곳 집계가 같은 장소를 세도록 둘이 함께 쓴다.
// resolved = 나라를 아는 장소(한국 빼기 전), kept = 한국 규칙을 적용하고 같은 장소를 한 번만 남긴 것.
function resolveCountedStops(index: RegionIndex, stops: readonly TripStop[]) {
  const unknownIds: string[] = [];
  const resolved: ResolvedStop[] = [];
  for (const stop of stops) {
    const { countryCode, unknownIds: unknown } = regionLabel(index, stop.ids);
    unknownIds.push(...unknown);
    if (countryCode === null) continue;
    resolved.push({
      stop,
      code: countryCode,
      region: entryOf(index, stop.ids.regionPlaceId, ["region", "metro"]),
      city: entryOf(index, stop.ids.cityPlaceId, ["city"]),
    });
  }
  const keepKorea = countsKorea(resolved);
  const seen = new Set<string>();
  const kept = resolved.filter((r) => {
    if ((r.code === "KR" && !keepKorea) || seen.has(r.stop.placeId)) {
      return false;
    }
    seen.add(r.stop.placeId);
    return true;
  });
  return { unknownIds, resolved, kept };
}

// stops 는 들른 순서로 이미 정렬돼 온다. 국내(한국만) 여행은 도 아래 시군까지, 해외와 섞인 한국은 "한국 · 도" 꼴.
export function tripRegionSummary(
  index: RegionIndex,
  stops: readonly TripStop[],
): TripRegionSummary {
  const { unknownIds, resolved, kept } = resolveCountedStops(index, stops);
  const result = (
    text: string,
    short = text,
    rest: Partial<
      Pick<TripRegionSummary, "countries" | "mainCountryCode">
    > = {},
  ): TripRegionSummary => ({
    full: text,
    short,
    countries: [] as string[],
    mainCountryCode: null as string | null,
    unknownIds: unique(unknownIds),
    ...rest,
  });
  if (stops.length === 0) return result(EMPTY_TRIP_LINE);
  if (resolved.length === 0) return result("지역 모름");

  const byCountry = new Map<string, ResolvedStop[]>();
  for (const r of kept) {
    byCountry.set(r.code, [...(byCountry.get(r.code) ?? []), r]);
  }
  const countries = [...byCountry.keys()];
  const domestic = countries.length === 1 && countries[0] === "KR";
  const names = [...byCountry].flatMap(([code, group]) =>
    groupItems(index, code, group, domestic),
  );
  const items = names.flat();
  // 줄이기(설계 §6.1)는 이름(도·광역시·나라)을 3개까지 시군째 보이고, 가려진 이름 수를 센다.
  const hidden = names.length - SHORT_ITEMS;
  const short =
    hidden > 0
      ? `${names.slice(0, SHORT_ITEMS).flat().join(", ")} 외 ${hidden}곳`
      : items.join(", ");
  // 주 나라: 남은 장소가 가장 많은 나라, 같으면 먼저 들른 나라(Map 은 들어온 순서 그대로).
  let mainCountryCode: string | null = null;
  let best = 0;
  for (const [code, group] of byCountry) {
    if (group.length > best) {
      best = group.length;
      mainCountryCode = code;
    }
  }
  return result(items.join(", "), short, { countries, mainCountryCode });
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

// --- 다녀온 곳(#126, 설계 §5·§6.2) ---
export type VisitedTripInput = { tripId: string; stops: readonly TripStop[] };
export type VisitedSmall = {
  id: string | null; // null = "지역 모름"
  name: string;
  tripIds: string[];
};
export type VisitedBig = {
  id: string;
  name: string;
  countryCode: string;
  divisible: boolean;
  smalls: VisitedSmall[];
  tripIds: string[];
};
export type VisitedSummary = {
  domestic: VisitedBig[];
  abroad: VisitedBig[];
  domesticCount: number; // 국내 작은 단위 수(시·군 + 광역시)
  abroadCount: number; // 해외 나라 수
  tripCount: number; // 큰 단위를 하나라도 센 여행 수
  noPlaceTripCount: number;
  unknownPlaceCount: number;
  unknownIds: string[];
};

const UNKNOWN_SMALL = "지역 모름";

type BigAcc = {
  big: Entry;
  divisible: boolean;
  smalls: Map<string | null, { name: string; trips: Set<string> }>;
  trips: Set<string>;
};

const byTripsThenName = (
  a: { name: string; tripIds: readonly string[] },
  b: { name: string; tripIds: readonly string[] },
) => b.tripIds.length - a.tripIds.length || byName(a, b);

// 여행마다 tripRegionSummary 와 같은 내부 함수로 해석·한국 빼기·같은 장소 한 번을 거친 장소를
// (큰 단위, 작은 단위 | 지역 모름) 으로 바꿔 단위마다 다녀온 여행 id 를 모은다.
export function visitedPlaces(
  index: RegionIndex,
  trips: readonly VisitedTripInput[],
): VisitedSummary {
  const domestic = new Map<string, BigAcc>();
  const abroad = new Map<string, BigAcc>();
  const unknownIds: string[] = [];
  const unknownPlaces = new Set<string>();
  const tripsWithBig = new Set<string>();
  let noPlaceTripCount = 0;

  for (const { tripId, stops } of trips) {
    if (stops.length === 0) noPlaceTripCount++;
    const {
      unknownIds: unknown,
      resolved,
      kept,
    } = resolveCountedStops(index, stops);
    unknownIds.push(...unknown);
    // 나라를 모르는 장소는 어디에도 세지 않고 "지역 모름 장소" 로만 센다.
    const resolvedIds = new Set(resolved.map((r) => r.stop.placeId));
    for (const stop of stops) {
      if (!resolvedIds.has(stop.placeId)) unknownPlaces.add(stop.placeId);
    }
    for (const r of kept) {
      const isKorea = r.code === "KR";
      let big: Entry | null;
      let divisible: boolean;
      let small: Entry | null = null;
      if (isKorea) {
        // 한국 장소의 지역이 다른 나라 것이면 큰 단위 없음(해외 갈래의 나라 검사와 같다).
        big = r.region?.countryCode === "KR" ? r.region : null;
        divisible = big?.kind === "region";
        if (divisible && r.city?.parentId === big?.id) small = r.city;
      } else {
        big = countryEntry(index, r.code);
        divisible = big !== null && hasRegions(index, big);
        if (divisible && r.region?.countryCode === big?.countryCode) {
          small = r.region;
        }
      }
      if (!big) {
        unknownPlaces.add(r.stop.placeId);
        continue;
      }
      const group = isKorea ? domestic : abroad;
      let acc = group.get(big.id);
      if (!acc) {
        acc = { big, divisible, smalls: new Map(), trips: new Set() };
        group.set(big.id, acc);
      }
      acc.trips.add(tripId);
      tripsWithBig.add(tripId);
      if (!divisible) continue;
      const key = small?.id ?? null;
      const entry = acc.smalls.get(key) ?? {
        name: small?.name ?? UNKNOWN_SMALL,
        trips: new Set<string>(),
      };
      entry.trips.add(tripId);
      acc.smalls.set(key, entry);
    }
  }

  const build = (group: Map<string, BigAcc>): VisitedBig[] =>
    [...group.values()]
      .map(({ big, divisible, smalls, trips: tripSet }) => {
        const list = [...smalls].map(([id, v]) => ({
          id,
          name: v.name,
          tripIds: [...v.trips],
        }));
        const known = list.filter((v) => v.id !== null).sort(byTripsThenName);
        return {
          id: big.id,
          name: big.name,
          countryCode: big.countryCode,
          divisible,
          smalls: [...known, ...list.filter((v) => v.id === null)],
          tripIds: [...tripSet],
        };
      })
      .sort(byTripsThenName);

  const domesticList = build(domestic);
  const abroadList = build(abroad);
  return {
    domestic: domesticList,
    abroad: abroadList,
    domesticCount: domesticList.reduce(
      (n, b) =>
        n + (b.divisible ? b.smalls.filter((v) => v.id !== null).length : 1),
      0,
    ),
    abroadCount: abroadList.length,
    tripCount: tripsWithBig.size,
    noPlaceTripCount,
    unknownPlaceCount: unknownPlaces.size,
    unknownIds: unique(unknownIds),
  };
}

// --- 카카오 장소의 지역(#287 ③) ---
// 카카오 장소는 Google 지역 Place ID 를 저장하지 않고 시군구 코드(kr_sgg_code)만 둔다. 셀 때 시군구 표(region-sgg.ts)로
// 지역 표의 열쇠(도·광역시 ID, 시군 ID)로 바꾼다. 카카오 장소는 늘 한국이다(검색 결과를 한국 좌표로만 받는다).
export type SggRow = readonly [
  sggCode: string,
  regionPlaceId: string,
  cityPlaceId: string | null,
];
export type SggIndex = ReadonlyMap<
  string,
  { regionPlaceId: string; cityPlaceId: string | null }
>;

export function indexSggRegions(rows: readonly SggRow[]): SggIndex {
  return new Map(
    rows.map(([code, regionPlaceId, cityPlaceId]) => [
      code,
      { regionPlaceId, cityPlaceId },
    ]),
  );
}

// code 가 null 이면(아직 받지 못함, 바다) 나라만: "한국 · 지역 모름" 으로 국내로 센다.
// unknown = 코드가 있는데 표에 없음(행정구역 개편 신호, 부르는 쪽이 로그한다).
export function sggRegionIds(
  index: SggIndex,
  krCountryPlaceId: string,
  code: string | null,
): { ids: RegionIds; unknown: boolean } {
  const hit = code === null ? undefined : index.get(code);
  return {
    ids: {
      countryPlaceId: krCountryPlaceId,
      regionPlaceId: hit?.regionPlaceId ?? null,
      cityPlaceId: hit?.cityPlaceId ?? null,
    },
    unknown: code !== null && hit === undefined,
  };
}

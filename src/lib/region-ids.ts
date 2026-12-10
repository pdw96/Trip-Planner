// 장소의 지역 Place ID(#133). Google Geocoding API v4 역지오코딩 응답에서 나라·도·시군의 placeId 만 꺼낸다.
// 이름·주소는 읽지 않는다(약관: Place ID 만 저장 가능, 설계 §3.1). node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export type RegionIds = {
  countryPlaceId: string | null;
  regionPlaceId: string | null;
  cityPlaceId: string | null;
};

export const EMPTY_REGION_IDS: RegionIds = {
  countryPlaceId: null,
  regionPlaceId: null,
  cityPlaceId: null,
};

// Geocoding 한 번의 결과. checked=false 는 일시적 실패(키·한도·네트워크 등): 지역을 비우고 나중에 다시 묻는다.
// byUser=true 는 장소를 넣는 양식에서 사람이 지역을 보고 넣은 경우(#247): 출처를 'user' 로 저장한다.
export type FetchedRegion = {
  ids: RegionIds;
  checked: boolean;
  byUser?: boolean;
};

// 양식의 지역 칸(region-field.tsx)이 보낸 값(#133). 칸이 값을 보낼 때만 regionPlaceId 가 온다(아니면 undefined).
// 빈 칸은 null. 표에 있는지·위 지역이 맞는지는 부르는 쪽이 지역 표로 본다. get 은 FormData.get 과 같은 모양.
export function regionPickFrom(
  get: (name: string) => unknown,
): RegionIds | undefined {
  const regionValue = get("regionPlaceId");
  if (regionValue === null || regionValue === undefined) return undefined;
  const field = (name: string) => {
    const value = get(name);
    return typeof value === "string" && value !== "" ? value : null;
  };
  return {
    countryPlaceId: field("countryPlaceId"),
    regionPlaceId: field("regionPlaceId"),
    cityPlaceId: field("cityPlaceId"),
  };
}

export const REGION_RETRY_MS = 24 * 60 * 60 * 1000;

// 해변·항구처럼 좌표가 해안 끝에 걸리면 Google 이 도·시를 주지 않는다(해운대해수욕장, 2026-12-01).
// 그때는 약 300m 떨어진 네 점(북·서·남·동)을 차례로 물어 처음 나온 도를 쓴다.
export const NEARBY_OFFSETS: readonly (readonly [number, number])[] = [
  [0.003, 0],
  [0, -0.003],
  [-0.003, 0],
  [0, 0.003],
];

// 주변 점 묻기를 넣기 전에 "나라만" 받은 행은 한 번 다시 묻는다.
// 배포 시각보다 넉넉히 뒤로 둔다(그 사이 새 방식으로 나라만 받은 행은 한 번 더 묻게 될 뿐이다).
export const NEARBY_SINCE = new Date("2026-12-02T00:00:00Z");

// 주변 점의 답에 도가 있고 나라가 같으면, 나라는 원래 답, 도·시군은 주변 점의 것을 쓴다. 아니면 null.
export function withNearbyRegion(
  original: RegionIds,
  nearby: RegionIds,
): RegionIds | null {
  if (nearby.regionPlaceId === null) return null;
  if (
    original.countryPlaceId !== null &&
    nearby.countryPlaceId !== original.countryPlaceId
  ) {
    return null;
  }
  return {
    countryPlaceId: original.countryPlaceId ?? nearby.countryPlaceId,
    regionPlaceId: nearby.regionPlaceId,
    cityPlaceId: nearby.cityPlaceId,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

type Row = { placeId: string; types: string[] };

function rowsOf(results: unknown[]): Row[] {
  const rows: Row[] = [];
  for (const r of results) {
    if (!isRecord(r) || typeof r.placeId !== "string" || r.placeId === "") {
      continue;
    }
    if (!Array.isArray(r.types)) continue;
    const types = r.types.filter((t): t is string => typeof t === "string");
    rows.push({ placeId: r.placeId, types });
  }
  return rows;
}

// HTTP 200 본문을 받는다(HTTP 오류는 부르는 쪽이 일시적 실패로 본다). 결과가 없으면 v4 는 results 를 빼고 {} 를 주므로
// 빈 답(다시 묻지 않음)으로, 모양이 틀리면 실패로 본다. 종류별 첫 placeId 를 쓴다.
// 한국 광역시 아래 군은 sublocality_level_1 로 오므로, 그 ID 가 표의 "광역시 아래 군"이면 시군 칸에 쓴다.
export function pickRegionIds(
  body: unknown,
  isMetroCounty: (placeId: string) => boolean,
): { ok: true; ids: RegionIds } | { ok: false } {
  if (!isRecord(body)) return { ok: false };
  if (body.results === undefined) return { ok: true, ids: EMPTY_REGION_IDS };
  if (!Array.isArray(body.results)) return { ok: false };
  const rows = rowsOf(body.results);
  const first = (type: string) =>
    rows.find((r) => r.types.includes(type))?.placeId ?? null;
  const county = rows.find(
    (r) => r.types.includes("sublocality_level_1") && isMetroCounty(r.placeId),
  );
  return {
    ok: true,
    ids: {
      countryPlaceId: first("country"),
      regionPlaceId: first("administrative_area_level_1"),
      cityPlaceId: county?.placeId ?? first("locality"),
    },
  };
}

// 지역을 Google 에 물어야 하나(설계 §6.4). 사용자가 고른 행, 좌표가 없는 행은 묻지 않는다.
// 아직 안 물었거나, 일시적 실패(source 없음, 나라 없음)로 하루가 지났으면 묻는다.
// 주변 점 묻기(NEARBY_OFFSETS) 전에 나라만 받은 행도 한 번 다시 묻는다.
export function needsRegionCheck(
  p: {
    regionSource: string | null;
    regionCheckedAt: Date | null;
    countryPlaceId: string | null;
    regionPlaceId?: string | null;
    lat: number | null;
    lng: number | null;
  },
  now: Date,
): boolean {
  if (p.lat === null || p.lng === null) return false;
  if (
    p.regionSource === "google" &&
    p.countryPlaceId !== null &&
    (p.regionPlaceId ?? null) === null &&
    p.regionCheckedAt !== null &&
    p.regionCheckedAt.getTime() < NEARBY_SINCE.getTime()
  ) {
    return true;
  }
  if (p.regionSource !== null) return false;
  if (p.regionCheckedAt === null) return true;
  return (
    p.countryPlaceId === null &&
    now.getTime() - p.regionCheckedAt.getTime() > REGION_RETRY_MS
  );
}

import "server-only";
import { cache } from "react";
import type { RegionIds } from "./region-ids";
import { SGG_REGION_ROWS } from "./region-sgg";
import { REGION_ROWS } from "./region-table";
import {
  indexRegions,
  indexSggRegions,
  isMetroCounty,
  isValidRegionPick,
  naverRegionHint,
  regionLabel,
  regionPickerOptions,
  sggRegionIds,
  type TripRegionSummary,
  type TripStop,
  tripRegionSummary,
  type VisitedSummary,
  type VisitedTripInput,
  visitedPlaces,
} from "./regions";

// 실제 지역 표(region-table.ts)를 묶은 서버 전용 래퍼(#133). 표는 브라우저로 보내지 않는다.

const index = indexRegions(REGION_ROWS);

// 한국 나라 지역의 Google Place ID. 통계 SQL 이 한국 규칙(§5)에 쓴다.
const KR_ROW = REGION_ROWS.find((r) => r[1] === "country" && r[2] === "KR");
if (!KR_ROW) throw new Error("지역 표에 한국 나라 행이 없다");
export const KR_COUNTRY_PLACE_ID: string = KR_ROW[0];

const sggIndex = indexSggRegions(SGG_REGION_ROWS);

// 표에 없는 ID 는 요청마다 한 번만 로그에 남긴다(Google ID 라 남겨도 된다, 설계 §6.7).
const loggedThisRequest = cache(() => new Set<string>());
const KIND: (keyof RegionIds)[] = [
  "countryPlaceId",
  "regionPlaceId",
  "cityPlaceId",
];

function logUnknown(
  unknownIds: readonly string[],
  kindOf: (id: string) => string,
) {
  const logged = loggedThisRequest();
  for (const id of unknownIds) {
    if (logged.has(id)) continue;
    logged.add(id);
    console.warn(`[regions] 표에 없는 ID: ${kindOf(id)} ${id}`);
  }
}

// 표에 없는 ID 를 어느 종류(나라·도·시군)였는지 붙여 로그한다. stopLists 는 ID 를 찾아볼 장소 묶음들.
function logUnknownOf(
  unknownIds: readonly string[],
  stopLists: readonly (readonly TripStop[])[],
) {
  const kinds = new Map<string, string>();
  for (const stops of stopLists) {
    for (const s of stops) {
      for (const k of KIND) {
        const id = s.ids[k];
        if (id !== null && !kinds.has(id)) kinds.set(id, k);
      }
    }
  }
  logUnknown(unknownIds, (id) => kinds.get(id) ?? "unknown");
}

export function placeRegionLabel(ids: RegionIds): {
  countryCode: string | null;
  label: string;
} {
  const { countryCode, label, unknownIds } = regionLabel(index, ids);
  logUnknown(unknownIds, (id) => KIND.find((k) => ids[k] === id) ?? "unknown");
  return { countryCode, label };
}

// 네이버 지도 검색어에 붙일 지역 이름(#109). 화면 이름과 같은 장소를 이미 placeRegionLabel 이 로그하므로 여기서는 로그하지 않는다.
export function placeNaverHint(ids: RegionIds): string | null {
  return naverRegionHint(index, ids);
}

// 여행 한 줄(#134). stops 는 들른 순서로 정렬돼 온다. 표에 없는 ID 는 placeRegionLabel 과 같게 요청마다 한 번 로그.
export function tripRegions(stops: readonly TripStop[]): TripRegionSummary {
  const summary = tripRegionSummary(index, stops);
  logUnknownOf(summary.unknownIds, [stops]);
  return summary;
}

// 다녀온 곳(#126). 같은 장소를 loadTripLists 가 tripRegions 로 이미 로그하므로 여기서는 로그하지 않는다.
export function visitedRegions(
  trips: readonly VisitedTripInput[],
): VisitedSummary {
  return visitedPlaces(index, trips);
}

// 큰 단위의 작은 단위 목록(#126, 표 순서). 한국 도는 시·군, 나라는 광역 지역만.
export function regionChildren(id: string): { id: string; name: string }[] {
  const parent = index.byId.get(id);
  const kind =
    parent?.kind === "region"
      ? "city"
      : parent?.kind === "country"
        ? "region"
        : null;
  if (!kind) return [];
  return (index.children.get(id) ?? [])
    .filter((e) => e.kind === kind)
    .map((e) => ({ id: e.id, name: e.name }));
}

export function regionIsMetroCounty(placeId: string): boolean {
  return isMetroCounty(index, placeId);
}

export function regionOptions(countryPlaceId: string | null) {
  return regionPickerOptions(index, countryPlaceId);
}

export function isValidPick(pick: RegionIds): boolean {
  return isValidRegionPick(index, pick);
}

// 통계 SQL 이 regionLabel 처럼 장소의 나라를 정하게 넘기는 표 조각. 나라 ID 는 나라 행 전부(regionLabel 이 어느 나라 행이든 받으므로),
// 도·광역시 ID 와 그 나라 ID 의 짝(두 배열은 같은 순서)은 코드마다 첫 나라 행 하나로 잇는다.
export function regionCountryTables(): {
  countryIds: string[];
  regionIds: string[];
  regionCountryIds: string[];
} {
  const countryIds: string[] = [];
  const countryByCode = new Map<string, string>();
  for (const [id, kind, code] of REGION_ROWS) {
    if (kind !== "country") continue;
    countryIds.push(id);
    if (!countryByCode.has(code)) countryByCode.set(code, id);
  }
  const regionIds: string[] = [];
  const regionCountryIds: string[] = [];
  for (const [id, kind, code] of REGION_ROWS) {
    const countryId = countryByCode.get(code);
    if ((kind === "region" || kind === "metro") && countryId) {
      regionIds.push(id);
      regionCountryIds.push(countryId);
    }
  }
  return {
    countryIds,
    regionIds,
    regionCountryIds,
  };
}

// 카카오 장소(#287 ③)의 지역 열쇠. 시군구 코드를 표로 바꾼다(나라는 늘 한국). 표에 없는 코드는 요청마다 한 번 로그한다
// (행정구역 개편 신호 — scripts/region-table/sgg.mjs 로 표를 다시 만든다). 코드는 회원 데이터가 아니라 행정구역 번호다.
export function kakaoRegionIds(krSggCode: string | null): RegionIds {
  const { ids, unknown } = sggRegionIds(
    sggIndex,
    KR_COUNTRY_PLACE_ID,
    krSggCode,
  );
  if (unknown && krSggCode !== null) {
    const logged = loggedThisRequest();
    const key = `sgg:${krSggCode}`;
    if (!logged.has(key)) {
      logged.add(key);
      console.warn(`[regions] 표에 없는 시군구 코드: ${krSggCode}`);
    }
  }
  return ids;
}

// 장소 행의 지역 열쇠. 카카오 장소는 시군구 코드로, Google 장소는 저장한 지역 Place ID 그대로.
export function placeRegionIds(p: {
  kakaoPlaceId: string | null;
  krSggCode: string | null;
  countryPlaceId: string | null;
  regionPlaceId: string | null;
  cityPlaceId: string | null;
}): RegionIds {
  if (p.kakaoPlaceId !== null) return kakaoRegionIds(p.krSggCode);
  return {
    countryPlaceId: p.countryPlaceId,
    regionPlaceId: p.regionPlaceId,
    cityPlaceId: p.cityPlaceId,
  };
}

// 통계 SQL 이 카카오 장소의 도를 정하게 넘기는 표 조각(두 배열은 같은 순서): 시군구 코드와 그 도·광역시 ID.
export function sggRegionTables(): { codes: string[]; regionIds: string[] } {
  return {
    codes: SGG_REGION_ROWS.map((r) => r[0]),
    regionIds: SGG_REGION_ROWS.map((r) => r[1]),
  };
}

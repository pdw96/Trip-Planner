import "server-only";
import { cache } from "react";
import {
  detailRegionRows,
  type TripDetailData,
} from "@/db/queries/detail-regions";
import { type CountedPlaceRow, listCountedPlaces } from "@/db/queries/places";
import { type NaverRule, naverRule } from "@/lib/leg-display";
import { naverLocalSearchActive } from "@/lib/privacy-versions";
import {
  placeNaverHint,
  placeRegionIds,
  placeRegionLabel,
  tripRegions,
} from "@/lib/region-lookup";
import type { TripRegionSummary, TripStop } from "@/lib/regions";
import { showsNaverLinks, type TripKind } from "@/lib/trip-kind";

// 여행 한 줄(#134)을 만드는 서버 쪽 묶음. 표는 브라우저로 보내지 않고 글자만 보낸다.

export const detailRegions = cache(
  (detail: TripDetailData): TripRegionSummary =>
    tripRegions(detailRegionRows(detail).map(toStop)),
);

export function toStop(r: CountedPlaceRow): TripStop {
  return {
    placeId: r.placeId,
    date: r.date,
    lodging: r.lodging,
    // 카카오 장소(#287 ③)는 시군구 코드로 지역 표의 열쇠를 찾는다.
    ids: placeRegionIds(r),
  };
}

// 행(여행 id → 날짜 순으로 정렬돼 옴)을 여행별로 묶어 요약한다. 행이 없는 여행은 결과에 없다(부르는 쪽이 기본값을 채운다).
export function summariesByTrip(
  rows: readonly CountedPlaceRow[],
): Map<string, TripRegionSummary> {
  const grouped = new Map<string, TripStop[]>();
  for (const r of rows) {
    const list = grouped.get(r.tripId) ?? [];
    list.push(toStop(r));
    grouped.set(r.tripId, list);
  }
  return new Map(
    [...grouped].map(([tripId, stops]) => [tripId, tripRegions(stops)]),
  );
}

// 장소마다 네이버 지도를 쓸지 정하는 규칙(#134). 지도 칸·일정 칸이 각자 읽은 장소 행으로 만든다.
// 네이버 검색어의 지역 이름(#109)은 사람이 고르거나 확인한 지역(region_source='user')만 붙인다: 자동으로 받은 지역은
// Google Geocoding 결과로 정해져 Google 이 아닌 지도와 함께 쓰지 못한다(서비스별 약관 6.2).
// 확인은 장소 고치기의 지역 칸이나 여행 화면의 [모두 맞아요](region-confirm-bar.tsx, 사용자 결정 2026-12-10).
export async function loadNaverRule(
  userId: string,
  tripId: string,
  places: readonly {
    id: string;
    countryPlaceId: string | null;
    regionPlaceId: string | null;
    cityPlaceId: string | null;
    regionSource: string | null;
  }[],
  kind: TripKind | null,
  detail?: TripDetailData,
): Promise<NaverRule> {
  // 네이버 링크는 종류 없는 기존 여행에만(#287). 국내(카카오)·해외는 빈 규칙: 어느 장소도 네이버로 열지 않는다.
  if (!showsNaverLinks(kind)) return naverRule([], null);
  const { mainCountryCode } = detail
    ? detailRegions(detail)
    : tripRegions((await listCountedPlaces(userId, [tripId])).map(toStop));
  return naverRule(
    places.map((p) => {
      const ids = {
        countryPlaceId: p.countryPlaceId,
        regionPlaceId: p.regionPlaceId,
        cityPlaceId: p.cityPlaceId,
      };
      return {
        id: p.id,
        countryCode: placeRegionLabel(ids).countryCode,
        naverHint: p.regionSource === "user" ? placeNaverHint(ids) : null,
      };
    }),
    mainCountryCode,
    naverDirectionsEnabled() ? tripId : null,
  );
}

// 네이버 길찾기 바로 열기(#109): 처리방침 표지 판이 시행 중이고 키가 있을 때만. 아니면 화면은 이름 검색 링크.
function naverDirectionsEnabled(): boolean {
  return (
    naverLocalSearchActive(new Date()) &&
    Boolean(process.env.NAVER_SEARCH_CLIENT_ID) &&
    Boolean(process.env.NAVER_SEARCH_CLIENT_SECRET)
  );
}

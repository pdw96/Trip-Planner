import "server-only";
import { cache } from "react";
import {
  type CountedPlaceRow,
  listCountedPlaces,
} from "@/db/queries/trip-regions";
import { type NaverRule, naverRule } from "@/lib/leg-display";
import { placeRegionLabel, tripRegions } from "@/lib/region-lookup";
import type { TripRegionSummary, TripStop } from "@/lib/regions";

// 여행 한 줄(#134)을 만드는 서버 쪽 묶음. 표는 브라우저로 보내지 않고 글자만 보낸다.

// 한 요청 안에서 여러 칸이 같은 여행을 물어도 쿼리는 한 번.
export const loadTripRegions = cache(
  async (userId: string, tripId: string): Promise<TripRegionSummary> => {
    const rows = await listCountedPlaces(userId, [tripId]);
    return tripRegions(rows.map(toStop));
  },
);

function toStop(r: CountedPlaceRow): TripStop {
  return {
    placeId: r.placeId,
    date: r.date,
    lodging: r.lodging,
    ids: {
      countryPlaceId: r.countryPlaceId,
      regionPlaceId: r.regionPlaceId,
      cityPlaceId: r.cityPlaceId,
    },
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
export async function loadNaverRule(
  userId: string,
  tripId: string,
  places: readonly {
    id: string;
    countryPlaceId: string | null;
    regionPlaceId: string | null;
    cityPlaceId: string | null;
  }[],
): Promise<NaverRule> {
  const { mainCountryCode } = await loadTripRegions(userId, tripId);
  return naverRule(
    places.map((p) => ({
      id: p.id,
      countryCode: placeRegionLabel({
        countryPlaceId: p.countryPlaceId,
        regionPlaceId: p.regionPlaceId,
        cityPlaceId: p.cityPlaceId,
      }).countryCode,
    })),
    mainCountryCode,
  );
}

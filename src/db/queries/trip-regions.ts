import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { isUuid } from "@/lib/ids";
import type { RegionIds } from "@/lib/region-ids";
import { accessibleTrips } from "./trips";

// 여행 한 줄(#134)이 세는 장소. 모두의 일정(for_user_id IS NULL, 장소 있음, 날짜가 여행 기간 안)과
// 밤 숙소(start_date 가 기간 안이거나 첫날에 걸리는 행. 단 효력 날짜가 끝날 이상이면 밤이 아니므로 뺀다 —
// day-route.ts basesForDay 가 마지막 날 끝점 숙소를 두지 않는 것과 같다. 하루짜리 여행은 숙소를 세지 않는다). 잔뼈·'가 볼 곳'만 있는 장소는 세지 않는다.
// 숙소의 "첫날에 걸리는 행"은 place_id 가 NULL 인 행까지 포함해 첫날 이하 최대 start_date 를 고른 뒤 장소가 있을 때만 센다
// (NULL 행 = 이날부터 숙소 없음). 숙소 행의 date 는 greatest(start_date, 여행 start_date).
export type CountedPlaceRow = {
  tripId: string;
  date: string;
  lodging: boolean;
  placeId: string;
} & RegionIds;

type RawRow = {
  trip_id: string;
  date: string;
  lodging: boolean;
  place_id: string;
  country_place_id: string | null;
  region_place_id: string | null;
  city_place_id: string | null;
};

// 정렬: 여행 → 날짜 → 일정 먼저(숙소 뒤) → position NULLS LAST → time NULLS LAST → created_at → id.
// 형식이 틀린 여행 id 는 쿼리 전에 거르고, 나머지는 accessibleTrips(userId) 안으로 좁힌다. 빈 목록은 쿼리하지 않는다.
export async function listCountedPlaces(
  userId: string,
  tripIds: readonly string[],
): Promise<CountedPlaceRow[]> {
  const ids = tripIds.filter(isUuid);
  if (ids.length === 0) return [];
  const idList = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute<RawRow>(sql`
    SELECT trip_id, date, lodging, place_id, country_place_id, region_place_id, city_place_id
    FROM (
      SELECT trips.id AS trip_id, si.date::text AS date, false AS lodging, p.id AS place_id,
        p.country_place_id, p.region_place_id, p.city_place_id,
        si.date AS sort_date, si.position AS sort_position, si.time AS sort_time,
        si.created_at AS sort_created, si.id AS sort_id
      FROM trips
      JOIN schedule_items si ON si.trip_id = trips.id
        AND si.for_user_id IS NULL AND si.place_id IS NOT NULL
        AND si.date BETWEEN trips.start_date AND trips.end_date
      JOIN places p ON p.id = si.place_id AND p.trip_id = trips.id
      WHERE trips.id IN (${idList}) AND ${accessibleTrips(userId)}
      UNION ALL
      SELECT trips.id, greatest(tb.start_date, trips.start_date)::text, true, p.id,
        p.country_place_id, p.region_place_id, p.city_place_id,
        greatest(tb.start_date, trips.start_date), NULL::int, NULL::time,
        tb.created_at, NULL::uuid
      FROM trips
      JOIN trip_bases tb ON tb.trip_id = trips.id
        AND (tb.start_date BETWEEN trips.start_date AND trips.end_date
          OR tb.start_date = (SELECT max(b.start_date) FROM trip_bases b
            WHERE b.trip_id = trips.id AND b.start_date <= trips.start_date))
        AND greatest(tb.start_date, trips.start_date) < trips.end_date
      JOIN places p ON p.id = tb.place_id AND p.trip_id = trips.id
      WHERE trips.id IN (${idList}) AND ${accessibleTrips(userId)}
    ) counted
    ORDER BY trip_id, sort_date, lodging, sort_position NULLS LAST, sort_time NULLS LAST,
      sort_created, sort_id`);
  return result.rows.map((r) => ({
    tripId: r.trip_id,
    date: r.date,
    lodging: r.lodging,
    placeId: r.place_id,
    countryPlaceId: r.country_place_id,
    regionPlaceId: r.region_place_id,
    cityPlaceId: r.city_place_id,
  }));
}

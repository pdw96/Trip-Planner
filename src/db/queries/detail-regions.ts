import "server-only";
import type { CountedPlaceRow } from "./places";
import type { getTripDetail } from "./trip-detail";

export type TripDetailData = NonNullable<
  Awaited<ReturnType<typeof getTripDetail>>
>;

// listCountedPlaces와 같은 순서를 이미 권한 검사를 마친 한 화면의 스냅숏에서 만든다.
// 목록과 외부 검색 경로는 별도 SQL을 사용한다.
export function detailRegionRows({
  trip,
  places,
  items,
  bases,
}: TripDetailData): CountedPlaceRow[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const rows: CountedPlaceRow[] = [];
  function add(id: string | null, date: string, lodging: boolean) {
    const place = id && byId.get(id);
    if (!place) return;
    const {
      countryPlaceId,
      regionPlaceId,
      cityPlaceId,
      kakaoPlaceId,
      krSggCode,
    } = place;
    rows.push({
      tripId: trip.id,
      placeId: place.id,
      date,
      lodging,
      countryPlaceId,
      regionPlaceId,
      cityPlaceId,
      kakaoPlaceId,
      krSggCode,
    });
  }
  for (const item of items) {
    if (
      item.forUserId === null &&
      item.date >= trip.startDate &&
      item.date <= trip.endDate
    )
      add(item.placeId, item.date, false);
  }
  // 첫날 이전 기준점은 마지막 변경만 적용한다. 해제(null)도 변경이다.
  for (const [i, base] of bases.entries()) {
    const next = bases[i + 1];
    if (next && next.startDate <= trip.startDate) continue;
    let date = base.startDate;
    if (date < trip.startDate) date = trip.startDate;
    if (date < trip.endDate) add(base.placeId, date, true);
  }
  // 날짜가 같은 행은 기존 일정 순서를 유지하고 마지막에 숙소를 둔다.
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

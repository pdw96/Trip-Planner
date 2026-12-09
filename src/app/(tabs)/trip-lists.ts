import "server-only";
import { summariesByTrip } from "@/app/trips/trip-regions";
import { listTripCompanions } from "@/db/queries/trip-members";
import { listCountedPlaces } from "@/db/queries/trip-regions";
import { listTrips, type TripListItem } from "@/db/queries/trips";
import { tripRegions } from "@/lib/region-lookup";
import { groupTrips } from "@/lib/trip-dates";
import { countCompanions, namesByTrip } from "@/lib/trip-people";

// 탭 화면(#122)이 쓰는 여행 목록. 함께한 사람의 user id 는 이 함수 안에서만 쓰고(같은 사람 세기),
// 돌려주는 값에는 이름과 횟수만 담는다(#103).
export type ListedTrip = TripListItem & {
  // 나를 뺀 함께한 사람 이름(주인 → 참여 순).
  people: string[];
  // 여행 줄·홈에 보이는 나라·지역 한 줄(#134). 장소가 없으면 안내 문구.
  regionLine: string;
};

export type TripLists = ReturnType<typeof groupTrips<ListedTrip>> & {
  companions: { name: string; count: number }[];
};

export async function loadTripLists(
  userId: string,
  today: string,
): Promise<TripLists> {
  // 장소 읽기는 여행 id 가 필요해 여행 뒤에 잇고, 함께한 사람 읽기와는 나란히 돈다.
  const [{ trips, places }, rows] = await Promise.all([
    listTrips(userId).then(async (trips) => ({
      trips,
      places: await listCountedPlaces(
        userId,
        trips.map((t) => t.id),
      ),
    })),
    listTripCompanions(userId),
  ]);
  const names = namesByTrip(rows);
  const regions = summariesByTrip(places);
  const empty = tripRegions([]);
  const listed = trips.map((trip) => ({
    ...trip,
    people: names.get(trip.id) ?? [],
    regionLine: (regions.get(trip.id) ?? empty).short,
  }));
  const groups = groupTrips(listed, today);
  const memoryIds = groups.memories.flatMap((m) => m.trips.map((t) => t.id));
  return { ...groups, companions: countCompanions(rows, memoryIds) };
}

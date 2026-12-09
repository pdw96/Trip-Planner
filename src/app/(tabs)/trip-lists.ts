import "server-only";
import { summariesByTrip, toStop } from "@/app/trips/trip-regions";
import { listCountedPlaces } from "@/db/queries/places";
import { listTripCompanions } from "@/db/queries/trip-members";
import { listTrips, type TripListItem } from "@/db/queries/trips";
import { tripRegions, visitedRegions } from "@/lib/region-lookup";
import type { VisitedSummary } from "@/lib/regions";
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
// 다녀온 곳(#126): 지역 이름·여행 id 가 들어 있어 서버에만 둔다. 통째로 Client Component 에 넘기지 않는다.
export type TripListsWithVisited = TripLists & { visited: VisitedSummary };

export async function loadTripLists(
  userId: string,
  today: string,
  options: { visited: true },
): Promise<TripListsWithVisited>;
export async function loadTripLists(
  userId: string,
  today: string,
  options?: { visited?: false },
): Promise<TripLists>;
export async function loadTripLists(
  userId: string,
  today: string,
  options?: { visited?: boolean },
): Promise<TripLists | TripListsWithVisited> {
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
  const base = { ...groups, companions: countCompanions(rows, memoryIds) };
  if (!options?.visited) return base;
  const memorySet = new Set(memoryIds);
  const stopsByTrip = new Map<string, ReturnType<typeof toStop>[]>();
  for (const id of memoryIds) stopsByTrip.set(id, []);
  for (const p of places) {
    if (memorySet.has(p.tripId)) stopsByTrip.get(p.tripId)?.push(toStop(p));
  }
  // 표에 없는 ID 로그는 위 tripRegions 가 이미 남겼다.
  const visited = visitedRegions(
    [...stopsByTrip].map(([tripId, stops]) => ({ tripId, stops })),
  );
  return { ...base, visited };
}

import { toStop } from "@/app/trips/trip-regions";
import { getHomeTrip } from "@/db/queries/home-trip";
import { listCountedPlaces } from "@/db/queries/places";
import { tripRegions } from "@/lib/region-lookup";
import { todayInSeoul } from "@/lib/trip-dates";
import { withNames } from "@/lib/trip-people";

// 홈의 "다음 여행" 칸(#122 설계 §5.3): 끝나지 않은 여행 중 가장 가까운 하나(기록 제외).
export async function homeModel(userId: string) {
  const today = todayInSeoul();
  const { next, none, hasMemories } = await getHomeTrip(userId, today);
  const places = next?.hasPlaces
    ? await listCountedPlaces(userId, [next.id])
    : [];
  const regionLine = tripRegions(places.map(toStop)).short;
  const people = withNames(next?.people ?? []);

  const card = next && {
    id: next.id,
    title: next.title,
    isOwner: next.isOwner,
    ownerName: next.ownerName,
    startDate: next.startDate,
    endDate: next.endDate,
  };
  return { today, next: card, regionLine, people, none, hasMemories };
}

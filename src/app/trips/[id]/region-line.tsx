import { loadTripRegions } from "../trip-regions";

// 제목 아래 한 줄의 나라·지역 글자와 뒤 구분자(#134). 머리가 이 쿼리를 기다리지 않게 Suspense 안에서 따로 읽는다.
// 구분자를 여기서 붙여, 읽는 동안에는 " · " 로 시작하지 않고 날짜만 보인다.
export async function RegionLine({
  userId,
  tripId,
}: {
  userId: string;
  tripId: string;
}) {
  const regions = await loadTripRegions(userId, tripId);
  return <>{regions.full} · </>;
}

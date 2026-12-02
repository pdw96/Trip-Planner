import { cacheLife } from "next/cache";
import { loadStatsRaw } from "@/db/queries/stats";
import { placeRegionLabel } from "@/lib/region-lookup";
import { keyMatches, kstDate } from "@/lib/stats-guard";
import { type StatsResponse, shapeStats } from "@/lib/stats-shape";

// 앱 개선용 집계 숫자(#139 설계 §5.2). 로그인한 사람이 아니라 기계가 부르는 주소라 getCurrentUser() 대신
// x-stats-key 머리글을 STATS_API_KEY 와 비교한다(CLAUDE.md 예외). 틀리거나 열쇠가 설정되지 않았으면 404 로
// 주소가 있는지도 알리지 않는다.
export async function GET(request: Request) {
  if (
    !keyMatches(request.headers.get("x-stats-key"), process.env.STATS_API_KEY)
  ) {
    return new Response(null, { status: 404 });
  }
  const stats = await getDailyStats(kstDate(new Date()));
  return Response.json(stats, { headers: { "Cache-Control": "no-store" } });
}

// Next 가 만드는 기본 OPTIONS(204, Allow 머리글)로 주소가 드러나지 않게 한다.
export function OPTIONS() {
  return new Response(null, { status: 404 });
}

// 한국 시간 날짜마다 한 번 계산해 모든 인스턴스가 나눠 쓴다(remote: 서버리스 인스턴스 메모리는 요청 사이에 남지 않는다).
// remote 캐시도 배포가 바뀌면 비워진다. 그때 다시 계산해도 SQL 이 그날 0시 이전 행만 세어 새로 생긴 것으로는 바뀌지 않고,
// 그날 지우거나 고친 행만 반영될 수 있다(stats.ts 머리 주석).
async function getDailyStats(asOfDate: string): Promise<StatsResponse> {
  "use cache: remote";
  cacheLife("days");
  const raw = await loadStatsRaw(asOfDate);
  return shapeStats(raw, (ids) => placeRegionLabel(ids).label, asOfDate);
}

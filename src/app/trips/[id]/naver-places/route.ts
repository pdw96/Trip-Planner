import type { NextRequest } from "next/server";
import { listPlaces } from "@/db/queries/places";
import { getTrip } from "@/db/queries/trips";
import { isUuid } from "@/lib/ids";
import { naverSearchQuery } from "@/lib/leg-display";
import type { NaverPlace } from "@/lib/naver-directions";
import { searchNaverLocal } from "@/lib/naver-local-server";
import { naverLocalSearchActive } from "@/lib/privacy-versions";
import { placeNaverHint } from "@/lib/region-lookup";
import { getCurrentUser } from "@/lib/session";

// 네이버 길찾기의 도착지 후보(#109). GET /trips/<id>/naver-places?placeId=<uuid>
// 하루 동선처럼 Route Handler 다(느린 외부 호출이 Server Action 줄을 막지 않게, #31).
// 검색어는 브라우저가 아니라 서버가 DB 의 장소로 만든다: 이름표 + 사람이 고른 지역(region_source='user').
// 그래서 이 주소가 아무 검색어나 네이버에 대신 묻는 창구가 되지 않는다. 결과는 저장하지 않는다.
// 처리방침 표지(naverLocalSearch) 판이 시행 중일 때만 네이버를 부른다. 아니면 404(화면은 검색 링크).
// 상태 코드: 비로그인 401, 찾을 수 없음(형식 틀림·없음·남의 것 모두 같게)·꺼짐 404, 키 없음 503, 네이버 실패 502.

export type NaverPlacesResponse =
  | { ok: true; places: NaverPlace[] }
  | { ok: false };

const FAILED: NaverPlacesResponse = { ok: false };

function json(body: NaverPlacesResponse, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) return json(FAILED, 401);
    if (!naverLocalSearchActive(new Date())) return json(FAILED, 404);

    const { id } = await params;
    const placeId = request.nextUrl.searchParams.get("placeId");
    if (placeId === null || !isUuid(placeId) || !isUuid(id)) {
      return json(FAILED, 404);
    }
    const trip = await getTrip(user.id, id);
    if (!trip) return json(FAILED, 404);
    const place = (await listPlaces(user.id, trip.id)).find(
      (p) => p.id === placeId,
    );
    if (!place) return json(FAILED, 404);

    const hint =
      place.regionSource === "user"
        ? placeNaverHint({
            countryPlaceId: place.countryPlaceId,
            regionPlaceId: place.regionPlaceId,
            cityPlaceId: place.cityPlaceId,
          })
        : null;
    const result = await searchNaverLocal(naverSearchQuery(place.label, hint));
    if (!result.ok) return json(FAILED, result.reason === "no-key" ? 503 : 502);
    return json({ ok: true, places: result.places }, 200);
  } catch (error) {
    console.error(
      "[naver] 후보 요청 실패:",
      error instanceof Error ? error.name : "unknown",
    );
    return json(FAILED, 500);
  }
}

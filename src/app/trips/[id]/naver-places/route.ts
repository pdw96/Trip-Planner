import type { NextRequest } from "next/server";
import { listPlaces } from "@/db/queries/places";
import { getTrip } from "@/db/queries/trips";
import { allowExternalCall } from "@/lib/external-call-limit";
import { isUuid } from "@/lib/ids";
import { naverSearchQuery, opensNaver } from "@/lib/leg-display";
import type { NaverPlace } from "@/lib/naver-directions";
import { searchNaverLocal } from "@/lib/naver-local-server";
import { placeNaverHint } from "@/lib/region-lookup";
import { logServerError } from "@/lib/server-error";
import { getCurrentUser } from "@/lib/session";
import { isTripKind } from "@/lib/trip-kind";
import { loadNaverRule } from "../../trip-regions";

// 네이버 길찾기의 도착지 후보(#109). GET /trips/<id>/naver-places?placeId=<uuid>
// 하루 동선처럼 Route Handler 다(느린 외부 호출이 Server Action 줄을 막지 않게, #31).
// 검색어는 브라우저가 아니라 서버가 DB 의 장소로 만든다: 이름표 + 사람이 고르거나 확인한 지역(region_source='user').
// 그래서 이 주소가 아무 검색어나 네이버에 대신 묻는 창구가 되지 않는다. 결과는 저장하지 않는다.
// 처리방침 표지(naverLocalSearch) 판이 시행 중이고 키가 있을 때, 네이버로 여는 장소(opensNaver)만 네이버를 부른다. 아니면 404.
// 상태 코드: 비로그인 401, 찾을 수 없음(형식 틀림·없음·남의 것 모두 같게)·꺼짐 404, 회원별 횟수를 넘음(#332) 429, 키 없음 503, 네이버 실패 502.

export type NaverPlacesResponse =
  { ok: true; places: NaverPlace[] } | { ok: false };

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

    const { id } = await params;
    const placeId = request.nextUrl.searchParams.get("placeId");
    if (placeId === null || !isUuid(placeId) || !isUuid(id)) {
      return json(FAILED, 404);
    }
    const trip = await getTrip(user.id, id);
    if (!trip) return json(FAILED, 404);
    const rows = await listPlaces(user.id, trip.id);
    const place = rows.find((p) => p.id === placeId);
    if (!place) return json(FAILED, 404);
    // 화면과 같은 규칙: 길찾기가 켜져 있고(처리방침 표지 판·키) 네이버로 여는 한국 장소만 네이버에 보낸다.
    const rule = await loadNaverRule(
      user.id,
      trip.id,
      rows,
      isTripKind(trip.kind) ? trip.kind : null,
    );
    if (rule.directionsTripId === null || !opensNaver(rule, place.id)) {
      return json(FAILED, 404);
    }

    const hint =
      place.regionSource === "user"
        ? placeNaverHint({
            countryPlaceId: place.countryPlaceId,
            regionPlaceId: place.regionPlaceId,
            cityPlaceId: place.cityPlaceId,
          })
        : null;
    if (!(await allowExternalCall("search", user.id))) {
      return json(FAILED, 429);
    }
    const result = await searchNaverLocal(naverSearchQuery(place.label, hint));
    if (!result.ok) return json(FAILED, result.reason === "no-key" ? 503 : 502);
    return json({ ok: true, places: result.places }, 200);
  } catch (error) {
    logServerError(
      "[naver] 후보 요청 실패:",
      error instanceof Error ? error.name : "unknown",
    );
    return json(FAILED, 500);
  }
}

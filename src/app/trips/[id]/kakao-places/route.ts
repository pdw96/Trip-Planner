import type { NextRequest } from "next/server";
import { getTrip } from "@/db/queries/trips";
import { isUuid } from "@/lib/ids";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { KAKAO_PAGE_MAX, normalizeKakaoQuery } from "@/lib/kakao-local";
import { searchKakaoKeyword } from "@/lib/kakao-local-server";
import { logServerError } from "@/lib/server-error";
import { getCurrentUser } from "@/lib/session";
import { isTripKind, placeProvider } from "@/lib/trip-kind";

// 국내 여행의 카카오 장소 검색. GET /trips/<id>/kakao-places?q=<검색어>&page=<1..45>
// 브라우저는 카카오를 직접 부르지 않고 이 주소로 검색한다(REST 키는 서버에만). 결과는 저장하지 않고 좌표도 보내지 않는다 —
// 장소를 넣을 때 서버가 같은 검색을 다시 불러 그 id 가 있을 때만 좌표를 쓴다.
// 여행을 볼 수 있는 사람이면 누구나(보기만 하는 사람·떼어 낸 기록 주인 포함) 쓴다. 잔뼈 장소를 붙일 수 있는 사람과 같다.
// 상태 코드: 비로그인 401, 찾을 수 없음(형식 틀림·없음·남의 것·국내 여행 아님·꺼짐 모두 같게) 404,
// 검색어·쪽 잘못 400, 키 없음 503, 카카오 실패 502, 예기치 못한 오류 500.

export type KakaoPlacesResponse =
  | {
      ok: true;
      places: {
        kakaoPlaceId: string;
        name: string;
        address: string;
        category: string;
      }[];
      isEnd: boolean;
    }
  | { ok: false };

const FAILED: KakaoPlacesResponse = { ok: false };

function json(body: KakaoPlacesResponse, status: number): Response {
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
    if (!isUuid(id)) return json(FAILED, 404);
    const trip = await getTrip(user.id, id);
    if (!trip) return json(FAILED, 404);
    const kind = isTripKind(trip.kind) ? trip.kind : null;
    if (placeProvider(kind) !== "kakao" || !kakaoMapsEnabled()) {
      return json(FAILED, 404);
    }

    const { searchParams } = request.nextUrl;
    const q = normalizeKakaoQuery(searchParams.get("q") ?? "");
    const pageRaw = searchParams.get("page") ?? "1";
    const page = /^\d{1,2}$/.test(pageRaw) ? Number(pageRaw) : 0;
    if (q === null || page < 1 || page > KAKAO_PAGE_MAX) {
      return json(FAILED, 400);
    }

    const result = await searchKakaoKeyword(q, page);
    if (!result.ok) return json(FAILED, result.reason === "no-key" ? 503 : 502);
    return json(
      {
        ok: true,
        places: result.places.map((p) => ({
          kakaoPlaceId: p.kakaoPlaceId,
          name: p.name,
          address: p.address,
          category: p.category,
        })),
        isEnd: result.isEnd,
      },
      200,
    );
  } catch (error) {
    logServerError(
      "[kakao] 검색 요청 실패:",
      error instanceof Error ? error.name : "unknown",
    );
    return json(FAILED, 500);
  }
}

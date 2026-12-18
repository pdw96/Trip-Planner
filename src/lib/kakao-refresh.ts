// 카카오 장소 좌표 새로 받기와 지역(시군구) 묻기의 규칙(#287 ③, 설계 '좌표 새로 받기 (③)'·'지역 (③)').
// 카카오 운영정책은 받은 자료를 캐시하면 최신으로 유지하라고 한다. 장소 id 로 한 곳을 다시 묻는 API 가 없어
// 저장한 좌표 주변에서 카카오 이름으로 검색해 같은 id 를 찾는다. 못 찾으면 좌표를 그대로 둔다(비우면 지도·동선에서 사라지는데
// 다시 받을 방법이 없다). 장소는 하루 뒤 다시 묻고 7번 연속 못 찾으면 그만 묻는다. 잔뼈는 횟수 칸이 없어 30일 뒤 다시 묻는다.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

const DAY_MS = 24 * 60 * 60 * 1000;
// day-route.ts 의 needsCoordsRefresh 와 같은 30일.
const COORDS_MAX_AGE_MS = 30 * DAY_MS;
// 받은 시각을 이만큼 앞으로 두면 하루 뒤 다시 묻는다(map-section 의 Google 실패 처리와 같다).
export const KAKAO_RETRY_AGO_MS = 29 * DAY_MS;
export const KAKAO_REFRESH_MAX_MISSES = 7;
// 검색 반경(m, 공식 최대 20000). 가게가 이보다 멀리 옮기면 못 찾은 것으로 본다.
export const KAKAO_REFRESH_RADIUS_M = 2000;

export function needsKakaoRefresh(
  p: {
    kakaoPlaceId: string | null;
    kakaoName: string | null;
    coordsFetchedAt: Date;
    kakaoMisses: number | null;
    lat: number | null;
    lng: number | null;
  },
  now: Date,
): boolean {
  if (p.kakaoPlaceId === null || !p.kakaoName) return false;
  if (p.lat === null || p.lng === null) return false;
  if ((p.kakaoMisses ?? 0) >= KAKAO_REFRESH_MAX_MISSES) return false;
  return now.getTime() - p.coordsFetchedAt.getTime() > COORDS_MAX_AGE_MS;
}

// 잔뼈의 카카오 장소. 받은 적 없으면(null) 묻지 않는다: 잔뼈는 넣을 때 늘 좌표·받은 시각을 함께 둔다.
export function needsKakaoBoneRefresh(
  b: {
    placeKakaoId: string | null;
    placeCoordsFetchedAt: Date | null;
    placeLat: number | null;
    placeLng: number | null;
  },
  now: Date,
): boolean {
  if (b.placeKakaoId === null || b.placeCoordsFetchedAt === null) return false;
  if (b.placeLat === null || b.placeLng === null) return false;
  return now.getTime() - b.placeCoordsFetchedAt.getTime() > COORDS_MAX_AGE_MS;
}

// 시군구를 물어야 하나: 카카오 장소이고 좌표가 있고 코드가 없으며, 안 물었거나 하루가 지났다(바다·일시적 실패 모두 하루 뒤 다시).
export function needsKakaoRegionCheck(
  p: {
    kakaoPlaceId: string | null;
    krSggCode: string | null;
    regionCheckedAt: Date | null;
    lat: number | null;
    lng: number | null;
  },
  now: Date,
): boolean {
  if (p.kakaoPlaceId === null || p.krSggCode !== null) return false;
  if (p.lat === null || p.lng === null) return false;
  return (
    p.regionCheckedAt === null ||
    now.getTime() - p.regionCheckedAt.getTime() > DAY_MS
  );
}

export type KakaoRefreshOutcome =
  | { kind: "found"; name: string; lat: number; lng: number }
  | { kind: "miss" }
  | { kind: "failed" };

export function kakaoRefreshOutcome(
  search:
    | {
        ok: true;
        places: readonly {
          kakaoPlaceId: string;
          name: string;
          lat: number;
          lng: number;
        }[];
      }
    | { ok: false },
  kakaoPlaceId: string,
): KakaoRefreshOutcome {
  if (!search.ok) return { kind: "failed" };
  const hit = search.places.find((p) => p.kakaoPlaceId === kakaoPlaceId);
  return hit
    ? { kind: "found", name: hit.name, lat: hit.lat, lng: hit.lng }
    : { kind: "miss" };
}

// 새 받은 시각. 찾으면 지금. 실패하면 하루 뒤 다시. 못 찾으면 장소는 하루 뒤(횟수를 센다), 잔뼈는 30일 뒤.
export function kakaoFetchedAt(
  outcome: KakaoRefreshOutcome,
  target: "place" | "bone",
  now: Date,
): Date {
  if (outcome.kind === "found") return now;
  if (outcome.kind === "miss" && target === "bone") return now;
  return new Date(now.getTime() - KAKAO_RETRY_AGO_MS);
}

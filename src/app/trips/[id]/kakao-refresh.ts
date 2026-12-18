import "server-only";
import { setKakaoPlaceRefresh, setPlaceKrSggCode } from "@/db/queries/places";
import { setKakaoBoneCoords } from "@/db/queries/schedule-items";
import type { Place, ScheduleItem } from "@/db/schema";
import { mapWithLimit } from "@/lib/concurrency";
import {
  fetchKakaoRegionCode,
  searchKakaoKeyword,
} from "@/lib/kakao-local-server";
import {
  KAKAO_REFRESH_RADIUS_M,
  KAKAO_RETRY_AGO_MS,
  kakaoFetchedAt,
  kakaoRefreshOutcome,
  needsKakaoBoneRefresh,
  needsKakaoRefresh,
} from "@/lib/kakao-refresh";
import { logServerError } from "@/lib/server-error";

// 국내 여행(#287 ③) 지도 칸 로더가 부르는 카카오 좌표 새로 받기와 시군구 채우기. 카카오 기능이 켜졌을 때만 부른다(map-section).
// 규칙은 src/lib/kakao-refresh.ts. 저장 실패는 화면을 막지 않고 로그만 남긴다(다음 방문에 다시 묻는다).

const CONCURRENCY = 5;
const REGION_FILLS_PER_VISIT = 20;
// 한 방문에 새로 받는 장소·잔뼈 수(각각). 화면이 카카오를 기다리므로 묶는다(카카오가 느리면 20/5 × 5초).
// 나머지는 저장한 좌표로 그리고 다음 방문에 받는다(카카오는 좌표를 비우지 않는다).
const REFRESHES_PER_VISIT = 20;

// 조건에 맞는 앞쪽 limit 개의 id.
function firstIds<T extends { id: string }>(
  rows: T[],
  wanted: (row: T) => boolean,
  limit: number,
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (ids.size >= limit) break;
    if (wanted(row)) ids.add(row.id);
  }
  return ids;
}

// 30일 지난 카카오 장소의 좌표·이름을 새로 받는다. 화면은 새 값으로 그린다.
export async function refreshKakaoPlaces(
  userId: string,
  rows: Place[],
  now: Date,
): Promise<Place[]> {
  const due = firstIds(
    rows,
    (p) => needsKakaoRefresh(p, now),
    REFRESHES_PER_VISIT,
  );
  return mapWithLimit(rows, CONCURRENCY, async (place) => {
    if (!due.has(place.id)) return place;
    // needsKakaoRefresh 가 id·이름·좌표가 있음을 확인했다.
    const kakaoPlaceId = place.kakaoPlaceId as string;
    const search = await searchKakaoKeyword(place.kakaoName as string, 1, {
      lat: place.lat as number,
      lng: place.lng as number,
      radius: KAKAO_REFRESH_RADIUS_M,
    });
    const outcome = kakaoRefreshOutcome(search, kakaoPlaceId);
    const fetchedAt = kakaoFetchedAt(outcome, "place", now);
    const moved =
      outcome.kind === "found" &&
      (outcome.lat !== place.lat || outcome.lng !== place.lng);
    try {
      await setKakaoPlaceRefresh(
        userId,
        place.tripId,
        place.id,
        kakaoPlaceId,
        outcome.kind === "found"
          ? { ...outcome, moved, fetchedAt }
          : { kind: outcome.kind, fetchedAt },
      );
    } catch {
      logServerError("[places] kakao coords: 저장 실패");
      return place;
    }
    if (outcome.kind !== "found") {
      return {
        ...place,
        coordsFetchedAt: fetchedAt,
        kakaoMisses:
          outcome.kind === "miss"
            ? (place.kakaoMisses ?? 0) + 1
            : place.kakaoMisses,
      };
    }
    return {
      ...place,
      kakaoName: outcome.name,
      lat: outcome.lat,
      lng: outcome.lng,
      coordsFetchedAt: fetchedAt,
      kakaoMisses: null,
      ...(moved ? { krSggCode: null, regionCheckedAt: null } : {}),
    };
  });
}

// 30일 지난 잔뼈의 카카오 좌표. 같은 카카오 장소가 이 여행의 '가 볼 곳'에 있으면 그 좌표(방금 새로 받은 값)를 쓰고 카카오를 부르지 않는다.
// 없으면 잔뼈의 이름표로 근처를 찾는다(잔뼈에는 카카오 이름을 두지 않는다, ①).
export async function refreshKakaoBones(
  userId: string,
  rows: ScheduleItem[],
  places: Place[],
  now: Date,
): Promise<ScheduleItem[]> {
  const placeByKakaoId = new Map(
    places.flatMap((p) => (p.kakaoPlaceId ? [[p.kakaoPlaceId, p]] : [])),
  );
  const due = firstIds(
    rows,
    (item) => item.forUserId !== null && needsKakaoBoneRefresh(item, now),
    REFRESHES_PER_VISIT,
  );
  return mapWithLimit(rows, CONCURRENCY, async (item) => {
    if (!due.has(item.id)) return item;
    const kakaoPlaceId = item.placeKakaoId as string;
    const same = placeByKakaoId.get(kakaoPlaceId);
    let coords: { lat: number; lng: number } | null = null;
    let fetchedAt: Date;
    if (same && same.lat !== null && same.lng !== null) {
      coords = { lat: same.lat, lng: same.lng };
      // 장소가 그만 묻게 된 행(7번 못 찾음)이면 받은 시각이 오래돼 있다. 방문마다 쓰지 않게 하루 뒤로 둔다.
      fetchedAt = new Date(
        Math.max(
          same.coordsFetchedAt.getTime(),
          now.getTime() - KAKAO_RETRY_AGO_MS,
        ),
      );
    } else {
      const label = item.place?.trim() ?? "";
      const outcome = label
        ? kakaoRefreshOutcome(
            await searchKakaoKeyword(label.slice(0, 100), 1, {
              lat: item.placeLat as number,
              lng: item.placeLng as number,
              radius: KAKAO_REFRESH_RADIUS_M,
            }),
            kakaoPlaceId,
          )
        : ({ kind: "miss" } as const);
      if (outcome.kind === "found") {
        coords = { lat: outcome.lat, lng: outcome.lng };
      }
      fetchedAt = kakaoFetchedAt(outcome, "bone", now);
    }
    try {
      await setKakaoBoneCoords(
        userId,
        item.tripId,
        item.id,
        kakaoPlaceId,
        coords,
        fetchedAt,
      );
    } catch {
      logServerError("[schedule-items] kakao coords: 저장 실패");
      return item;
    }
    return {
      ...item,
      placeLat: coords?.lat ?? item.placeLat,
      placeLng: coords?.lng ?? item.placeLng,
      placeCoordsFetchedAt: fetchedAt,
    };
  });
}

// 시군구 코드가 없는 카카오 장소를 채운다. after() 에서 부른다(채운 값은 다음 방문에 보인다). 한 방문 20곳, 동시 3.
export async function fillKakaoRegions(
  userId: string,
  rows: Place[],
  now: Date,
): Promise<void> {
  await mapWithLimit(
    rows.slice(0, REGION_FILLS_PER_VISIT),
    3,
    async (place) => {
      if (place.lat === null || place.lng === null) return;
      const at = { lat: place.lat, lng: place.lng };
      const res = await fetchKakaoRegionCode(at);
      try {
        await setPlaceKrSggCode(
          userId,
          place.tripId,
          place.id,
          at,
          res.ok ? res.sggCode : undefined,
          now,
        );
      } catch {
        logServerError("[places] kakao region: 저장 실패");
      }
    },
  );
}

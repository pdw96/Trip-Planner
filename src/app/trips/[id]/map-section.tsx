import { after } from "next/server";
import {
  listPlaces,
  setPlaceCoords,
  setPlaceRegion,
} from "@/db/queries/places";
import {
  listPlaceIdsInHiddenBones,
  listScheduleItems,
  setBoneCoords,
} from "@/db/queries/schedule-items";
import { listTripBases } from "@/db/queries/trip-bases";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import type { Place, ScheduleItem } from "@/db/schema";
import { mapWithLimit } from "@/lib/concurrency";
import {
  baseForDate,
  basesForDay,
  daySignature,
  needsCoordsRefresh,
  type RoutePlace,
  routesByDate,
  withBonePlaces,
} from "@/lib/day-route";
import { distanceMeters, formatDistance } from "@/lib/geo";
import { fetchPlaceCoords, fetchRegionIds } from "@/lib/google-maps-server";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { kakaoMapConfig } from "@/lib/kakao-map";
import { needsKakaoRegionCheck } from "@/lib/kakao-refresh";
import { scheduleDaysByPlace } from "@/lib/place-groups";
import {
  MAX_SEEN_REGIONS,
  regionLines,
  type SeenRegion,
} from "@/lib/region-confirm";
import { EMPTY_REGION_IDS, needsRegionCheck } from "@/lib/region-ids";
import {
  placeNaverHint,
  placeRegionIds,
  placeRegionLabel,
} from "@/lib/region-lookup";
import { tripDays } from "@/lib/schedule";
import { logServerError } from "@/lib/server-error";
import { isTripKind, placeProvider } from "@/lib/trip-kind";
import { loadNaverRule } from "../trip-regions";
import {
  fillKakaoRegions,
  refreshKakaoBones,
  refreshKakaoPlaces,
} from "./kakao-refresh";
import { type PanelDay, type PanelPlace, toCategory } from "./map-types";
import { RegionConfirmBar } from "./region-confirm-bar";
import { TripMapPanel } from "./trip-map-panel";

// 여행 자세히 보기의 지도·가 볼 곳. 장소·기준점·일정으로 날마다 동선의 뼈대를 미리 만들어 패널에 넘긴다.
// 구간 이동 정보(Google Routes)는 여기서 묻지 않는다. N일차 탭을 열 때 패널이 Route Handler(./day-route)로 묻는다(§5.3).
// 호출하는 쪽이 이미 getTrip 으로 이 사용자의 여행임을 확인했다. 쿼리들도 같은 접근 조건을 다시 건다.
// 좌표 30일 갱신(§3.2, §5.2) 때문에 Google 을 부를 수 있으므로, 페이지는 이 칸을 따로 <Suspense> 로 감싼다.
// 국내 여행(#287, 공급자 카카오)은 Google·네이버를 부르지 않는다: 좌표 갱신·지역 채우기·지역 확인 줄·네이버 규칙을 건너뛴다.
export async function MapSection({
  userId,
  trip,
}: {
  userId: string;
  trip: Trip;
}) {
  const tripRange = { startDate: trip.startDate, endDate: trip.endDate };
  const kakao =
    placeProvider(isTripKind(trip.kind) ? trip.kind : null) === "kakao";
  const [placeRows, baseRows, listedItems, hiddenBonePlaceIds] =
    await Promise.all([
      listPlaces(userId, trip.id),
      listTripBases(userId, trip.id),
      listScheduleItems(userId, trip.id),
      listPlaceIdsInHiddenBones(userId, trip.id, tripRange),
    ]);
  // 장소와 잔뼈 장소의 30일 지난 좌표를 함께 갱신한다(§5.7). 국내 여행(#287 ③)은 카카오에서 새로 받는다 — 카카오 기능이 꺼져 있으면
  // (처리방침 판 전) 카카오로 보내지 않고 저장한 값 그대로 그린다.
  const now = new Date();
  const kakaoOn = kakao && kakaoMapsEnabled();
  let placesNow: Place[];
  let itemRows: ScheduleItem[];
  if (!kakao) {
    [placesNow, itemRows] = await Promise.all([
      refreshStaleCoords(userId, placeRows),
      refreshStaleBoneCoords(userId, listedItems),
    ]);
  } else if (kakaoOn) {
    // 잔뼈는 같은 카카오 장소의 새 좌표를 쓰므로 장소 다음에.
    placesNow = await refreshKakaoPlaces(userId, placeRows, now);
    itemRows = await refreshKakaoBones(userId, listedItems, placesNow, now);
  } else {
    [placesNow, itemRows] = [placeRows, listedItems];
  }
  // 지역이 없는 장소는 응답을 보낸 뒤 채운다(화면은 기다리지 않는다, 채운 값은 다음 방문에 보인다).
  // Google 장소는 지역 Place ID(#133), 카카오 장소는 시군구 코드(#287 ③). 국내 여행은 Google 에 묻지 않는다.
  if (!kakao) {
    const missing = placesNow.filter(
      (p) => p.googlePlaceId !== null && needsRegionCheck(p, now),
    );
    if (missing.length > 0) {
      after(() => fillMissingRegions(userId, missing, now));
    }
  } else if (kakaoOn) {
    const missing = placesNow.filter((p) => needsKakaoRegionCheck(p, now));
    if (missing.length > 0) {
      after(() => fillKakaoRegions(userId, missing, now));
    }
  }

  const days = tripDays(trip.startDate, trip.endDate);
  const dayNumberOf = new Map(days.map((d) => [d.date, d.dayNumber]));

  // 장소별 "N일차 일정"(나만 일정은 같은 Google 장소로 센다). 여행 기간 밖 일정은 셈하지 않는다.
  const scheduleDays = scheduleDaysByPlace(itemRows, placesNow, dayNumberOf);
  // 남의 나만 일정이 쓴 장소(일차 없이 일정 지정 판정에만, #210).
  const hiddenScheduled = new Set(hiddenBonePlaceIds);

  const places: PanelPlace[] = placesNow.map((p) => ({
    id: p.id,
    label: p.label,
    category: toCategory(p.category),
    memo: p.memo,
    googlePlaceId: p.googlePlaceId,
    kakaoPlaceId: p.kakaoPlaceId,
    lat: p.lat,
    lng: p.lng,
    scheduleDays: scheduleDays.get(p.id) ?? [],
    scheduled: scheduleDays.has(p.id) || hiddenScheduled.has(p.id),
    ...placeRegion(p),
  }));

  const routePlaces = new Map<string, RoutePlace>(
    placesNow.map((p) => [
      p.id,
      {
        id: p.id,
        label: p.label,
        googlePlaceId: p.googlePlaceId,
        kakaoPlaceId: p.kakaoPlaceId,
        lat: p.lat,
        lng: p.lng,
      },
    ]),
  );

  // 잔뼈의 장소는 item:<id> 열쇠의 정류장으로 더한다. "가 볼 곳"·[전체] 핀(places)에는 넣지 않는다(§5.7).
  const { rows: routeRows, places: bonePlaces } = withBonePlaces(itemRows);
  for (const place of bonePlaces) routePlaces.set(place.id, place);
  // 동선 순서는 척추 순서 + 잔뼈는 시각으로 건 순서(hangBones). day-route-loader·일정 칸과 같은 함수다.
  const routes = routesByDate(
    days.map((d) => d.date),
    routeRows,
    baseRows,
    tripRange,
    routePlaces,
    distanceMeters,
  );
  const panelDays: PanelDay[] = days.map((day) => {
    // 그날 장소가 이어진 일정(내가 볼 수 있는 것뿐, 잔뼈 장소 포함).
    const dayItems = routeRows.filter(
      (item) => item.date === day.date && item.placeId !== null,
    );
    // 저장된 시작·끝 숙소(#91). 장소 목록에서 사라진 id 는 없음으로 본다.
    const bases = basesForDay(baseRows, day.date, tripRange);
    const known = (id: string | null) =>
      id !== null && routePlaces.has(id) ? id : null;
    const route = routes.get(day.date) ?? {
      start: null,
      end: null,
      stops: [],
      legs: [],
    };
    return {
      date: day.date,
      dayNumber: day.dayNumber,
      label: day.label,
      hasNight: day.date < trip.endDate,
      nightBaseId: known(bases.end),
      morningBaseId: known(bases.start),
      routeBaseIds: [
        ...new Set(
          [route.start?.id, route.end?.id].filter(
            (id): id is string => id !== undefined,
          ),
        ),
      ],
      signature: daySignature(route),
      stops: route.stops.map((s) => ({
        placeId: s.place.id,
        number: s.number,
      })),
      // 그날 동선에 든 잔뼈 장소(좌표가 있어 정류장이 된 것만). 그날 보기에서만 핀·구간에 더한다.
      bonePlaces: bonePanelPlaces(
        route.stops.map((s) => s.place),
        day.dayNumber,
      ),
      unlocatedCount: dayItems.filter((item) => {
        const place = routePlaces.get(item.placeId as string);
        return !place || place.lat === null || place.lng === null;
      }).length,
      legs: route.legs.map((leg) => ({
        fromId: leg.from.id,
        toId: leg.to.id,
        fromIsBase: leg.fromIsBase,
        toIsBase: leg.toIsBase,
        straightMeters: leg.straightMeters,
        distanceText: formatDistance(leg.straightMeters),
        timing: `${leg.timing.kind} ${leg.timing.time}`,
      })),
    };
  });

  // [전체] 보기의 기준점 후보: 여행에 쓰인 기준점들 + 숙소 종류 장소. 기본은 첫날 기준점(저장하지 않음, §5.5).
  const usedBaseIds = new Set(
    baseRows
      .map((row) => row.placeId)
      .filter((id): id is string => id !== null),
  );
  const overviewBaseIds = places
    .filter((p) => usedBaseIds.has(p.id) || p.category === "lodging")
    .map((p) => p.id);
  const firstDayBase = baseForDate(baseRows, trip.startDate);

  // 브라우저 키와 지도 ID 는 공개 값이다(웹사이트 제한). 서버 키(GOOGLE_MAPS_SERVER_KEY)는 넘기지 않는다.
  // 번호 핀(Advanced Marker)에 지도 ID 가 필요하므로 둘 다 있어야 지도를 띄운다. 국내 여행은 Google 지도를 쓰지 않는다.
  const browserKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "";
  const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? "";
  const maps = !kakao && browserKey && mapId ? { browserKey, mapId } : null;
  // 국내 여행의 카카오 지도(#287 ②). 처리방침 판이 시행돼 카카오 기능이 켜졌을 때만 브라우저가 카카오 SDK 를 부른다.
  const kakaoMap = kakao
    ? kakaoMapConfig({
        enabled: kakaoMapsEnabled(),
        jsKey: process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY,
      })
    : null;

  // 네이버 링크는 종류 없는 기존 여행에만 붙는다(그 밖은 빈 규칙).
  const naverMap = await loadNaverRule(
    userId,
    trip.id,
    placesNow,
    isTripKind(trip.kind) ? trip.kind : null,
  );

  const unconfirmed =
    !kakao && trip.canEdit ? unconfirmedRegions(placesNow) : null;

  return (
    <>
      {unconfirmed && (
        <RegionConfirmBar
          tripId={trip.id}
          lines={unconfirmed.lines}
          seen={unconfirmed.seen}
        />
      )}
      <TripMapPanel
        tripId={trip.id}
        places={places}
        days={panelDays}
        overviewBaseIds={overviewBaseIds}
        defaultOverviewBaseId={
          firstDayBase !== null && overviewBaseIds.includes(firstDayBase)
            ? firstDayBase
            : null
        }
        maps={maps}
        kakaoMap={kakaoMap}
        naverMap={naverMap}
        readOnly={!trip.canEdit}
      />
    </>
  );
}

// 자동으로 정해진 지역(#109) 중 네이버 검색어에 붙일 수 있는(표에 있는 한국 지역) 장소. 없으면 null(줄을 보이지 않음).
function unconfirmedRegions(
  rows: Place[],
): { lines: string[]; seen: SeenRegion[] } | null {
  const hints: { hint: string; label: string }[] = [];
  const seen: SeenRegion[] = [];
  for (const p of rows) {
    if (p.regionSource !== "google" || p.regionPlaceId === null) continue;
    const ids = {
      countryPlaceId: p.countryPlaceId,
      regionPlaceId: p.regionPlaceId,
      cityPlaceId: p.cityPlaceId,
    };
    const hint = placeNaverHint(ids);
    if (hint === null) continue;
    hints.push({ hint, label: p.label });
    seen.push({ placeId: p.id, ...ids });
    // 한 번에 보내는 상한(서버가 넘으면 거절). 남은 곳은 확인한 뒤 다시 보인다.
    if (seen.length === MAX_SEEN_REGIONS) break;
  }
  return seen.length > 0 ? { lines: regionLines(hints), seen } : null;
}

const BONE_PREFIX = "item:";

function bonePanelPlaces(stops: RoutePlace[], dayNumber: number): PanelPlace[] {
  return stops
    .filter((p) => p.id.startsWith(BONE_PREFIX))
    .map((p) => ({
      id: p.id,
      label: p.label,
      category: "etc",
      memo: null,
      googlePlaceId: p.googlePlaceId,
      kakaoPlaceId: p.kakaoPlaceId,
      lat: p.lat,
      lng: p.lng,
      scheduleDays: [dayNumber],
      scheduled: true,
      regionLabel: "",
      region: EMPTY_REGION_IDS,
    }));
}

// coords_fetched_at 이 30일 지난 장소만 Google 에서 좌표를 다시 받아 덮어쓴다(병렬). 화면은 갱신된 값으로 그린다.
// 실패하면 어느 경우든 30일 지난 좌표는 지운다(§3.2). 받은 시각은 경우에 따라 다르게 둔다:
// - 장소가 Google 에서 사라짐(notFound): 지금 시각으로 둔다. 다시 물어도 같으므로 30일 동안 묻지 않는다.
// - 키 없음·한도·네트워크 같은 일시적 실패: 지금보다 29일 앞으로 둔다. 하루쯤 지나 다시 시도한다
//   (원래 시각을 두면 화면을 그릴 때마다 Google 을 다시 부른다).
const RETRY_AFTER_FAILURE_AGO_MS = 29 * 24 * 60 * 60 * 1000;

async function refreshStaleCoords(
  userId: string,
  rows: Place[],
): Promise<Place[]> {
  const now = new Date();
  return Promise.all(
    rows.map(async (place) => {
      // 카카오 장소(#287)는 Google 에 묻지 않는다.
      if (place.googlePlaceId === null) return place;
      if (!needsCoordsRefresh(place.coordsFetchedAt, now)) return place;
      const result = await fetchPlaceCoords(place.googlePlaceId);
      const coords = result.ok ? { lat: result.lat, lng: result.lng } : null;
      const fetchedAt =
        result.ok || result.notFound
          ? now
          : new Date(now.getTime() - RETRY_AFTER_FAILURE_AGO_MS);
      try {
        await setPlaceCoords(userId, place.tripId, place.id, coords, fetchedAt);
      } catch {
        // 저장에 실패해도 화면은 그린다. 오래된 좌표는 보이지 않고, 받은 시각이 그대로라 다음 방문에 다시 시도한다.
        logServerError("[places] coords: 좌표 저장 실패");
        return { ...place, lat: null, lng: null };
      }
      return {
        ...place,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        coordsFetchedAt: fetchedAt,
      };
    }),
  );
}

// 잔뼈 장소의 좌표도 같은 규칙으로 갱신한다(§5.7). 장소와 같은 Google 호출 하나씩(30일 지났거나 받은 적 없는 것만),
// 실패 처리·받은 시각도 refreshStaleCoords 와 같다. 보이는 잔뼈에만 쓴다(setBoneCoords).
async function refreshStaleBoneCoords(
  userId: string,
  rows: ScheduleItem[],
): Promise<ScheduleItem[]> {
  const now = new Date();
  // 잔뼈 수에는 상한이 없어 한꺼번에 몰리지 않게 동시 호출 수를 묶는다(장소 쪽은 장소 수 상한 100 이 묶는다).
  // 30일이 지난 좌표는 이번 방문에 모두 갱신하거나 비워야 해(약관) 방문당 개수는 자르지 않는다.
  return mapWithLimit(rows, BONE_COORDS_CONCURRENCY, async (item) => {
    if (item.forUserId === null || item.placeGoogleId === null) return item;
    if (
      item.placeCoordsFetchedAt !== null &&
      !needsCoordsRefresh(item.placeCoordsFetchedAt, now)
    ) {
      return item;
    }
    const result = await fetchPlaceCoords(item.placeGoogleId);
    const coords = result.ok ? { lat: result.lat, lng: result.lng } : null;
    const fetchedAt =
      result.ok || result.notFound
        ? now
        : new Date(now.getTime() - RETRY_AFTER_FAILURE_AGO_MS);
    try {
      await setBoneCoords(
        userId,
        item.tripId,
        item.id,
        item.placeGoogleId,
        coords,
        fetchedAt,
      );
    } catch {
      logServerError("[schedule-items] coords: 좌표 저장 실패");
      return { ...item, placeLat: null, placeLng: null };
    }
    return {
      ...item,
      placeLat: coords?.lat ?? null,
      placeLng: coords?.lng ?? null,
      placeCoordsFetchedAt: fetchedAt,
    };
  });
}

const BONE_COORDS_CONCURRENCY = 10;

// 카카오 장소(#287 ③)는 시군구 코드로 지역 표의 열쇠를 찾는다(국내 여행에는 지역 칸이 없어 이름만 보인다).
function placeRegion(p: Place): Pick<PanelPlace, "regionLabel" | "region"> {
  const region = placeRegionIds(p);
  return { regionLabel: placeRegionLabel(region).label, region };
}

// 지역 Place ID(#133)가 없는 장소만 Google 에 물어 채운다(지금 장소와, 넣을 때 받지 못한 장소). after() 에서 부른다.
// 한 장소는 한 번 묻고, 일시적 실패만 하루 뒤 다시 묻는다(needsRegionCheck). 사용자가 고른 지역은 쓰지 않는다(setPlaceRegion 조건).
// 한 번 방문에 최대 20곳, 동시에 3곳까지만 묻는다(Geocoding 분당 한도에 한꺼번에 몰리면 일부를 429 로 거절한다).
const REGION_FILLS_PER_VISIT = 20;

async function fillMissingRegions(
  userId: string,
  rows: Place[],
  now: Date,
): Promise<void> {
  await mapWithLimit(
    rows.slice(0, REGION_FILLS_PER_VISIT),
    3,
    async (place) => {
      if (place.lat === null || place.lng === null) return;
      const region = await fetchRegionIds({ lat: place.lat, lng: place.lng });
      try {
        await setPlaceRegion(userId, place.tripId, place.id, region, now);
      } catch {
        logServerError("[places] region: 지역 저장 실패");
      }
    },
  );
}

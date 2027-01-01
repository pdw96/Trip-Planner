import "server-only";
import { listPlaces } from "@/db/queries/places";
import { listScheduleItems } from "@/db/queries/schedule-items";
import { listTripBases } from "@/db/queries/trip-bases";
import { getTrip } from "@/db/queries/trips";
import { mapWithLimit } from "@/lib/concurrency";
import {
  type DayLeg,
  type RoutePlace,
  routesByDate,
  type TripRange,
  withBonePlaces,
} from "@/lib/day-route";
import { allowExternalCall } from "@/lib/external-call-limit";
import { distanceMeters, formatDistance, type LatLng } from "@/lib/geo";
import {
  fetchPlaceRegion,
  fetchTransit,
  fetchWalk,
} from "@/lib/google-maps-server";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { fetchKakaoTransit } from "@/lib/kakao-local-server";
import {
  decideLeg,
  fallbackRule,
  type LegResult,
  legDirectionsUrl,
  legText,
  type Notice,
} from "@/lib/leg-display";
import { ROUTES_MAX_AHEAD_DAYS, requestInstant } from "@/lib/route-time";
import { isValidIsoDate } from "@/lib/trip-input";
import { isTripKind, type PlaceProvider, placeProvider } from "@/lib/trip-kind";

// 하루 동선의 구간 이동 정보를 묻는다. 부르는 곳은 Route Handler(./[id]/day-route/route.ts) 하나다.
// Server Action 으로 두면 Next 가 클라이언트의 Server Action 을 하나씩 차례로 보내므로,
// Google 을 기다리는 동안 완료 체크·기준점·일정 저장이 뒤에서 기다린다(브라우저 확인 #39).
// userId 는 부르는 쪽이 getCurrentUser() 로 확인한 값이다. tripId·date 는 클라이언트가 바꿀 수 있는 값이다.
// 쿼리의 uuid 검사와 여행 접근 조건(userId 범위), 날짜 검사가 막는다.
// 인자는 tripId·date 뿐이다(§5.7): 구간은 서버가 이 사용자의 여행 장소로만 만들고,
// 클라이언트가 좌표나 장소 id 쌍을 보내 임의 구간을 묻게 하지 않는다(서버 키로 남의 좌표 조회 막기).
// 구간 결과·나라·시간대는 저장하지 않는다(§3.2, §5.3): DB 에도, 요청을 넘어서는 메모리에도 두지 않는다.

export type LegView = {
  fromId: string;
  toId: string;
  // 출발·도착 일정 id(기준점만이면 null). 일정표가 이동 줄 자리를 정한다(#37).
  fromItemId: string | null;
  toItemId: string | null;
  result: LegResult;
  text: string;
  straightMeters: number;
  distanceText: string;
  // 길찾기 링크(#287). 카카오 여행(국내)은 카카오맵 링크(도착 장소에 좌표가 없으면 null),
  // Google 여행(해외·기존)은 Google 지도 링크(구간 장소에 Google id 가 없으면 null).
  directionsUrl: string | null;
};

export type DayRouteResult =
  { ok: true; legs: LegView[]; notices: Notice[] } | { ok: false };

type Region = { countryCode: string | null; timeZone: string | null };

const NOTICE_ORDER: Notice[] = ["kr", "jp", "other", "kakao"];

// 한 번에 Google 에 묻는 구간 수 상한(호출 비용 상한). 한 날 구간은 많아야 십여 개다(§5.3).
// 넘는 구간은 Google 을 부르지 않고 직선 거리만(안내 문구 없이) 보인다. 나라·시간대도 앞 구간들의 장소만 묻는다.
const MAX_LEGS_PER_DAY = 20;
const STRAIGHT_ONLY: LegResult = { kind: "straight", notice: null };
// 카카오 대중교통(#287 ③)을 한 번에 묻는 수. 구간은 많아야 MAX_LEGS_PER_DAY 개다.
const KAKAO_CONCURRENCY = 5;

function coordsOf(place: RoutePlace): LatLng | null {
  return place.lat === null || place.lng === null
    ? null
    : { lat: place.lat, lng: place.lng };
}

// 구간 시각을 Routes 요청 순간으로. 시간대를 모르거나 계산이 안 되면 null(시각 없이, 지금 기준으로 묻는다).
function requestTime(
  date: string,
  leg: DayLeg,
  regions: Map<string, Region | null>,
  now: Date,
): { kind: "arrival" | "departure"; instant: Date } | null {
  // 도착 시각은 도착 장소의, 출발 시각은 출발 장소의 현지 시각이다.
  const place = leg.timing.kind === "arrival" ? leg.to : leg.from;
  const timeZone = regions.get(place.id)?.timeZone ?? null;
  if (!timeZone) return null;
  try {
    const instant = requestInstant(
      date,
      leg.timing.time,
      timeZone,
      now,
      ROUTES_MAX_AHEAD_DAYS,
    );
    if (Number.isNaN(instant.getTime())) return null;
    return { kind: leg.timing.kind, instant };
  } catch {
    // 이 런타임이 모르는 시간대 이름이면 Intl 이 RangeError 를 던진다.
    return null;
  }
}

// 대중교통 → (필요하면) 도보 → 직선. 대중교통 호출이 실패하면 failed(저장하지 않으므로 다음에 다시 묻는다).
async function resolveLeg(
  date: string,
  leg: DayLeg,
  regions: Map<string, Region | null>,
  now: Date,
): Promise<LegResult> {
  const from = coordsOf(leg.from);
  const to = coordsOf(leg.to);
  if (!from || !to) return { kind: "failed" };

  const rule = fallbackRule(
    regions.get(leg.from.id)?.countryCode ?? null,
    regions.get(leg.to.id)?.countryCode ?? null,
  );
  const transit = await fetchTransit(
    from,
    to,
    requestTime(date, leg, regions, now),
  );
  if (!transit.ok) return { kind: "failed" };
  if (transit.summary || !rule.askWalk) {
    return decideLeg(transit.summary, null, rule);
  }
  // 도보 대체 조회에는 시각을 주지 않는다. 실패하면 도보 정보 없음으로 보고 직선으로 둔다.
  const walk = await fetchWalk(from, to);
  return decideLeg(null, walk.ok ? walk.summary : null, rule);
}

// null 은 찾을 수 없음(id·날짜 형식이 틀림, 없는 여행, 남의 여행, 여행 기간 밖 날짜)이다. 셋을 구별하지 않는다.
// "limited" 는 이 회원이 짧은 시간에 너무 많이 물어 외부 서비스를 부르지 않은 것(#332).
// DB 조회가 실패하면 { ok: false }. Google 호출 실패는 구간마다 failed 로 담긴다.
export async function loadDayRoute(
  userId: string,
  tripId: string,
  date: string,
): Promise<DayRouteResult | "limited" | null> {
  if (!isValidIsoDate(date)) return null;

  let placeRows: Awaited<ReturnType<typeof listPlaces>>;
  let baseRows: Awaited<ReturnType<typeof listTripBases>>;
  let itemRows: Awaited<ReturnType<typeof listScheduleItems>>;
  let tripRange: TripRange;
  let provider: PlaceProvider;
  try {
    const trip = await getTrip(userId, tripId);
    if (!trip || date < trip.startDate || date > trip.endDate) return null;
    tripRange = { startDate: trip.startDate, endDate: trip.endDate };
    provider = placeProvider(isTripKind(trip.kind) ? trip.kind : null);
    [placeRows, baseRows, itemRows] = await Promise.all([
      listPlaces(userId, trip.id),
      listTripBases(userId, trip.id),
      listScheduleItems(userId, trip.id, date),
    ]);
  } catch {
    return { ok: false };
  }

  // 잔뼈의 장소는 item:<id> 열쇠의 정류장으로 더한다(§5.7). itemRows 는 이미 이 사용자가 볼 수 있는 잔뼈뿐이다.
  const { rows: routeRows, places: bonePlaces } = withBonePlaces(itemRows);
  const placesById = new Map<string, RoutePlace>(
    placeRows.map((p) => [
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
  for (const place of bonePlaces) placesById.set(place.id, place);
  // 그날 장소가 이어진 일정만, 척추 순서 + 잔뼈는 시각으로 건 순서(hangBones). 지도 칸·일정 칸과 같은 함수다.
  const route = routesByDate(
    [date],
    routeRows,
    baseRows,
    tripRange,
    placesById,
    distanceMeters,
  ).get(date);
  if (!route) return { ok: false };

  // 구간에 나오는 장소마다 나라·시간대를 한 번씩, 병렬로 묻는다(이 요청 안에서만 쓴다).
  const askedLegs = route.legs.slice(0, MAX_LEGS_PER_DAY);
  // 카카오 장소(#287, Google id 없음)는 Google 에 묻지 않는다(나라·시간대 모름).
  const kakao = provider === "kakao";
  const regionPlaces = new Map<string, string>();
  for (const leg of askedLegs) {
    for (const p of [leg.from, leg.to]) {
      if (!kakao && p.googlePlaceId !== null)
        regionPlaces.set(p.id, p.googlePlaceId);
    }
  }
  // 카카오나 Google 에 물을 구간이 있을 때만 회원별 횟수(#332)를 센다. 하루 동선 한 번이 1 이다.
  const asksOutside = kakao
    ? kakaoMapsEnabled() &&
      askedLegs.some((leg) => coordsOf(leg.from) && coordsOf(leg.to))
    : regionPlaces.size > 0;
  if (asksOutside && !(await allowExternalCall("route", userId))) {
    return "limited";
  }
  // 국내 여행(카카오)은 Google 을 부르지 않는다(구간은 카카오 대중교통, resolveKakaoLegs).
  const regions = new Map<string, Region | null>(
    await Promise.all(
      [...regionPlaces].map(
        async ([id, googlePlaceId]) =>
          [id, await fetchPlaceRegion(googlePlaceId)] as const,
      ),
    ),
  );

  // 구간은 병렬로 묻고, 이 요청 안에서 같은 구간(장소 쌍·시각)이 또 나오면 한 번만 묻는다.
  const results = kakao
    ? await resolveKakaoLegs(route.legs)
    : await resolveGoogleLegs(date, route.legs, regions);

  const legs: LegView[] = route.legs.map((leg, i) => ({
    fromId: leg.from.id,
    toId: leg.to.id,
    fromItemId: leg.fromItemId,
    toItemId: leg.toItemId,
    result: results[i],
    text: legText(results[i]),
    straightMeters: leg.straightMeters,
    distanceText: formatDistance(leg.straightMeters),
    directionsUrl: legDirectionsUrl(provider, leg.from, leg.to),
  }));

  const seen = new Set<Notice>();
  for (const result of results) {
    if (
      (result.kind === "walk" || result.kind === "straight") &&
      result.notice
    ) {
      seen.add(result.notice);
    }
  }
  // 카카오 대중교통은 출발 시각을 받지 않는다는 안내(#287 ③). 시간이 보이는 구간이 있을 때만.
  if (kakao && results.some((r) => r.kind === "transit" || r.kind === "walk")) {
    seen.add("kakao");
  }
  const notices = NOTICE_ORDER.filter((n) => seen.has(n));

  return { ok: true, legs, notices };
}

// Google 여행(해외·기존). 카카오 장소가 낀 구간(Google id 없음)은 Routes 를 부르지 않고 직선 거리만.
async function resolveGoogleLegs(
  date: string,
  legs: DayLeg[],
  regions: Map<string, Region | null>,
): Promise<LegResult[]> {
  const now = new Date();
  const pending = new Map<string, Promise<LegResult>>();
  return Promise.all(
    legs.map((leg, i) => {
      if (i >= MAX_LEGS_PER_DAY) return STRAIGHT_ONLY;
      if (leg.from.googlePlaceId === null || leg.to.googlePlaceId === null) {
        return STRAIGHT_ONLY;
      }
      const key = `${leg.from.id}>${leg.to.id}|${leg.timing.kind}|${leg.timing.time}`;
      let result = pending.get(key);
      if (!result) {
        result = resolveLeg(date, leg, regions, now);
        pending.set(key, result);
      }
      return result;
    }),
  );
}

// 국내 여행(#287 ③). 카카오 기능이 켜졌을 때만 카카오 대중교통을 묻는다(꺼져 있으면 처리방침 판 전이라 카카오로 보내지 않고
// 직선 거리만). 출발 시각 인자가 없는 API 라 같은 장소 쌍은 한 요청에 한 번 묻는다. 좌표가 없거나 호출이 실패하면 failed.
// 결과는 저장하지 않는다(브라우저의 day-route-store 가 같은 날을 다시 묻지 않는다).
async function resolveKakaoLegs(legs: DayLeg[]): Promise<LegResult[]> {
  if (!kakaoMapsEnabled()) return legs.map(() => STRAIGHT_ONLY);
  const asked = legs.slice(0, MAX_LEGS_PER_DAY);
  const pairs = new Map<string, { from: LatLng; to: LatLng }>();
  const keyOf = (leg: DayLeg): string | null => {
    const from = coordsOf(leg.from);
    const to = coordsOf(leg.to);
    if (!from || !to) return null;
    const key = `${from.lat},${from.lng}>${to.lat},${to.lng}`;
    pairs.set(key, { from, to });
    return key;
  };
  const keys = asked.map(keyOf);
  const answers = new Map<string, LegResult>();
  await mapWithLimit([...pairs], KAKAO_CONCURRENCY, async ([key, pair]) => {
    const res = await fetchKakaoTransit(pair.from, pair.to);
    answers.set(key, res.ok ? res.result : { kind: "failed" });
  });
  return legs.map((_, i) => {
    if (i >= MAX_LEGS_PER_DAY) return STRAIGHT_ONLY;
    const key = keys[i];
    return key === null
      ? { kind: "failed" }
      : (answers.get(key) ?? { kind: "failed" });
  });
}

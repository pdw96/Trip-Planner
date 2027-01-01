import type { getTripDetail } from "@/db/queries/trip-detail";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import type { ScheduleItem } from "@/db/schema";
import type { BudgetLine } from "@/lib/budget";
import { entryMode } from "@/lib/budget-wallets";
import {
  type DayRoute,
  daySignature,
  type RoutePlace,
  routesByDate,
  withBonePlaces,
} from "@/lib/day-route";
import { distanceMeters, formatDistance } from "@/lib/geo";
import { legDirectionsUrl } from "@/lib/leg-display";
import { displayTime, groupSchedule } from "@/lib/schedule";
import { isTripKind, type PlaceProvider, placeProvider } from "@/lib/trip-kind";
import { loadNaverRule } from "../trip-regions";
import { loadBudget } from "./budget-data";
import { calendar } from "./calendar";
import { lodgingFirst, type PlaceOption, toCategory } from "./map-types";
import type { DayTravel } from "./schedule-day-items";
import type {
  DateOption,
  PersonOption,
  RowBone,
  RowItem,
} from "./schedule-editor";

// 그날 동선 뼈대 → 일정표 이동 줄의 자리·서명(#37). 구간이 없으면 null.
// labels 는 여행의 모든 장소(응답 구간이 뼈대에 없던 장소를 담아도 출발지 문구를 붙이도록).
function dayTravel(
  date: string,
  route: DayRoute | undefined,
  labels: Record<string, string>,
  provider: PlaceProvider,
): DayTravel | null {
  if (!route || route.legs.length === 0) return null;
  return {
    date,
    signature: daySignature(route),
    labels,
    legs: route.legs.map((leg, i) => ({
      key: `${i}:${leg.fromItemId ?? "-"}>${leg.toItemId ?? "-"}`,
      fromItemId: leg.fromItemId,
      toItemId: leg.toItemId,
      fromLabel: leg.from.label,
      toLabel: leg.to.label,
      fromPlaceId: leg.from.id,
      toPlaceId: leg.to.id,
      distanceText: formatDistance(leg.straightMeters),
      directionsUrl: legDirectionsUrl(provider, leg.from, leg.to),
    })),
  };
}

// 여행 자세히 보기의 날짜별 일정표. 여행 기간의 모든 날을 보이고, 기간 밖으로 밀려난 일정은 맨 아래에 따로 모은다.
// 호출하는 쪽이 이미 getTripDetail 으로 이 사용자의 여행임을 확인했다. 일정 쿼리도 같은 접근 조건을 다시 건다.
export async function scheduleModel(
  {
    userId,
    trip,
    today,
  }: {
    userId: string;
    trip: Trip;
    today: string;
  },
  detail: NonNullable<Awaited<ReturnType<typeof getTripDetail>>>,
) {
  const {
    items,
    places: placeRows,
    bases: baseRows,
    people: tripPeople,
    itemPeople,
  } = detail;
  const budget = loadBudget(detail, userId);
  const kind = isTripKind(trip.kind) ? trip.kind : null;
  const provider = placeProvider(kind);
  const naverRule = await loadNaverRule(
    userId,
    trip.id,
    placeRows,
    kind,
    detail,
  );
  // 여행 사람 이름(이메일 없이 이름만, #15). 잔뼈 "같이 갈 사람" 칸은 나를 뺀 여행 사람 순서(주인 먼저).
  const nameOf = new Map(
    (tripPeople ?? []).map((person) => [person.userId, person.name]),
  );
  const companions: PersonOption[] = (tripPeople ?? [])
    .filter((person) => person.userId !== userId)
    .map((person) => ({ userId: person.userId, label: person.name }));
  // 잔뼈마다 더해진 사람(#104 §5.4). getTripDetail 은 내가 볼 수 있는 잔뼈의 행만 돌려준다.
  const peopleOf = new Map<string, string[]>();
  for (const row of itemPeople) {
    const list = peopleOf.get(row.itemId) ?? [];
    list.push(row.userId);
    peopleOf.set(row.itemId, list);
  }
  // 잔뼈 줄의 주인·사람 이름표(§5.10). 남의 잔뼈는 나가면 기록으로 옮겨지므로 주인은 지금 여행 사람이다.
  // 이름을 모르면(그 사이 나감) 사람은 빼고, 주인은 "나간 사람"으로 보인다.
  function boneOf(item: ScheduleItem): RowBone | null {
    if (item.forUserId === null) return null;
    const people = (peopleOf.get(item.id) ?? []).flatMap((id) => {
      const label = nameOf.get(id);
      return label === undefined ? [] : [{ userId: id, label }];
    });
    const mine = item.forUserId === userId;
    return {
      ownerId: item.forUserId,
      ownerLabel: mine ? "나" : (nameOf.get(item.forUserId) ?? "나간 사람"),
      people,
      mine,
    };
  }
  // 일정 양식의 장소 고르기(숙소 먼저)와 이어진 장소의 링크에 쓴다.
  const placeOptions: PlaceOption[] = lodgingFirst(
    placeRows.map((p) => ({
      id: p.id,
      label: p.label,
      category: toCategory(p.category),
      googlePlaceId: p.googlePlaceId,
      kakaoPlaceId: p.kakaoPlaceId,
    })),
  );
  const { days, outside } = groupSchedule(
    items,
    trip.startDate,
    trip.endDate,
    calendar(trip.startDate, trip.endDate),
  );
  // 날짜별 동선 뼈대. 지도 칸·loadDayRoute 와 같은 함수·같은 정렬(listScheduleItems)이다.
  const routePlaces = new Map<string, RoutePlace>(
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
  // 잔뼈의 장소는 item:<id> 열쇠의 정류장으로 더한다(§5.7). 지도 칸·loadDayRoute 와 같은 서명이 나와야 한다.
  const { rows: routeRows, places: bonePlaces } = withBonePlaces(items);
  for (const place of bonePlaces) routePlaces.set(place.id, place);
  const placeLabels = Object.fromEntries(
    [...routePlaces.values()].map((p) => [p.id, p.label]),
  );
  const routes = routesByDate(
    days.map(({ day }) => day.date),
    routeRows,
    baseRows,
    { startDate: trip.startDate, endDate: trip.endDate },
    routePlaces,
    distanceMeters,
  );
  const dayOptions: DateOption[] = days.map(({ day }) => ({
    value: day.date,
    label: day.label,
    dayNumber: day.dayNumber,
  }));

  const moneyOf = (line: BudgetLine | null) =>
    line ? { estimate: line.estimate, actual: line.actual } : null;

  function rowItem(item: ScheduleItem): RowItem {
    return {
      id: item.id,
      date: item.date,
      time: displayTime(item.time),
      title: item.title,
      place: item.place,
      placeId: item.placeId,
      placeGoogleId: item.forUserId === null ? null : item.placeGoogleId,
      placeKakaoId: item.forUserId === null ? null : item.placeKakaoId,
      memo: item.memo,
      done: item.done,
      bone: boneOf(item),
      money: {
        shared: moneyOf(budget?.bySchedule.get(item.id)?.shared ?? null),
        mine: moneyOf(budget?.bySchedule.get(item.id)?.mine ?? null),
      },
    };
  }

  return {
    placeOptions,
    companions,
    naverRule,
    record: trip.detachedAt !== null,
    canEdit: trip.canEdit,
    tripId: trip.id,
    today,
    dayOptions,
    budget: budget
      ? {
          currency: budget.config.currency,
          localCurrency: budget.config.localCurrency,
          mode: entryMode(budget.config.mode, companions.length > 0),
        }
      : null,
    days: days.map(({ day, items }) => ({
      day,
      items: items.map(rowItem),
      travel: items.length
        ? dayTravel(day.date, routes.get(day.date), placeLabels, provider)
        : null,
    })),
    outside: outside.map(({ date, label, items }) => ({
      date,
      label,
      items: items.map(rowItem),
    })),
  };
}

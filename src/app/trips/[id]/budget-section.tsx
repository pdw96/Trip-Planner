import { loadTripRegions } from "@/app/trips/trip-regions";
import { listTripPeople } from "@/db/queries/trip-members";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import { budgetStartValues, currencyInfo } from "@/lib/budget";
import { countryCurrency } from "@/lib/countries";
import { getEcbRate } from "@/lib/fx-api";
import { tripDays } from "@/lib/schedule";
import { BudgetArea } from "./budget-area";
import { loadBudget, toPanelBudget } from "./budget-data";

// 아래 예산 줄과 예산 시트의 데이터(#88·#97). 일정 칸과 같은 계산(쿼리가 cache 라 같은 결과).
// 호출하는 쪽이 이미 getTrip 으로 이 사용자의 여행임을 확인했다.
export async function BudgetSection({
  userId,
  trip,
  today,
}: {
  userId: string;
  trip: Trip;
  today: string;
}) {
  // 함께 가는 여행인지는 일정 칸(schedule-section)과 같이 여행 사람으로 본다(cache 라 쿼리는 한 번).
  const [loaded, people] = await Promise.all([
    loadBudget(userId, trip),
    listTripPeople(userId, trip.id),
  ]);
  const together = (people ?? []).some((person) => person.userId !== userId);
  const budget = toPanelBudget(loaded, trip, together);
  // 예산이 없으면 처음 값(#100). 기준환율은 기다리지 않고 Promise 로 넘겨, 설정 양식을 열 때만 기다린다
  // (Frankfurter 가 느리거나 멈춰도 예산 줄이 늦게 뜨지 않게). 예산을 처음 정하지 못하는 보기만·기록(!canEdit)은 받지 않는다.
  // 현지 통화는 여행 일정 장소의 주 나라로 정한다(#134). 로더는 캐시라 같은 요청의 다른 칸과 쿼리를 나눈다.
  let startValues: ReturnType<typeof startValuesFor> | null = null;
  if (!budget && trip.canEdit) {
    // 국내 여행(#287)은 장소가 없어도 한국(원화)이다.
    const main =
      trip.kind === "domestic"
        ? "KR"
        : (await loadTripRegions(userId, trip.id)).mainCountryCode;
    startValues = startValuesFor(main, today);
  }
  const todayInTrip = today >= trip.startDate && today <= trip.endDate;
  return (
    <BudgetArea
      tripId={trip.id}
      budget={budget}
      isOwner={trip.userId === userId}
      startValues={startValues}
      days={tripDays(trip.startDate, trip.endDate)}
      today={todayInTrip ? today : null}
      mineOnly={!trip.canEdit}
      record={trip.detachedAt !== null}
    />
  );
}

// 처음 값: 현지 통화와 예정 환율(ECB). 환율은 기다리지 않고 Promise 로 넘긴다.
function startValuesFor(mainCountryCode: string | null, today: string) {
  const local = mainCountryCode ? countryCurrency(mainCountryCode) : null;
  return (
    local && local !== "KRW" && currencyInfo(local)?.ecb
      ? getEcbRate(today, local, "KRW")
      : Promise.resolve(null)
  ).then((rate) => budgetStartValues(local, rate?.rate ?? null));
}

// 통계 주소(GET /api/internal/stats, #139 설계 §5.2)의 순수한 SQL 결과 가공. 열쇠·날짜는 stats-guard.ts(위험 경로).
// 집계는 src/db/queries/stats.ts 의 SQL 안에서 끝나고, 여기서는 지역 ID 를 이름으로 바꾸고 비율을 낸다.
// 응답에는 개수·비율·분포만 있다(사람·여행 id, 자유 입력 칸, 좌표, 이메일, 금액 없음).

type Count<K extends string> = Record<K, number>;

export type StatsTotalsRaw = Count<
  | "users"
  | "trips"
  | "records"
  | "places"
  | "scheduleItems"
  | "budgetItems"
  | "members"
>;

export type FeatureKey =
  | "members"
  | "inviteLink"
  | "budget"
  | "personalBudget"
  | "privateSchedule"
  | "expenses"
  | "lodging";

export type StatsRaw = {
  totals: StatsTotalsRaw;
  weeklySignups: { week: string; users: number }[];
  activeUsers: { last7Days: number };
  featureUsage: Count<FeatureKey>;
  tripLength: { days: string; trips: number }[];
  tripCountries: { countryPlaceId: string | null; trips: number }[];
  placeRegions: {
    countryPlaceId: string | null;
    regionPlaceId: string | null;
    places: number;
  }[];
  placeCategories: { category: string; places: number }[];
  budgetSetup: { mode: string; currency: string; trips: number }[];
  funnel: {
    month: string;
    signedUp: number;
    createdTrip: number;
    addedPlace: number;
    addedMember: number;
  }[];
};

// 만료 세션 정리 기록(#194 설계 §5.4). src/db/queries/purge.ts 의 loadPurgeSummary 가 만든다.
export type PurgeSummary = {
  lastRunAt: string | null;
  daily: {
    date: string;
    runs: number;
    sessionsDeleted: number;
    verificationsDeleted: number;
    sessionsCleared: number;
  }[];
};

export type StatsResponse = Omit<
  StatsRaw,
  "totals" | "featureUsage" | "placeRegions" | "tripCountries"
> & {
  tripCountries: { country: string | null; trips: number }[];
  asOfDate: string;
  totals: StatsTotalsRaw & {
    avgTripsPerUser: number | null;
    avgPlacesPerTrip: number | null;
  };
  featureUsage: Record<FeatureKey, { trips: number; share: number | null }>;
  placeRegions: { region: string; places: number }[];
};

export const EMPTY_REGION = "지역 비어 있음";

const ratio = (part: number, whole: number) =>
  whole === 0 ? null : part / whole;

export function shapeStats(
  raw: StatsRaw,
  region: (ids: {
    countryPlaceId: string | null;
    regionPlaceId: string | null;
    cityPlaceId: null;
  }) => { countryCode: string | null; label: string },
  asOfDate: string,
): StatsResponse {
  const regions = new Map<string, number>();
  for (const row of raw.placeRegions) {
    const label =
      row.countryPlaceId === null && row.regionPlaceId === null
        ? EMPTY_REGION
        : region({
            countryPlaceId: row.countryPlaceId,
            regionPlaceId: row.regionPlaceId,
            cityPlaceId: null,
          }).label;
    regions.set(label, (regions.get(label) ?? 0) + row.places);
  }

  // 나라 코드로 합친다(같은 코드의 여러 장소 ID, 코드를 모르는 것은 null 로).
  const countries = new Map<string | null, number>();
  for (const row of raw.tripCountries) {
    const code =
      row.countryPlaceId === null
        ? null
        : region({
            countryPlaceId: row.countryPlaceId,
            regionPlaceId: null,
            cityPlaceId: null,
          }).countryCode;
    countries.set(code, (countries.get(code) ?? 0) + row.trips);
  }

  const featureUsage = Object.fromEntries(
    Object.entries(raw.featureUsage).map(([key, trips]) => [
      key,
      { trips, share: ratio(trips, raw.totals.trips) },
    ]),
  ) as StatsResponse["featureUsage"];

  return {
    asOfDate,
    totals: {
      ...raw.totals,
      avgTripsPerUser: ratio(raw.totals.trips, raw.totals.users),
      avgPlacesPerTrip: ratio(raw.totals.places, raw.totals.trips),
    },
    weeklySignups: raw.weeklySignups,
    // 30일 숫자는 뺐다(#194: 끝난 세션을 지우면 사실상 7일 남짓이 된다). 옛 캐시 값이 섞여도 7일만 내보낸다.
    activeUsers: { last7Days: raw.activeUsers.last7Days },
    featureUsage,
    tripLength: raw.tripLength,
    tripCountries: [...countries]
      .map(([country, trips]) => ({ country, trips }))
      .sort(
        (a, b) =>
          b.trips - a.trips ||
          (a.country === null ? 1 : b.country === null ? -1 : 0) ||
          (a.country ?? "").localeCompare(b.country ?? ""),
      ),
    placeRegions: [...regions]
      .map(([name, places]) => ({ region: name, places }))
      .sort((a, b) => b.places - a.places || a.region.localeCompare(b.region)),
    placeCategories: raw.placeCategories,
    budgetSetup: raw.budgetSetup,
    funnel: raw.funnel,
  };
}

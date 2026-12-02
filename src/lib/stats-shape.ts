import { createHash, timingSafeEqual } from "node:crypto";

// 통계 주소(GET /api/internal/stats, #139 설계 §5.2)의 순수한 부분: 날짜, 열쇠 비교, SQL 결과 가공.
// 집계는 src/db/queries/stats.ts 의 SQL 안에서 끝나고, 여기서는 지역 ID 를 이름으로 바꾸고 비율을 낸다.
// 응답에는 개수·비율·분포만 있다(사람·여행 id, 자유 입력 칸, 좌표, 이메일, 금액 없음).

export function kstDate(now: Date): string {
  // en-CA 는 YYYY-MM-DD 모양이다.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const sha256 = (value: string) => createHash("sha256").update(value).digest();

// 길이가 달라도 시간이 새지 않도록 해시끼리 비교한다. 열쇠가 설정되지 않은 배포에서는 늘 false.
export function keyMatches(
  given: string | null,
  expected: string | undefined,
): boolean {
  if (!expected || !given) return false;
  return timingSafeEqual(sha256(given), sha256(expected));
}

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
  activeUsers: { last7Days: number; last30Days: number };
  featureUsage: Count<FeatureKey>;
  tripLength: { days: string; trips: number }[];
  tripCountries: { country: string | null; trips: number }[];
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

export type StatsResponse = Omit<
  StatsRaw,
  "totals" | "featureUsage" | "placeRegions"
> & {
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
  labelRegion: (ids: {
    countryPlaceId: string | null;
    regionPlaceId: string | null;
    cityPlaceId: null;
  }) => string,
  asOfDate: string,
): StatsResponse {
  const regions = new Map<string, number>();
  for (const row of raw.placeRegions) {
    const region =
      row.countryPlaceId === null && row.regionPlaceId === null
        ? EMPTY_REGION
        : labelRegion({
            countryPlaceId: row.countryPlaceId,
            regionPlaceId: row.regionPlaceId,
            cityPlaceId: null,
          });
    regions.set(region, (regions.get(region) ?? 0) + row.places);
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
    activeUsers: raw.activeUsers,
    featureUsage,
    tripLength: raw.tripLength,
    tripCountries: raw.tripCountries,
    placeRegions: [...regions]
      .map(([region, places]) => ({ region, places }))
      .sort((a, b) => b.places - a.places || a.region.localeCompare(b.region)),
    placeCategories: raw.placeCategories,
    budgetSetup: raw.budgetSetup,
    funnel: raw.funnel,
  };
}

import "server-only";
import { listSpentRows } from "@/db/queries/budget";
import { countSharedOnce, type Spent, spentByTrip } from "@/lib/budget";
import { splitByOwner } from "@/lib/budget-wallets";
import { logServerError } from "@/lib/server-error";
import type { ListedTrip } from "../trip-lists";

// 다녀온 여행의 내 돈·모임 돈(#127). 추억의 칸과 /mine/spent 가 같이 쓴다. 실제 지출이 없는 여행은 담지 않는다.
// byTrip 은 여행 줄에, forTotals 는 합계에 쓴다(같은 여행의 원래 여행과 기록이 함께 있으면 모임 돈을 한 번만 센 값).
export async function loadSpent(
  userId: string,
  trips: readonly ListedTrip[],
): Promise<{
  byTrip: Map<string, Spent>;
  forTotals: Map<string, Spent>;
  skippedCopies: boolean;
}> {
  const rows = await listSpentRows(
    userId,
    trips.map((trip) => trip.id),
  );
  // 남의 내 돈은 쿼리가 이미 거른다. 여기 오면 이상 상황이라 버리고 알린다(여행 화면의 budget-data.ts 와 같다).
  const { shared, mine, dropped } = splitByOwner(rows, userId);
  if (dropped > 0) logServerError("[budget-visibility]", { dropped });
  const toRow = (isMine: boolean) => (row: (typeof rows)[number]) => ({
    tripId: row.tripId,
    currency: row.budgetCurrency,
    mine: isMine,
    actual: row.actual,
  });
  const byTrip = spentByTrip(
    [...shared.map(toRow(false)), ...mine.map(toRow(true))],
    new Set(trips.filter(isSolo).map((trip) => trip.id)),
  );
  const totals = countSharedOnce(trips, byTrip);
  return { byTrip, forTotals: totals.spent, skippedCopies: totals.skipped };
}

// 혼자 간 여행. 떼어 낸 기록은 함께한 사람이 탈퇴해 비어 있어도 함께 간 여행이다.
export function isSolo(trip: ListedTrip): boolean {
  return trip.people.length === 0 && trip.detachedAt === null;
}

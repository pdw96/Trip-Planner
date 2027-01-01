import { getTripDetail } from "@/db/queries/trip-detail";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import { BudgetArea } from "./budget-area";
import { budgetModel } from "./budget-model";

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
  const detail = await getTripDetail(userId, trip.id);
  if (!detail) return null;
  return <BudgetArea {...(await budgetModel(userId, detail, today))} />;
}

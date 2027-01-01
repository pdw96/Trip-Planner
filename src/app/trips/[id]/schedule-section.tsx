import { getTripDetail } from "@/db/queries/trip-detail";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import { scheduleModel } from "./schedule-model";
import { ScheduleView } from "./schedule-view";

export async function ScheduleSection(props: {
  userId: string;
  trip: Trip;
  today: string;
}) {
  const detail = await getTripDetail(props.userId, props.trip.id);
  if (!detail) return null;
  return <ScheduleView {...(await scheduleModel(props, detail))} />;
}

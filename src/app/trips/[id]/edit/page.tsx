import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getTrip } from "@/db/queries/trips";
import { calendarRange, yearsInRange } from "@/lib/calendar";
import { getHolidays } from "@/lib/holidays-api";
import { getCurrentUser } from "@/lib/session";
import { todayInSeoul } from "@/lib/trip-dates";
import { isTripKind, TRIP_KIND_LABELS } from "@/lib/trip-kind";
import { updateTripAction } from "../../actions";
import { TripForm } from "../../trip-form";

export default function EditTripPage({
  params,
}: PageProps<"/trips/[id]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold">여행 고치기</h1>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <EditTripForm params={params} />
      </Suspense>
    </main>
  );
}

async function EditTripForm({
  params,
}: {
  params: PageProps<"/trips/[id]/edit">["params"];
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const { id } = await params;
  const trip = await getTrip(user.id, id);
  // 떼어 낸 기록(#103)의 여행 정보는 사본이라, 보기만인 사람(#104)은 권한이 없어 고치지 않는다
  // (기록이면 canEdit 도 false. 쓰기도 서버가 막는다).
  if (!trip?.canEdit) notFound();

  const today = todayInSeoul();
  const range = calendarRange(today, trip.startDate, trip.endDate);

  return (
    <TripForm
      today={today}
      range={range}
      holidays={getHolidays(yearsInRange(range))}
      action={updateTripAction.bind(null, trip.id)}
      initialValues={{
        title: trip.title,
        startDate: trip.startDate,
        endDate: trip.endDate,
        notes: trip.notes ?? "",
      }}
      submitLabel="저장"
      cancelHref={`/trips/${trip.id}`}
      kindChoice={false}
      kindLabel={
        isTripKind(trip.kind) ? TRIP_KIND_LABELS[trip.kind] : undefined
      }
    />
  );
}

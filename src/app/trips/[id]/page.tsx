import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getTripDetail } from "@/db/queries/trip-detail";
import { listRecordCompanions } from "@/db/queries/trip-records";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { getCurrentUser } from "@/lib/session";
import { todayInSeoul } from "@/lib/trip-dates";
import { detailRegions } from "../trip-regions";
import { BudgetSection } from "./budget-section";
import { MapSection } from "./map-section";
import { MembersSection } from "./members-section";
import { viewScope } from "./saved-data";
import { ScheduleSection } from "./schedule-section";
import { TripFrame } from "./trip-frame";

export default function TripPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <TripDetail params={params} />
      </Suspense>
    </main>
  );
}

async function TripDetail({
  params,
}: {
  params: PageProps<"/trips/[id]">["params"];
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const { id } = await params;
  const detail = await getTripDetail(user.id, id);
  if (!detail) notFound();
  const { trip } = detail;
  const today = todayInSeoul();

  const record = trip.detachedAt !== null;
  const companions = record ? await listRecordCompanions(user.id, trip.id) : [];

  return (
    <TripFrame
      trip={trip}
      today={today}
      companions={companions}
      region={detailRegions(detail).full}
      kakaoSearch={kakaoMapsEnabled()}
      scope={viewScope(user.id, detail)}
      revision={randomUUID()}
      members={
        <Suspense fallback={null}>
          <MembersSection userId={user.id} trip={trip} />
        </Suspense>
      }
      map={
        <Suspense
          fallback={<p className="text-sm text-sub">지도를 불러오는 중…</p>}
        >
          <MapSection userId={user.id} trip={trip} />
        </Suspense>
      }
      schedule={<ScheduleSection userId={user.id} trip={trip} today={today} />}
      budget={
        <Suspense fallback={null}>
          <BudgetSection userId={user.id} trip={trip} today={today} />
        </Suspense>
      }
    />
  );
}

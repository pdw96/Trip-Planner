import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/app/ui/styles";
import type { TripWithAccess } from "@/db/queries/trips";
import { createCalendar } from "@/lib/shared-calendar";
import { formatLongRange, stayLength } from "@/lib/trip-dates";
import { isTripKind, placeProvider, TRIP_KIND_LABELS } from "@/lib/trip-kind";
import { companionsLine, recordNotice } from "@/lib/trip-records";
import { DeleteTripButton } from "../delete-trip-button";
import { BackLink } from "./back-link";

import { DayRouteProvider } from "./day-route-store";
import { PlaceProviderScope } from "./place-provider";
import { RoleChangeNotice } from "./role-change-notice";
import { SavedView } from "./saved-view";
import { SelectedDayProvider } from "./selected-day";
import { TripDayBar } from "./trip-day-bar";

const calendar = createCalendar();
export function TripFrame({
  trip,
  today,
  companions,
  region,
  members,
  kakaoSearch,
  map,
  scope,
  revision,
  schedule,
  budget,
}: {
  trip: Pick<
    TripWithAccess,
    | "id"
    | "kind"
    | "title"
    | "notes"
    | "startDate"
    | "endDate"
    | "detachedAt"
    | "isOwner"
    | "canEdit"
  >;
  today: string;
  companions: { name: string; wasOwner: boolean }[];
  region: string;
  members: ReactNode;
  kakaoSearch: boolean;
  map: ReactNode;
  scope: string;
  revision: string;
  schedule: ReactNode;
  budget: ReactNode;
}) {
  const todayInTrip = today >= trip.startDate && today <= trip.endDate;
  const record = trip.detachedAt !== null;
  const viewerOnly = !trip.isOwner && !trip.canEdit && !record;
  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackLink />
          <div className="flex gap-2">
            {trip.canEdit && (
              <Link
                prefetch={false}
                href={`/trips/${trip.id}/edit`}
                className={buttonClass("secondary", "small")}
              >
                고치기
              </Link>
            )}
            {trip.isOwner && (
              <DeleteTripButton tripId={trip.id} record={record} />
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold break-words">{trip.title}</h1>
          {isTripKind(trip.kind) && (
            <p className="text-xs text-sub">{TRIP_KIND_LABELS[trip.kind]}</p>
          )}
          <p className="text-sub break-words">
            {region} ·{formatLongRange(trip.startDate, trip.endDate)} ·{" "}
            {stayLength(trip.startDate, trip.endDate)}
          </p>
        </div>
        {trip.detachedAt !== null && (
          <RecordBanner
            detachedAt={trip.detachedAt}
            ownerName={
              companions.find((person) => person.wasOwner)?.name ?? null
            }
            names={companions.map((person) => person.name)}
          />
        )}
        {/* 화면을 연 사이 고치기 → 보기만으로 바뀌면 알린다(#279). 주인·기록은 권한이 바뀌지 않는다. */}
        {!trip.isOwner && !record && (
          <RoleChangeNotice key={trip.id} canEdit={trip.canEdit} />
        )}
        {viewerOnly && (
          <p className="rounded-[14px] bg-warn-surface px-4 py-3 text-sm break-words">
            보기만 할 수 있는 여행이에요. 내 일정과 내 돈은 적을 수 있어요.
          </p>
        )}
        {trip.notes && (
          <p className="whitespace-pre-wrap break-words rounded-[14px] bg-surface px-4 py-3">
            {trip.notes}
          </p>
        )}
        {!record && members}
      </header>
      {/* 장소 공급자(#287): 국내 여행은 카카오, 그 밖은 Google. 지도 칸·일정 칸의 검색칸·장소 줄이 읽는다.
          카카오 기능이 꺼졌으면(kakaoSearch) 국내 여행은 검색칸 없이 장소·일정·카카오맵 링크만 보인다. */}
      <PlaceProviderScope
        provider={placeProvider(isTripKind(trip.kind) ? trip.kind : null)}
        tripId={trip.id}
        kakaoSearch={kakaoSearch}
        googleKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY || null}
      >
        {/* 지도 N일차 탭과 일정표(#37)가 구간 이동 정보를 함께 쓴다. */}
        <DayRouteProvider key={trip.id} tripId={trip.id}>
          {/* 날짜 줄·지도·일정·예산이 같은 고른 날을 읽는다(#53 §5.4.1). 처음 값: 여행 중이면 오늘. */}
          <SelectedDayProvider
            startDate={trip.startDate}
            endDate={trip.endDate}
            initial={todayInTrip ? today : "all"}
            today={today}
          >
            <TripDayBar
              title={trip.title}
              days={calendar(trip.startDate, trip.endDate).map(
                ({ date, dayNumber }) => ({ date, dayNumber }),
              )}
            />
            {/* 지도는 좌표 30일 갱신으로 Google 을 부를 수 있어 따로 기다린다(머리·일정이 먼저 보이게). */}
            {map}
            <SavedView tripId={trip.id} scope={scope} revision={revision}>
              {schedule}
              {/* 아래 예산 줄과 예산 시트(#97). article 마지막이라 줄이 끝까지 내리면 제자리에 놓인다. */}
              {budget}
            </SavedView>
          </SelectedDayProvider>
        </DayRouteProvider>
      </PlaceProviderScope>
    </article>
  );
}

// 떼어 낸 기록(#103)의 안내 띠와 함께한 사람 줄. 주인이 탈퇴했으면 "함께한 여행에서".
function RecordBanner({
  detachedAt,
  ownerName,
  names,
}: {
  detachedAt: Date;
  ownerName: string | null;
  names: string[];
}) {
  const line = companionsLine(names);
  return (
    <div className="flex flex-col gap-2">
      <p className="rounded-[14px] bg-warn-surface px-4 py-3 text-sm break-words">
        <strong className="font-semibold">떼어 낸 기록</strong> ·{" "}
        {recordNotice(ownerName, detachedAt)}
      </p>
      {line && <p className="text-sm text-sub break-words">{line}</p>}
    </div>
  );
}

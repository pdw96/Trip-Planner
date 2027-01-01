"use client";
import { useState } from "react";
import type { TripPerson } from "@/db/queries/trip-members";
import { InviteLinkPanel } from "./invite-link-panel";
import {
  LeaveTripButton,
  MemberRoleToggle,
  RemoveMemberButton,
  TransferOwnerButton,
} from "./member-buttons";

// 함께하는 사람 칸(#15 설계 §5.4). 이름·사진만 보인다.
const MAX_FACES = 5;

// 서버 액션 응답에는 사람별 마크업 대신 목록 한 벌만 담는다.
// 처음 펼친 뒤에는 접어도 편집 상태를 유지한다.
export function MemberList({
  people,
  userId,
  trip,
  inviteCreatedAt,
}: {
  people: TripPerson[];
  userId: string;
  trip: { id: string; isOwner: boolean };
  inviteCreatedAt: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = people.slice(0, MAX_FACES);
  const solo = people.length === 1;

  // 기본은 사진 겹침 + 이름들 한 줄로 접는다(#53 설계 §5.4 3). 클라이언트 JS 없이 <details> 로 연다.
  // 펼친 상태는 서버가 다시 그려도(링크 만들기 등) 브라우저가 유지한다.
  return (
    <section aria-labelledby="members-heading">
      <h2 id="members-heading" className="sr-only">
        함께하는 사람
      </h2>
      <details
        className="group"
        ref={(node) => {
          if (node?.open && !expanded) setExpanded(true);
        }}
        onToggle={(e) => {
          if (e.currentTarget.open) setExpanded(true);
        }}
      >
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 rounded-[10px] [&::-webkit-details-marker]:hidden">
          <span className="flex shrink-0 -space-x-2">
            {shown.map((person) => (
              <Avatar
                key={person.userId}
                name={person.name}
                image={person.image}
                ringed
              />
            ))}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">
            {people.map((person) => person.name).join(", ")}
            {solo && trip.isOwner && (
              <span className="text-sub"> · 함께할 사람 초대</span>
            )}
          </span>
          <span
            aria-hidden
            className="shrink-0 text-sub transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          {expanded ? (
            <ul className="flex flex-col gap-2">
              {people.map((person) => {
                const isMe = person.userId === userId;
                return (
                  <li
                    key={person.userId}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1"
                  >
                    <Avatar name={person.name} image={person.image} />
                    <span className="flex min-w-0 flex-1 flex-col items-start">
                      <span className="max-w-full break-words">
                        {person.name}
                        {person.isOwner && (
                          <span className="text-sm text-sub"> · 주인</span>
                        )}
                        {isMe && (
                          <span className="text-sm text-sub"> (나)</span>
                        )}
                        {/* 주인 아닌 사람에게는 보기만인 사람만 표시한다(고치기는 지금 모습 그대로라 표시 없음, #104). */}
                        {!trip.isOwner && person.role === "viewer" && (
                          <span className="text-sm text-sub"> · 보기만</span>
                        )}
                      </span>
                      {/* 주인의 사람별 동작은 이름 아래 한 줄에(390px 에서 권한 고르기와 한 줄에 다 들어가지 않는다).
                        권한은 transferTripOwnership·removeMember 의 주인 조건이 막는다. */}
                      {trip.isOwner && !person.isOwner && (
                        <span className="flex flex-wrap items-start gap-x-3">
                          <TransferOwnerButton
                            tripId={trip.id}
                            memberUserId={person.userId}
                            name={person.name}
                          />
                          <RemoveMemberButton
                            tripId={trip.id}
                            memberUserId={person.userId}
                            name={person.name}
                          />
                        </span>
                      )}
                    </span>
                    {/* 주인은 사람마다 권한을 바로 고른다(#104). 권한은 setMemberRole 의 주인 조건이 막는다. */}
                    {trip.isOwner && person.role !== "owner" && (
                      <MemberRoleToggle
                        tripId={trip.id}
                        memberUserId={person.userId}
                        name={person.name}
                        role={person.role}
                      />
                    )}
                    {!trip.isOwner && isMe && (
                      <LeaveTripButton tripId={trip.id} />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="whitespace-pre-line break-words">
              {people
                .map(
                  (p) =>
                    p.name +
                    (p.isOwner
                      ? " · 주인"
                      : p.role === "viewer"
                        ? " · 보기만"
                        : "") +
                    (p.userId === userId ? " (나)" : ""),
                )
                .join("\n")}
            </p>
          )}
          {trip.isOwner && (
            <InviteLinkPanel tripId={trip.id} createdAt={inviteCreatedAt} />
          )}
        </div>
      </details>
    </section>
  );
}

function Avatar({
  name,
  image,
  ringed = false,
}: {
  name: string;
  image: string | null;
  // 겹친 사진 사이를 바탕색 고리로 가른다.
  ringed?: boolean;
}) {
  const ring = ringed ? "ring-2 ring-background" : "";
  if (image) {
    return (
      // Google 사진 주소는 바뀔 수 있어 next/image 최적화를 거치지 않는다.
      // biome-ignore lint/performance/noImgElement: 외부 프로필 사진
      <img
        src={image}
        alt=""
        width={32}
        height={32}
        referrerPolicy="no-referrer"
        className={`size-8 shrink-0 rounded-full ${ring}`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-sm ${ring}`}
    >
      {name.slice(0, 1)}
    </span>
  );
}

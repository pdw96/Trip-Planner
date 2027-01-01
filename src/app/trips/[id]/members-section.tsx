import { getTripDetail } from "@/db/queries/trip-detail";
import type { TripWithAccess } from "@/db/queries/trips";
import { MemberList } from "./member-list";
// 호출하는 쪽이 이미 getTripDetail 으로 접근을 확인했다. 쿼리들도 같은 접근 조건을 다시 건다.
export async function MembersSection({
  userId,
  trip,
}: {
  userId: string;
  trip: TripWithAccess;
}) {
  const detail = await getTripDetail(userId, trip.id);
  if (!detail) return null;
  const { people, inviteCreatedAt } = detail;

  return (
    <MemberList
      key={trip.id}
      userId={userId}
      trip={{ id: trip.id, isOwner: trip.isOwner }}
      people={people}
      inviteCreatedAt={inviteCreatedAt?.toISOString() ?? null}
    />
  );
}

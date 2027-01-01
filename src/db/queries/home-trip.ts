import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { trips, user } from "@/db/schema";
import { lazyProxy } from "@/lib/lazy-proxy";
import { listedTrips } from "./trips";

// groupTrips의 next 순서. 후보가 없으면 과거 여행을 우선해 빈 화면의 링크만 결정한다.
// 전체 목록의 장소·기록 동행인을 불러오지 않는다. 주인 → 참여 순으로 본인을 뺀 이름만 읽는다.
function nextQuery(uid: Parameters<typeof listedTrips>[0]) {
  const today = sql.placeholder("today");
  const priority = sql<number>`CASE
    WHEN ${trips.endDate} < ${today} THEN 1
    WHEN ${trips.detachedAt} IS NULL THEN 0 ELSE 2 END`;
  return db
    .select({
      id: trips.id,
      title: trips.title,
      hasPlaces:
        sql<boolean>`EXISTS (SELECT 1 FROM places p WHERE p.trip_id = trips.id)`.as(
          "has_places",
        ),
      startDate: trips.startDate,
      endDate: trips.endDate,
      priority: priority.as("priority"),
      isOwner: sql<boolean>`${trips.userId} = ${uid}`.as("is_owner"),
      ownerName: user.name,
      members: sql<string[]>`CASE WHEN ${priority} = 0 THEN ARRAY(
      SELECT u.name FROM trip_members m
      JOIN LATERAL (SELECT id,name FROM "user" WHERE id = m.user_id LIMIT 1) u ON true
      WHERE m.trip_id = trips.id AND m.user_id <> ${uid} AND m.user_id <> trips.user_id
      ORDER BY m.joined_at, u.name, u.id
    ) ELSE ARRAY[]::text[] END`.as("members"),
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.userId))
    .where(listedTrips(uid))
    .orderBy(
      priority,
      trips.startDate,
      trips.endDate,
      trips.createdAt,
      trips.id,
    )
    .limit(1);
}
const home = lazyProxy(() =>
  nextQuery(sql.placeholder("userId")).prepare("home_trip_v4"),
);

export async function getHomeTrip(userId: string, today: string) {
  const [row] = await home.execute({ userId, today });
  return projectHome(row);
}
function projectHome(
  row: Awaited<ReturnType<typeof home.execute>>[number] | undefined,
) {
  if (row?.priority !== 0)
    return { next: null, none: !row, hasMemories: row?.priority === 1 };
  const { members, ...trip } = row;
  const people = trip.isOwner ? members : [trip.ownerName, ...members];
  return { next: { ...trip, people }, none: false, hasMemories: false };
}

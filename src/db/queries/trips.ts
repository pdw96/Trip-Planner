import "server-only";
import {
  and,
  eq,
  exists,
  getTableColumns,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  type Trip,
  tripMembers,
  tripRecordCompanions,
  trips,
  user,
} from "@/db/schema";
import { isUuid } from "@/lib/ids";
import type { TripInput } from "@/lib/trip-input";
import { detachMembersCtes } from "./trip-records";

// 이 사용자가 볼 수 있는 여행의 조건: 주인이거나 함께하는 사람(#15, 권한과 상관없이). 여행·일정·장소·기준점·예산의 모든 쿼리가 이것을 거친다.
// 모두의 것을 쓰는 쿼리는 이것 대신 editableTrips(고치기만, #104)를 건다.
// trips 를 별칭 없이 FROM 에 둔 쿼리 안에서만 쓴다(하위 쿼리가 바깥 trips.id 를 가리킨다).
export function accessibleTrips(userId: string): SQL {
  return or(
    eq(trips.userId, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(tripMembers)
        .where(
          and(eq(tripMembers.tripId, trips.id), eq(tripMembers.userId, userId)),
        ),
    ),
  ) as SQL;
}

// 모두의 것을 고칠 수 있는 여행: 기록(detached_at, #103)이 아니고, 주인이거나 고치기(editor)인 함께하는 사람(#104).
// 보기만(viewer)인 사람은 accessibleTrips 로 보기만 하고 여기에는 들지 않는다. 기록은 주인에게도 읽기 전용이다.
// accessibleTrips 와 같은 제약: trips 를 별칭 없이 FROM 에 둔 쿼리에서만 쓴다.
// getTrip 의 canEdit 도 이 조각을 그대로 고른다(화면 버튼과 쓰기 조건이 어긋나지 않게).
export function editableTrips(userId: string): SQL {
  return and(
    isNull(trips.detachedAt),
    or(
      eq(trips.userId, userId),
      exists(
        db
          .select({ one: sql`1` })
          .from(tripMembers)
          .where(
            and(
              eq(tripMembers.tripId, trips.id),
              eq(tripMembers.userId, userId),
              eq(tripMembers.role, "editor"),
            ),
          ),
      ),
    ),
  ) as SQL;
}

// 이 id 가 떼어 낸 기록인지(하위 쿼리라 어느 쿼리에서나 쓴다). 일정·장소 등 쓰기 쿼리가 기록을 거르는 데 쓴다.
export function isRecordTripSql(tripId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM trips r WHERE r.id = ${tripId}::uuid AND r.detached_at IS NOT NULL)`;
}

// 이 사람이 이 여행에서 모두의 것을 쓸 수 있는 자리인지(#104): 주인이거나 고치기(editor)인 함께하는 사람.
// editableTrips 의 "주인 OR 고치기" 와 같은 허용 목록이지만, 바깥 trips 행이 아니라 tripId 매개변수에 묶인 하위 쿼리라
// 어느 쿼리에서나 쓴다. 기록인지는 보지 않는다(부르는 쪽이 isRecordTripSql 과 함께 쓴다).
// tripId 는 isUuid 를 거친 값이어야 한다(::uuid 변환이 틀린 형식에 오류를 낸다).
export function ownerOrEditorSql(userId: string, tripId: string): SQL {
  return sql`(EXISTS (SELECT 1 FROM trips o WHERE o.id = ${tripId}::uuid AND o.user_id = ${userId}::text)
    OR EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = ${tripId}::uuid AND m.user_id = ${userId}::text AND m.role = 'editor'))`;
}

// 이 사람이 이 여행에서 모두의 것을 쓸 수 없음 — 내 몫만 쓴다(#104). 기록(#103)이거나, 주인도 고치기도 아님(= 보기만).
// isRecordTripSql 과 달리 userId 에 달린 조건이다: 같은 여행이라도 사람마다 값이 다르다.
// 내 몫 쓰기 조건(이 값이 참이면 "그 행이 내 것"일 때만)이 기록과 보기만을 한 갈래로 다루려고 묶는다.
// 'viewer' 를 골라 막지 않고 "주인 OR 고치기" 를 허용 목록으로 둔다(editableTrips 와 같은 쪽으로, 모르는 권한 값은 내 몫만).
export function sharedReadOnlySql(userId: string, tripId: string): SQL {
  return sql`(${isRecordTripSql(tripId)} OR NOT ${ownerOrEditorSql(userId, tripId)})`;
}

// 주인만 하는 일(여행 삭제, 초대 링크, 내보내기, 권한 바꾸기)의 조건.
export function ownedTrips(userId: string): SQL {
  return eq(trips.userId, userId);
}

// 여행 객체에는 초대 링크 해시를 싣지 않는다(초대 쿼리만 다룬다, #15).
const {
  inviteTokenHash: _inviteTokenHash,
  inviteTokenCreatedAt: _inviteTokenCreatedAt,
  ...tripColumns
} = getTableColumns(trips);

export type TripRow = Omit<Trip, "inviteTokenHash" | "inviteTokenCreatedAt">;

function isOwnerColumn(userId: string) {
  return sql<boolean>`${trips.userId} = ${userId}`;
}

export type TripListItem = TripRow & {
  isOwner: boolean;
  // 함께하는 사람(멤버)이 한 명이라도 있는 여행인지. 탭 화면(#122)이 함께 탭과 내 여행을 가른다.
  hasMembers: boolean;
  ownerName: string;
  // 기록이면 그 여행의 주인(was_owner)이었던 사람의 이름, 아니면 null.
  recordOwnerName: string | null;
};

// 내 여행과 공유받은 여행. 공유받은 여행 카드에 주인 이름을 보인다(이메일은 고르지 않는다).
export async function listTrips(userId: string): Promise<TripListItem[]> {
  const recordOwner = alias(user, "record_owner");
  return db
    .select({
      ...tripColumns,
      isOwner: isOwnerColumn(userId),
      hasMembers: sql<boolean>`EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = ${trips.id})`,
      ownerName: user.name,
      recordOwnerName: recordOwner.name,
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.userId))
    .leftJoin(
      tripRecordCompanions,
      and(
        eq(tripRecordCompanions.tripId, trips.id),
        eq(tripRecordCompanions.wasOwner, true),
      ),
    )
    .leftJoin(recordOwner, eq(recordOwner.id, tripRecordCompanions.userId))
    .where(accessibleTrips(userId));
}

export type TripWithAccess = TripRow & { isOwner: boolean; canEdit: boolean };

// 없거나 접근할 수 없거나 id 형식이 틀리면 모두 null. 일정·장소·예산도 여행 접근 확인에 이것을 쓴다.
// isOwner·canEdit 는 화면이 버튼을 고르는 데만 쓴다. 권한 판단은 각 쿼리의 조건이 한다.
// canEdit = 모두의 것을 고칠 수 있음(주인 OR 고치기, 기록이면 false, #104). 쓰기 쿼리와 같은 editableTrips 조각이다.
export async function getTrip(
  userId: string,
  tripId: string,
): Promise<TripWithAccess | null> {
  if (!isUuid(tripId)) return null;
  const [trip] = await db
    .select({
      ...tripColumns,
      isOwner: isOwnerColumn(userId),
      canEdit: sql<boolean>`${editableTrips(userId)}`,
    })
    .from(trips)
    .where(and(eq(trips.id, tripId), accessibleTrips(userId)))
    .limit(1);
  return trip ?? null;
}

export async function createTrip(
  userId: string,
  input: TripInput,
): Promise<string> {
  const [row] = await db
    .insert(trips)
    .values({ ...input, userId })
    .returning({ id: trips.id });
  return row.id;
}

// 바뀐 행이 없으면(없거나 남의 것이거나 id 형식이 틀림) false.
// 기록 여행(#103)에서는 여행 정보가 사본이라 고치지 않는다(editableTrips, 0행 → false).
export async function updateTrip(
  userId: string,
  tripId: string,
  input: TripInput,
): Promise<boolean> {
  if (!isUuid(tripId)) return false;
  const rows = await db
    .update(trips)
    .set(input)
    .where(and(eq(trips.id, tripId), editableTrips(userId)))
    .returning({ id: trips.id });
  return rows.length > 0;
}

// 주인만 지운다. 함께하는 사람이 보내면 바뀐 행이 없어 false(찾을 수 없음).
// 같은 문에서 그때의 멤버마다 떼어 낸 기록을 만든다(#103 §5.3, trip-records.ts 의 detachMembersCtes). 주인 몫은 떼지 않는다.
// 멤버 떼기는 여행 삭제(gone)와 같은 자격(주인)을 조건으로 건다. 기록 여행에는 멤버가 없어 지우기만 일어난다.
//
// 한 문으로 묶어도 옮긴 행이 여행 삭제의 cascade 로 지워지지 않는 까닭(deleteScheduleItem 주석과 같은 이치):
// - 옮기기(moved_mine·moved_money·moved_budget)는 행의 trip_id 를 R 로 바꾸고, gone 은 trips 행 하나만 지운다(같은 행을 두 번 쓰지 않음).
// - ON DELETE CASCADE·SET NULL 은 RI 트리거(AFTER ROW)로, 모든 CTE 가 끝난 뒤 문 끝에서 돈다. 그 트리거의
//   `DELETE FROM … WHERE trip_id = $1` 은 새 스냅숏으로 돌아 이미 trip_id 가 R 로 바뀐 행을 보지 않는다. 사본이 가리키는
//   장소도 R 의 사본이라 T 장소 삭제의 SET NULL·cascade 에 걸리지 않는다.
// - 기록은 detached_from_trip_id = NULL 로 넣는다(sourceDeleted, 원래 여행이 없어지므로 다시 붙을 곳이 없다). T 를 넣으면
//   그 FK 검사가 T 삭제의 SET NULL 보다 먼저 돌 때(CTE 실행 순서에 달림) FK 오류가 나므로 처음부터 넣지 않는다.
//   그 밖에 새로 넣거나 FK 칸을 바꾼 행은 모두 R 이나 R 의 사본을 가리킨다(kept_on_mine 은 T 행의 일정 연결을 NULL 로 바꿀
//   뿐). T 를 가리키는 새 FK 값이 없으므로 FK 검사가 T 삭제와 얽히지 않고, 이 문은 CTE 실행 순서에 기대지 않는다
//   (PGlite 하네스 "task5: 순서 무관 여행 지우기": 바깥 SELECT 가 records 를 먼저 읽어도 같은 결과).
export async function deleteTrip(
  userId: string,
  tripId: string,
): Promise<boolean> {
  if (!isUuid(tripId)) return false;
  const result = await db.execute<{ id: string }>(sql`
    WITH ${detachMembersCtes(
      tripId,
      sql`trip_members.trip_id IN (SELECT id FROM trips WHERE ${ownedTrips(userId)})`,
      { sourceDeleted: true },
    )},
    gone AS (
      DELETE FROM trips WHERE id = ${tripId}::uuid AND ${ownedTrips(userId)}
      RETURNING id
    )
    SELECT id FROM gone`);
  return result.rows.length > 0;
}

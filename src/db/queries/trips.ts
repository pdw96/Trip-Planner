import "server-only";
import type { Placeholder } from "drizzle-orm";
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
import type { TripKind } from "@/lib/trip-kind";
import { detachMembersCtes } from "./trip-records";

// 이 사용자가 보고 고칠 수 있는 여행의 조건: 주인이거나 함께하는 사람(#15). 여행·일정·장소·기준점·예산의 모든 쿼리가 이것을 거친다.
// trips 를 별칭 없이 FROM 에 둔 쿼리 안에서만 쓴다(하위 쿼리가 바깥 trips.id 를 가리킨다).
export function accessibleTrips(userId: string | Placeholder | SQL): SQL {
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

type TripTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function retryTripWrite<T>(run: () => Promise<T>): Promise<T> {
  // 구버전 쓰기와 직렬화 충돌 또는 교착이 발생하면, 롤백된 DB 작업만 새 스냅숏에서 한 번 재시도한다.
  // 탈퇴 기록 등 트랜잭션 밖의 작업은 반복하지 않는다.
  try {
    return await run();
  } catch (error) {
    const cause = error instanceof Error ? error.cause : null;
    if (
      cause instanceof Error &&
      "code" in cause &&
      (cause.code === "40001" || cause.code === "40P01")
    )
      return run();
    throw error;
  }
}

// 탈퇴와 참여는 먼저 같은 회원 행을 잠근다. 탈퇴가 여행 목록을 읽은 뒤 새 참여가 끼거나
// 이미 탈퇴한 사람이 참여하지 못하게 한다. 여행은 원본 먼저, 기록 나중, 각 그룹 안에서는 id 순이다.
// 모든 잠금 뒤의 읽기·쓰기는 같은 tx에서 별도 문으로 실행해 앞선 커밋을 본다.
export async function withMembershipChange<T>(
  userId: string,
  change: (tx: TripTransaction) => Promise<T>,
): Promise<T | null> {
  const run = () =>
    db.transaction(
      async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        const [account] = await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, userId))
          .for("no key update");
        if (!account) return null;
        return change(tx);
      },
      { isolationLevel: "read committed" },
    );
  return retryTripWrite(run);
}

// 지출 저장·통화 변경·일정 삭제·기록 분리는 같은 여행 행을 먼저 잠근다.
// 같은 문 안에서 기다리면 대기 전의 스냅숏으로 금액이나 일정을 읽는다. READ COMMITTED에서
// 잠금 뒤 별도 문으로 실행해야 앞선 커밋이 보인다. 쓰기 문 자체도 역할·소속을 다시 확인한다.
// NO KEY UPDATE는 다른 쓰기 잠금과 충돌하지만 일반적인 외래 키 참조는 막지 않는다.
export async function executeTripBudgetWrite<
  Row extends Record<string, unknown>,
>(
  userId: string,
  tripId: string,
  statement: SQL,
  lock: "share" | "no key update" = "no key update",
) {
  // 개인 예산 upsert만 SHARE로 병행한다. 같은 키는 ON CONFLICT가 직렬화한다.
  return retryTripWrite(() =>
    db.transaction(
      async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        const [trip] = await tx
          .select({ id: trips.id })
          .from(trips)
          .where(and(eq(trips.id, tripId), accessibleTrips(userId)))
          .for(lock);
        if (!trip) return { rows: [] };
        return tx.execute<Row>(statement);
      },
      { isolationLevel: "read committed" },
    ),
  );
}

// 모두의 것(여행 정보·장소·숙소·예산 설정·척추·모임 돈)을 고칠 수 있는 여행: 기록(#103)이 아니고, 주인이거나
// 고치기인 함께하는 사람(#104). 보기만인 사람은 보기만 하고 내 몫(잔뼈·내 돈·내 예산)만 쓴다.
// accessibleTrips 와 같은 제약: trips 를 별칭 없이 FROM 에 둔 쿼리에서만 쓴다.
export function editableTrips(userId: string | Placeholder): SQL {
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

// editableTrips 와 같은 판단을 여행 id 로(하위 쿼리라 어느 쿼리에서나 쓴다): 이 사용자가 이 여행의 모두의 것을
// 쓸 수 있는가. 척추 규칙(item-access.ts 의 spineWritableSql)과 모임 돈 규칙(budget.ts)이 쓴다.
// userId 에 따라 답이 다르다(보기만이면 거짓). tripId 는 isUuid 를 거친 값이다.
export function tripWriterSql(
  userId: string | Placeholder,
  tripId: string | Placeholder,
): SQL {
  return sql`EXISTS (SELECT 1 FROM trips w WHERE w.id = ${tripId}::uuid AND w.detached_at IS NULL
    AND (w.user_id = ${userId}::text OR EXISTS (SELECT 1 FROM trip_members wm
      WHERE wm.trip_id = w.id AND wm.user_id = ${userId}::text AND wm.role = 'editor')))`;
}

// Google 장소를 새로 넣는 쓰기(createPlace, 일정의 새 Google 장소 CTE)가 국내 여행(#287, 카카오)을 거절하는 조건.
// 종류 없는 기존 여행(null)과 해외 여행은 통과한다. 화면·Action 도 막지만 SQL 에서 한 번 더 막는다.
// accessibleTrips 와 같은 제약: trips 를 별칭 없이 FROM 에 둔 쿼리에서만 쓴다.
export function notDomesticTrip(): SQL {
  return sql`${trips.kind} IS DISTINCT FROM 'domestic'`;
}

// 주인만 하는 일(여행 삭제, 초대 링크, 내보내기)의 조건.
export function ownedTrips(userId: string): SQL {
  return eq(trips.userId, userId);
}

// 여행 객체에는 초대 링크 해시를 싣지 않는다(초대 쿼리만 다룬다, #15).
const {
  inviteTokenHash: _inviteTokenHash,
  inviteTokenCreatedAt: _inviteTokenCreatedAt,
  ...tripColumns
} = getTableColumns(trips);

export { tripColumns };

export type TripRow = Omit<Trip, "inviteTokenHash" | "inviteTokenCreatedAt">;

function isOwnerColumn(userId: string) {
  return sql<boolean>`${trips.userId} = ${userId}`;
}

// 목록은 메모를 보이지 않아 읽지 않는다(#24). 메모는 여행 화면·고치기가 getTrip 으로 읽는다.
const { notes: _notes, ...listColumns } = tripColumns;

export type TripListItem = Omit<TripRow, "notes"> & {
  isOwner: boolean;
  // 함께하는 사람(멤버)이 한 명이라도 있는 여행인지. 탭 화면(#122)이 함께 탭과 내 여행을 가른다.
  hasMembers: boolean;
  ownerName: string;
  // 기록이면 그 여행의 주인(was_owner)이었던 사람의 이름, 아니면 null.
  recordOwnerName: string | null;
};

// 목록은 사용자 색인 두 개로 후보를 먼저 좁힌다. 최종 권한 검사는 accessibleTrips가 한다.
export function listedTrips(userId: string | Placeholder | SQL) {
  return and(
    sql`${trips.id} IN (SELECT id FROM trips WHERE user_id=${userId}
 UNION ALL SELECT trip_id FROM trip_members WHERE user_id=${userId})`,
    accessibleTrips(userId),
  );
}

// 내 여행과 공유받은 여행. 공유받은 여행 카드에 주인 이름을 보인다(이메일은 고르지 않는다).
export async function listTrips(userId: string): Promise<TripListItem[]> {
  const recordOwner = alias(user, "record_owner");
  return db
    .select({
      ...listColumns,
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
    .where(listedTrips(userId));
}

export type TripWithAccess = TripRow & { isOwner: boolean; canEdit: boolean };

// 없거나 접근할 수 없거나 id 형식이 틀리면 모두 null. 일정·장소·예산도 여행 접근 확인에 이것을 쓴다.
// isOwner·canEdit(모두의 것을 고칠 수 있음 = editableTrips, #104)은 화면이 버튼을 고르고 Action 이 Google 호출을
// 아끼는 데만 쓴다. 권한 판단은 각 쿼리의 조건이 한다.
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
  kind: TripKind | null,
): Promise<string> {
  const [row] = await db
    .insert(trips)
    .values({ ...input, kind, userId })
    .returning({ id: trips.id });
  return row.id;
}

// 바뀐 행이 없으면(없거나 남의 것이거나 id 형식이 틀림) false.
// 기록 여행(#103)의 여행 정보는 사본이고 보기만(#104)은 권한이 없어 고치지 않는다(editableTrips, 0행 → false).
// 없는 칸은 고치지 않는다(#347). 날짜는 시작일·종료일을 함께 넘긴다.
export async function updateTrip(
  userId: string,
  tripId: string,
  input: Partial<TripInput>,
): Promise<boolean> {
  if (!isUuid(tripId)) return false;
  const rows = await db
    .update(trips)
    // 고칠 칸이 하나도 없어도 문이 되게 자기 값을 다시 쓴다.
    .set({ ...input, title: input.title ?? sql`${trips.title}` })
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
//   (당시 PGlite 하네스 "task5: 순서 무관 여행 지우기"로 확인: 바깥 SELECT 가 records 를 먼저 읽어도 같은 결과.
//   다시 볼 때는 로컬 개발 DB 에서 — `.claude/rules/queries.md` '쿼리 동작을 직접 돌려 보기').
export async function deleteTrip(
  userId: string,
  tripId: string,
): Promise<boolean> {
  if (!isUuid(tripId)) return false;
  const result = await executeTripBudgetWrite<{ id: string }>(
    userId,
    tripId,
    sql`
    WITH ${detachMembersCtes(
      tripId,
      sql`trip_members.trip_id IN (SELECT id FROM trips WHERE ${ownedTrips(userId)})`,
      { sourceDeleted: true },
    )},
    gone AS (
      DELETE FROM trips WHERE id = ${tripId}::uuid AND ${ownedTrips(userId)}
      RETURNING id
    )
    SELECT id FROM gone`,
  );
  return result.rows.length > 0;
}

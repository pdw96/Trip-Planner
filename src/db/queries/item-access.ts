import "server-only";
import type { Placeholder } from "drizzle-orm";
import { type SQL, sql } from "drizzle-orm";
import { scheduleItems } from "@/db/schema";
import { tripWriterSql } from "./trips";

// 일정 권한은 이 파일의 두 규칙뿐이다. 모든 일정 읽기·쓰기가 이것을 쓴다.
//  1. 볼 수 있나(visibleItem): 척추(for_user_id 없음)이거나, 내 잔뼈이거나, 내가 그 잔뼈의 "함께하는 사람"으로 적혀 있다.
//  2. 고칠 수 있나(editableItem): 척추는 여행 규칙(spineWritableSql: 기록 아님 + 주인·고치기)을 통과할 때, 잔뼈는 내 것일 때만.
// 이 조각들은 여행 접근(accessibleTrips)을 포함하지 않는다. 부르는 쪽이 inAccessibleTrip 과 함께 건다.

// 원시 SQL 에서 일정 표의 별칭. 코드에 적은 값만 쓴다(사용자 입력 금지).
type ItemAlias = "schedule_items" | "s" | "si";

function col(alias: ItemAlias, column: string): SQL {
  return sql.raw(`${alias}.${column}`);
}

// 원시 SQL 용. 별칭은 ItemAlias 중 코드에 적은 값.
export function visibleItemSql(alias: ItemAlias, userId: string): SQL {
  return sql`(${col(alias, "for_user_id")} IS NULL OR ${col(alias, "for_user_id")} = ${userId}::text OR EXISTS (SELECT 1 FROM schedule_item_people p WHERE p.schedule_item_id = ${col(alias, "id")} AND p.user_id = ${userId}::text))`;
}

// query builder 용(scheduleItems 칸).
export function visibleItem(userId: string | Placeholder): SQL {
  return sql`(${scheduleItems.forUserId} IS NULL OR ${scheduleItems.forUserId} = ${userId}::text OR EXISTS (SELECT 1 FROM schedule_item_people p WHERE p.schedule_item_id = ${scheduleItems.id} AND p.user_id = ${userId}::text))`;
}

// 척추를 쓰는 "여행 규칙": 기록 여행(#103)이 아니고 주인 또는 고치기인 함께하는 사람(#104, trips.ts 의 tripWriterSql).
// 보기만인 사람은 척추를 넣거나 고치거나 지우거나 끝내거나 순서를 바꾸지 못한다.
// tripId 는 validIds 를 거친 값이다(tripWriterSql 의 전제).
export function spineWritableSql(
  userId: string | Placeholder,
  tripId: string | Placeholder,
): SQL {
  return tripWriterSql(userId, tripId);
}

export function editableItem(
  userId: string | Placeholder,
  tripId: string | Placeholder,
): SQL {
  return sql`((${scheduleItems.forUserId} IS NULL AND ${spineWritableSql(userId, tripId)}) OR ${scheduleItems.forUserId} = ${userId}::text)`;
}

export function editableItemSql(
  alias: ItemAlias,
  userId: string,
  tripId: string,
): SQL {
  return sql`((${col(alias, "for_user_id")} IS NULL AND ${spineWritableSql(userId, tripId)}) OR ${col(alias, "for_user_id")} = ${userId}::text)`;
}

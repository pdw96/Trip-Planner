import "server-only";
import { and, eq, getTableColumns, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { cache } from "react";
import { db } from "@/db";
import {
  budgetItems,
  places,
  scheduleItems,
  tripBudgets,
  tripPersonalBudgets,
  trips,
  user,
} from "@/db/schema";
import { isUuid } from "@/lib/ids";
import { lazyProxy } from "@/lib/lazy-proxy";
import { budgetConfig, visibleToUser } from "./budget";
import { visibleItem } from "./item-access";
import type { TripPerson } from "./trip-members";
import { accessibleTrips, editableTrips, tripColumns } from "./trips";

// 여러 1:N 관계를 직접 조인하면 일정 × 지출 × 장소 행이 생긴다.
// 표별로 정렬된 배열을 만들고 Drizzle 열의 변환기로 날짜·금액을 복원한다.
// numeric 환율은 JSON 숫자로 바꾸기 전에 문자열로 보존한다.
function rows<
  T extends typeof places | typeof scheduleItems | typeof budgetItems,
>(table: T, filter: SQL, order: SQL) {
  const fields = Object.entries(getTableColumns<PgTable>(table));
  const columns = sql.join(
    fields.map(([, c]) =>
      c.columnType === "PgNumeric" ? sql`${c}::text` : sql`${c}`,
    ),
    sql`, `,
  );
  return sql`(SELECT COALESCE(json_agg(json_build_array(${columns}) ORDER BY ${order}), '[]')
 FROM ${table} WHERE ${filter})`.mapWith((values: unknown[][]) =>
    values.map((valuesRow) => {
      const row: Record<string, unknown> = {};
      for (let i = 0; i < fields.length; i++) {
        const [key, column] = fields[i];
        const value = valuesRow[i];
        row[key] = value === null ? null : column.mapFromDriverValue(value);
      }
      return row as T["$inferSelect"];
    }),
  );
}

// 한 문장의 같은 스냅숏에서 접근·일정 공개 범위·개인 지갑 조건을 적용한다.
// 프로세스에는 매개변수가 없는 실행 계획만 두고 결과 공유는 현재 렌더에 한정한다.
function prepareDetail(compact: boolean) {
  const uid = sql.placeholder("userId");
  const visible = sql`schedule_items.trip_id=trips.id AND ${visibleItem(uid)}`;
  const order = sql`date,position NULLS LAST,time,created_at,id`;
  const {
    done: _done,
    updatedAt: _updatedAt,
    ...fields
  } = getTableColumns(scheduleItems);
  const structure = sql.join(Object.values(fields), sql`, `);
  return db
    .select({
      trip: {
        ...tripColumns,
        isOwner: sql<boolean>`${trips.userId} = ${uid}`,
        canEdit: sql<boolean>`${editableTrips(uid)}`,
      },
      inviteCreatedAt: sql<Date | null>`CASE WHEN ${trips.userId} = ${uid}
        AND ${trips.inviteTokenHash} IS NOT NULL THEN ${trips.inviteTokenCreatedAt} END`.mapWith(
        trips.inviteTokenCreatedAt,
      ),
      ownerName: user.name,
      ownerImage: user.image,
      // 여행별 소수의 멤버만 회원 PK로 찾는다. 일반 조인은 전체 회원을
      // 순차 탐색하기도 한다. user.id가 고유하므로 LIMIT 1로 누락되는 행은 없다.
      members: sql<
        TripPerson[]
      >`(SELECT COALESCE(json_agg(json_build_object('userId',m.user_id,'name',u.name,'image',u.image,'role',m.role,'isOwner',false) ORDER BY m.joined_at,m.user_id),'[]')
 FROM trip_members m
 JOIN LATERAL (SELECT name,image FROM "user" WHERE id=m.user_id LIMIT 1) u ON true
 WHERE m.trip_id=trips.id)`,
      // 완료와 갱신 시각 외의 모든 일정 필드가 화면 범위에 포함된다.
      // 저장 뒤에는 본문과 장소를 앱으로 전송하지 않고 같은 문장 안에서 변경 여부를 확인한다.
      // record_send는 열 타입과 길이, NULL을 구분한다. 순서를 보존해 JSON 문자열 생성 없이 비교한다.
      // 두 집합의 고정 길이 다이제스트를 별도로 만들어 경계가 섞이지 않도록 한다.
      structure: sql<string>`encode(sha256(
        sha256(COALESCE((SELECT string_agg(record_send(ROW(${structure})), ''::bytea ORDER BY ${order}) FROM schedule_items WHERE ${visible}),''::bytea)) ||
        sha256(COALESCE((SELECT string_agg(record_send(p), ''::bytea ORDER BY p.created_at,p.id) FROM places p WHERE p.trip_id=trips.id),''::bytea))
      ),'hex')`,
      ...(compact
        ? {
            states: sql<
              [string, string, boolean][]
            >`(SELECT COALESCE(json_agg(json_build_array(id,date,done) ORDER BY ${order}),'[]') FROM schedule_items WHERE ${visible})`.mapWith(
              (states: [string, string, boolean][]) =>
                states.map(([id, date, done]) => ({ id, date, done })),
            ),
          }
        : {
            items: rows(scheduleItems, visible, order),
            places: rows(
              places,
              sql`places.trip_id=trips.id`,
              sql`created_at,id`,
            ),
          }),
      itemPeople: sql<
        { itemId: string; userId: string }[]
      >`(SELECT COALESCE(json_agg(json_build_object('itemId',p.schedule_item_id,'userId',p.user_id) ORDER BY p.created_at,p.user_id),'[]')
 FROM schedule_item_people p JOIN schedule_items ON schedule_items.id=p.schedule_item_id
 WHERE schedule_items.trip_id=trips.id AND ${visibleItem(uid)})`,

      bases: sql<
        { startDate: string; placeId: string | null }[]
      >`(SELECT COALESCE(json_agg(json_build_object('startDate',start_date,'placeId',place_id) ORDER BY start_date),'[]') FROM trip_bases WHERE trip_id=trips.id)`,
      expenses: rows(
        budgetItems,
        sql`budget_items.trip_id=trips.id AND ${visibleToUser(uid)}`,
        sql`created_at,id`,
      ),
      settings: {
        currency: tripBudgets.currency,
        totalAmount: tripBudgets.totalAmount,
        mode: tripBudgets.mode,
        localCurrency: tripBudgets.localCurrency,
        plannedRate: tripBudgets.plannedRate,
      },
      myTotal: tripPersonalBudgets.totalAmount,
      myCurrency: tripPersonalBudgets.currency,
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.userId))
    .leftJoin(tripBudgets, eq(tripBudgets.tripId, trips.id))
    .leftJoin(
      tripPersonalBudgets,
      and(
        eq(tripPersonalBudgets.tripId, tripBudgets.tripId),
        eq(tripPersonalBudgets.userId, uid),
      ),
    )
    .where(and(eq(trips.id, sql.placeholder("tripId")), accessibleTrips(uid)))
    .prepare(compact ? "trip_patch_v2" : "trip_detail_v5");
}
const full = lazyProxy(() => prepareDetail(false));
const patch = lazyProxy(() => prepareDetail(true));

async function read(detail: typeof full, userId: string, tripId: string) {
  if (!isUuid(tripId)) return null;
  const [row] = await detail.execute({ userId, tripId });
  if (!row) return null;
  const {
    trip,
    ownerName,
    ownerImage,
    members,
    settings,
    myTotal,
    myCurrency,
    ...lists
  } = row;
  const people: TripPerson[] = [
    {
      userId: trip.userId,
      name: ownerName,
      image: ownerImage,
      isOwner: true,
      role: "owner",
    },
    ...members,
  ];
  const config = settings
    ? budgetConfig({ ...settings, myTotal, myCurrency, isOwner: trip.isOwner })
    : null;

  if ("states" in lists) {
    const { states, ...rest } = lists;
    return { trip, people, config, ...rest, items: states };
  }
  return { trip, people, config, ...lists };
}

export const getTripDetail = cache(async (userId: string, tripId: string) => {
  const data = await read(full, userId, tripId);
  if (data && !("places" in data)) throw new Error("Expected full trip data");
  return data;
});

export function getTripPatch(userId: string, tripId: string) {
  return read(patch, userId, tripId);
}

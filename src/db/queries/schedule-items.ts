import "server-only";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  not,
  or,
  type Placeholder,
  type SQL,
  sql,
} from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import {
  places,
  type ScheduleItem,
  scheduleItemPeople,
  scheduleItems,
  trips,
} from "@/db/schema";
import { EXTRA_TITLE_MAX } from "@/lib/budget-input";
import { isUuid } from "@/lib/ids";
import { lazyProxy } from "@/lib/lazy-proxy";
import type { FetchedRegion } from "@/lib/region-ids";
import type {
  GooglePlacePick,
  KakaoSchedulePick,
  ScheduleInput,
} from "@/lib/schedule-input";
import type { OrderItem } from "@/lib/schedule-order";
import { isValidIsoDate } from "@/lib/trip-input";
import {
  editableItem,
  editableItemSql,
  spineWritableSql,
  visibleItem,
} from "./item-access";
import {
  accessibleTrips,
  editableTrips,
  executeTripBudgetWrite,
  notDomesticTrip,
} from "./trips";

// 일정 쿼리. 일정 권한(볼 수 있나·고칠 수 있나)은 item-access.ts 두 규칙만 쓴다.
// 여행 접근은 trips.ts 의 accessibleTrips 조건 하나로만 판단한다(공유 #15 가 그것만 바꾸도록).
// 소유권 확인은 읽기·쓰기 문 자체의 where 조건으로 한다(확인과 쓰기 사이에 다른 요청이 끼지 않게. neon-http 때부터의 방식, pg 로 바꾼 뒤에도 유지 #146).

// 이 사용자가 접근할 수 있는 여행 tripId 의 일정.
function inAccessibleTrip(
  userId: string | Placeholder,
  tripId: string | Placeholder,
): SQL {
  return and(
    eq(scheduleItems.tripId, tripId),
    inArray(
      scheduleItems.tripId,
      db.select({ id: trips.id }).from(trips).where(accessibleTrips(userId)),
    ),
  ) as SQL;
}

// 일정 id 와 여행 id 를 함께 묶는다. 내 여행 id 와 남의 일정 id 를 섞어 보내도 걸리지 않는다.
function itemCondition(
  userId: string | Placeholder,
  tripId: string | Placeholder,
  itemId: string | Placeholder,
): SQL {
  return and(
    eq(scheduleItems.id, itemId),
    inAccessibleTrip(userId, tripId),
  ) as SQL;
}

// 척추 쓰기 대상: 척추이고 고칠 수 있는 일정(editableItem).
function spineItemCondition(
  userId: string,
  tripId: string,
  itemId: string,
): SQL {
  return and(
    itemCondition(userId, tripId, itemId),
    isNull(scheduleItems.forUserId),
    editableItem(userId, tripId),
  ) as SQL;
}

function validIds(...ids: string[]): boolean {
  return ids.every(isUuid);
}

// 입력 중 일정 열에 쓰는 값만, 칸 이름을 하나씩 골라 둔다(입력 객체에 다른 키가 섞여도 for_user_id 같은 칸에 쓰지 않게).
// Google 장소(google)는 Google 장소 경로의 쿼리가 따로 쓴다. "누구"(mine)는 액션이 척추·잔뼈 함수를 고르는 데만 쓴다
// (잔뼈 ↔ 척추 바꾸기 없음).
function columnsOf(input: ScheduleInput) {
  return {
    date: input.date,
    time: input.time,
    title: input.title,
    place: input.place,
    placeId: input.placeId,
    memo: input.memo,
  };
}

// 일정 순서(#41). 그날 순서(position)가 있으면 그것, 없으면 시각 순(NULL 이 맨 뒤) → 만든 순서 → id.
// src/lib/schedule.ts 의 compareScheduleItems 와 같아야 한다.
const itemOrder = [
  asc(scheduleItems.date),
  sql`${scheduleItems.position} asc nulls last`,
  asc(scheduleItems.time), // Postgres 오름차순은 NULL 이 맨 뒤
  asc(scheduleItems.createdAt),
  asc(scheduleItems.id),
];

function validDate(date: string): boolean {
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date);
}

// 한 화면 요청 안에서 지도 칸과 일정 칸이 같은 결과를 나눠 쓰도록 cache 로 감싼다(요청마다 새로 묻는다).
export const listScheduleItems = cache(
  async (
    userId: string,
    tripId: string,
    date?: string,
  ): Promise<ScheduleItem[]> => {
    if (!validIds(tripId)) return [];
    if (date !== undefined && !isValidIsoDate(date)) return [];
    return db
      .select()
      .from(scheduleItems)
      .where(
        and(
          inAccessibleTrip(userId, tripId),
          visibleItem(userId),
          date === undefined ? undefined : eq(scheduleItems.date, date),
        ),
      )
      .orderBy(...itemOrder);
  },
);

// 남의 나만 일정(내게 보이지 않는 잔뼈)과 같은 Google(카카오 #287) 장소인 "가 볼 곳" 장소 id 들. 일정 지정 나누기에만 쓴다(#210, 사용자 결정
// 2026-12-11: 누가 넣었든 이 여행 일정에 쓴 장소는 일정 지정으로, 남의 나만 일정의 일차는 숨긴다).
// visibleItem 을 걸지 않는 유일한 일정 읽기다 — 대신 이 여행의 장소 id 만 돌려주고 일정의 제목·날짜·시각·메모·주인·함께하는
// 사람은 돌려주지 않는다. 여행 기간 밖 날짜는 세지 않는다.
// 떠보기 막기(보안 점검): 그 나만 일정보다 먼저 넣은 장소만 센다. 장소를 새로 넣어 보며 남의 나만 일정이 이미 그곳을 쓰는지
// 알아낼 수 없게 한다(나만 일정을 고쳐도 created_at 은 그대로라, 고친 뒤 넣은 장소도 세지 않는다).
export async function listPlaceIdsInHiddenBones(
  userId: string,
  tripId: string,
  range: { startDate: string; endDate: string },
): Promise<string[]> {
  if (!validIds(tripId)) return [];
  if (!validDate(range.startDate) || !validDate(range.endDate)) return [];
  const rows = await db
    .selectDistinct({ placeId: places.id })
    .from(scheduleItems)
    .innerJoin(
      places,
      and(
        eq(places.tripId, scheduleItems.tripId),
        // 잔뼈 한 행은 Google 과 카카오 중 하나만 갖는다. NULL 끼리는 같지 않으므로 빈 쪽은 걸리지 않는다.
        or(
          eq(places.googlePlaceId, scheduleItems.placeGoogleId),
          eq(places.kakaoPlaceId, scheduleItems.placeKakaoId),
        ),
        lte(places.createdAt, scheduleItems.createdAt),
      ),
    )
    .where(
      and(
        inAccessibleTrip(userId, tripId),
        isNotNull(scheduleItems.forUserId),
        gte(scheduleItems.date, range.startDate),
        lte(scheduleItems.date, range.endDate),
        not(visibleItem(userId)),
      ),
    );
  return rows.map((row) => row.placeId);
}

// 잔뼈 장소 좌표 갱신(§5.7, 시스템 동작 — setPlaceCoords 와 같은 모양). 이 사용자가 볼 수 있는 잔뼈의 장소 칸에만 쓴다
// (visibleItem + 여행 접근을 같은 문에서). 척추·장소 없는 잔뼈·볼 수 없는 잔뼈는 바뀌지 않는다. 일정 내용 변경이 아니므로 updated_at 은 두고 SQL 로 쓴다.
export async function setBoneCoords(
  userId: string,
  tripId: string,
  itemId: string,
  googlePlaceId: string,
  coords: { lat: number; lng: number } | null,
  fetchedAt: Date,
): Promise<void> {
  if (!validIds(tripId, itemId)) return;
  // 조회한 Google 장소가 지금도 그 일정의 장소일 때만 쓴다(조회 도중 주인이 장소를 바꾸면 옛 좌표로 덮지 않음).
  await db.execute(sql`
    UPDATE schedule_items SET
      place_lat = ${coords?.lat ?? null}::double precision,
      place_lng = ${coords?.lng ?? null}::double precision,
      place_coords_fetched_at = ${fetchedAt.toISOString()}::timestamptz
    WHERE ${and(
      itemCondition(userId, tripId, itemId),
      isNotNull(scheduleItems.forUserId),
      eq(scheduleItems.placeGoogleId, googlePlaceId),
      visibleItem(userId),
    )}
  `);
}

// 잔뼈의 카카오 장소 좌표 새로 받기(#287 ③, setBoneCoords 와 같은 조건). coords 가 null 이면(못 찾음·실패) 좌표는 그대로 두고
// 받은 시각만 쓴다(카카오는 id 로 다시 물을 방법이 없어 비우지 않는다). 조회한 카카오 장소가 지금도 그 일정의 장소일 때만 쓴다.
export async function setKakaoBoneCoords(
  userId: string,
  tripId: string,
  itemId: string,
  kakaoPlaceId: string,
  coords: { lat: number; lng: number } | null,
  fetchedAt: Date,
): Promise<void> {
  if (!validIds(tripId, itemId)) return;
  const coordsSet = coords
    ? sql`place_lat = ${coords.lat}::double precision, place_lng = ${coords.lng}::double precision,`
    : sql``;
  await db.execute(sql`
    UPDATE schedule_items SET
      ${coordsSet}
      place_coords_fetched_at = ${fetchedAt.toISOString()}::timestamptz
    WHERE ${and(
      itemCondition(userId, tripId, itemId),
      isNotNull(scheduleItems.forUserId),
      eq(scheduleItems.placeKakaoId, kakaoPlaceId),
      visibleItem(userId),
    )}
  `);
}

// 그날 척추의 지금 순서(id·시각). 순서 저장 검증과 넣기·고치기 뒤 자리 계산에 쓴다. 잔뼈는 순서가 없어 읽지 않는다(#104).
export async function listDayOrder(
  userId: string,
  tripId: string,
  date: string,
): Promise<OrderItem[]> {
  return readDayOrder(db, userId, tripId, date);
}

// 쿼리를 보낼 곳. 잠금 트랜잭션 안에서는 그 트랜잭션(tx)으로만 보낸다(풀 연결이 둘뿐이라 db 로 보내면 기다릴 수 있다).
type DayOrderExecutor = Pick<typeof db, "select" | "execute">;

async function readDayOrder(
  exec: DayOrderExecutor,
  userId: string,
  tripId: string,
  date: string,
): Promise<OrderItem[]> {
  if (!validIds(tripId) || !validDate(date)) return [];
  return exec
    .select({ id: scheduleItems.id, time: scheduleItems.time })
    .from(scheduleItems)
    .where(
      and(
        inAccessibleTrip(userId, tripId),
        eq(scheduleItems.date, date),
        isNull(scheduleItems.forUserId),
      ),
    )
    .orderBy(...itemOrder);
}

// 그날 척추 순서를 0, 1, 2, … 로 한 문에 다시 쓴다. 잔뼈 id 가 섞이면 false(잔뼈는 position 을 갖지 않는다 #104),
// 기록 여행(#103)과 보기만(#104)은 척추를 쓸 수 없으므로 false(spineWritableSql). 목록의 모든 일정이 이 사용자가 접근할 수 있는 여행 tripId 의
// 그날 일정일 때만 true(바뀐 행 수가 목록 길이와 같음). 순서는 일정 내용 변경이 아니므로 updated_at 은 두고,
// 그래서 $onUpdate 가 붙는 query builder 대신 SQL 로 쓴다.
// 그날 순서 쓰기는 withDayOrderLock 안에서만 한다(#120).
async function writeDayOrder(
  exec: DayOrderExecutor,
  userId: string,
  tripId: string,
  date: string,
  orderedIds: string[],
): Promise<boolean> {
  if (
    orderedIds.length === 0 ||
    !validIds(tripId, ...orderedIds) ||
    !validDate(date)
  ) {
    return false;
  }
  const values = sql.join(
    orderedIds.map((id, i) => sql`(${id}::uuid, ${i}::integer)`),
    sql`, `,
  );
  // 대상 조건을 만족하는 행 수가 목록 길이와 같을 때만 쓴다(잔뼈·남의 일정이 섞이면 아무것도 쓰지 않는다).
  const result = await exec.execute<{ id: string }>(sql`
    WITH v(id, pos) AS (VALUES ${values}),
    ok AS (
      SELECT ${scheduleItems.id} AS id FROM ${scheduleItems}
      JOIN v ON ${scheduleItems.id} = v.id
      WHERE ${scheduleItems.date} = ${date}::date
        AND ${scheduleItems.forUserId} IS NULL
        AND ${spineWritableSql(userId, tripId)}
        AND ${inAccessibleTrip(userId, tripId)}
    )
    UPDATE ${scheduleItems} SET position = v.pos
    FROM v
    WHERE ${scheduleItems.id} = v.id
      AND ${scheduleItems.id} IN (SELECT id FROM ok)
      AND (SELECT count(*) FROM ok) = ${orderedIds.length}
    RETURNING ${scheduleItems.id}`);
  return result.rows.length === orderedIds.length;
}

// 그날 순서를 읽고 쓰는 일을 여행·날짜마다 하나씩 차례로 한다(#120). 트랜잭션 잠금(pg_advisory_xact_lock)이라
// 끝나면(커밋·롤백) 저절로 풀린다. 그 사이 다른 요청이 그날 순서를 끼어 쓰지 못한다. 일정 내용(시각 등) 쓰기는
// 잠그지 않으므로, 시각을 바꾼 쓰기는 모두 쓴 뒤에 이 잠금 안에서 그날 순서를 다시 본다(settledDayOrder).
// fn 은 잠금 안에서 읽은 그날 척추 순서와, 같은 트랜잭션으로 쓰는 write 를 받는다. fn 안에서는 db 로 쿼리하지 않는다.
export async function withDayOrderLock<T>(
  userId: string,
  tripId: string,
  date: string,
  fn: (day: {
    current: OrderItem[];
    write: (orderedIds: string[]) => Promise<boolean>;
  }) => Promise<T>,
): Promise<T> {
  if (!validIds(tripId) || !validDate(date)) {
    return fn({ current: [], write: async () => false });
  }
  return db.transaction(async (tx) => {
    // 잠금이 오래 풀리지 않으면 함수 시간 끝까지 매달리지 않고 실패한다(부르는 쪽이 실패로 다룬다).
    await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`schedule-order:${tripId}:${date}`}, 0))`,
    );
    const current = await readDayOrder(tx, userId, tripId, date);
    return fn({
      current,
      write: (orderedIds) =>
        writeDayOrder(tx, userId, tripId, date, orderedIds),
    });
  });
}

// 없거나 남의 것이거나 id 형식이 틀리면 null.
export async function getScheduleItem(
  userId: string,
  tripId: string,
  itemId: string,
): Promise<ScheduleItem | null> {
  if (!validIds(tripId, itemId)) return null;
  const [item] = await db
    .select()
    .from(scheduleItems)
    .where(and(itemCondition(userId, tripId, itemId), visibleItem(userId)))
    .limit(1);
  return item ?? null;
}

// 이 사용자가 접근할 수 있는 여행 tripId 의 장소 placeId. 일정에 장소를 이을 때 같은 문 안에서 쓴다.
// 장소 id 와 여행 id 를 함께 묶으므로 남의 여행 장소나 다른 여행의 내 장소는 걸리지 않는다.
function placeInAccessibleTrip(
  userId: string,
  tripId: string,
  placeId: string,
): SQL {
  return and(
    eq(places.id, placeId),
    eq(places.tripId, tripId),
    inArray(
      places.tripId,
      db.select({ id: trips.id }).from(trips).where(accessibleTrips(userId)),
    ),
  ) as SQL;
}

// insert … select 로 넣을 한 행. 모든 열을 테이블 정의 순서대로 고른다(drizzle 이 순서를 확인한다).
// 기본값(id·done·시각)도 여기서 채우고, 매개변수는 열 타입으로 바꿔 둔다. 여행·장소 쪽 세 열만 부르는 쪽이 정한다.
function insertedRow(
  input: ScheduleInput,
  from: {
    tripId: typeof places.tripId | typeof trips.id;
    place: typeof places.label | SQL.Aliased<string | null>;
    placeId: typeof places.id | SQL.Aliased<string | null>;
  },
) {
  return {
    id: sql<string>`gen_random_uuid()`.as("id"),
    tripId: from.tripId,
    date: sql<string>`${input.date}::date`.as("date"),
    time: sql<string | null>`${input.time}::time`.as("time"),
    title: sql<string | null>`${input.title}::text`.as("title"),
    place: from.place,
    placeId: from.placeId,
    memo: sql<string | null>`${input.memo}::text`.as("memo"),
    done: sql<boolean>`false`.as("done"),
    // 자리는 액션이 넣은 뒤 그날 순서를 다시 쓰며 정한다(#41).
    position: sql<number | null>`null::integer`.as("position"),
    // 이 쓰기 함수들은 척추만 만든다. 잔뼈는 createBoneItem.
    forUserId: sql<string | null>`null::text`.as("for_user_id"),
    // 직접 쓴 장소 좌표(#104)는 이 경로에서 채우지 않는다.
    placeGoogleId: sql<string | null>`null::text`.as("place_google_id"),
    // drizzle 이 열 순서를 확인하므로 카카오 칸(#287)도 테이블 정의 자리에 둔다.
    placeKakaoId: sql<string | null>`null::text`.as("place_kakao_id"),
    placeLat: sql<number | null>`null::double precision`.as("place_lat"),
    placeLng: sql<number | null>`null::double precision`.as("place_lng"),
    placeCoordsFetchedAt: sql<Date | null>`null::timestamptz`.as(
      "place_coords_fetched_at",
    ),
    // 사본 표시(#103)는 떼기만 쓴다. 새 일정은 비운다.
    copiedFromId: sql<string | null>`null::uuid`.as("copied_from_id"),
    createdAt: sql<Date>`now()`.as("created_at"),
    updatedAt: sql<Date>`now()`.as("updated_at"),
  };
}

// 접근할 수 있는 여행이고 척추 쓰기 규칙(spineWritableSql)을 통과할 때만 척추(for_user_id = NULL)로 넣는다. 넣지 못했으면 null.
// 두 분기 모두 한 문(insert … select)이다. 장소를 이으면(placeId) places 에서 고르고 place 글자는 그 장소의 이름표로
// 저장한다(장소가 같은 여행·접근 가능한 것이 아니면 0행). 잇지 않으면 trips 에서 고르고 적은 글자를 그대로 둔다.
// 기록 여행(#103)과 보기만(#104)은 넣지 않는다(spineWritableSql).
export async function createScheduleItem(
  userId: string,
  tripId: string,
  input: ScheduleInput,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  const allowed = spineWritableSql(userId, tripId);
  if (input.placeId !== null) {
    if (!validIds(input.placeId)) return null;
    const [row] = await db
      .insert(scheduleItems)
      .select(
        db
          .select(
            insertedRow(input, {
              tripId: places.tripId,
              place: places.label,
              placeId: places.id,
            }),
          )
          .from(places)
          .where(
            and(placeInAccessibleTrip(userId, tripId, input.placeId), allowed),
          ),
      )
      .returning({ id: scheduleItems.id });
    return row?.id ?? null;
  }
  const [row] = await db
    .insert(scheduleItems)
    .select(
      db
        .select(
          insertedRow(input, {
            tripId: trips.id,
            place: sql<string | null>`${input.place}::text`.as("place"),
            placeId: sql<string | null>`null::uuid`.as("place_id"),
          }),
        )
        .from(trips)
        .where(and(eq(trips.id, tripId), accessibleTrips(userId), allowed)),
    )
    .returning({ id: scheduleItems.id });
  return row?.id ?? null;
}

// --- Google 장소 경로 (#35) ---
// 일정 양식에서 고른 Google 장소를 '가 볼 곳'에 넣고 그 장소로 일정을 잇는다. 둘을 데이터를 바꾸는 CTE 한 문으로 묶어
// 함께 되거나 함께 안 되게 한다(장소만 남지 않게). 같은 여행에 같은 Google 장소가 이미 있으면 그 장소로 잇는다.
// 한 문 안의 CTE 들은 같은 스냅숏을 보므로, 새로 넣은 행은 new_place 로, 이미 있던 행은 places 조회로 고른다.

type Coords = { lat: number; lng: number };
type GoogleScheduleInput = ScheduleInput & { google: GooglePlacePick };

// t(여행 하나 또는 없음)에서 장소를 넣거나 이미 있는 것을 골라 chosen(id, label) 한 행으로.
// 새 장소에는 지역 Place ID(#133)도 넣는다. 이미 있던 장소의 지역은 그대로다.
function chosenPlaceCtes(
  tripRows: SQL,
  google: GooglePlacePick,
  coords: Coords,
  region: FetchedRegion,
) {
  const ids = region.checked
    ? region.ids
    : { countryPlaceId: null, regionPlaceId: null, cityPlaceId: null };
  // 출처 규칙은 places.ts regionColumns 와 같다(#247 byUser → 'user').
  const source = region.checked ? (region.byUser ? "user" : "google") : null;
  return sql`t AS (${tripRows}),
    new_place AS (
      INSERT INTO places (trip_id, google_place_id, label, category, memo, lat, lng, coords_fetched_at,
        country_place_id, region_place_id, city_place_id, region_source, region_checked_at)
      SELECT t.id, ${google.googlePlaceId}::text, ${google.label}::text, ${google.category}::text, NULL,
        ${coords.lat}::double precision, ${coords.lng}::double precision, now(),
        ${ids.countryPlaceId}::text, ${ids.regionPlaceId}::text, ${ids.cityPlaceId}::text,
        ${source}::text, CASE WHEN ${source}::text IS NULL THEN NULL ELSE now() END
      FROM t
      ON CONFLICT (trip_id, google_place_id) DO NOTHING
      RETURNING id, label
    ),
    chosen AS (
      SELECT id, label FROM new_place
      UNION ALL
      SELECT p.id, p.label FROM places p JOIN t ON p.trip_id = t.id
      WHERE p.google_place_id = ${google.googlePlaceId}::text
      LIMIT 1
    )`;
}

// 장소 넣기(같은 Google 장소가 이미 있으면 그것) + 일정 넣기. 접근할 수 없는 여행이거나 "누구"가 쓸 수 없는 값이면
// (spineWritableSql 을 t 에 넣음) 아무것도 넣지 않고 null. 척추만 넣는다.
// 좌표는 서버가 Google 에서 받은 값만 받는다.
// 기록 여행(#103)과 보기만(#104)은 모두의 장소를 새로 만들지 않으므로 이 경로 전체를 막는다(editableTrips, 설계 §5.5).
// 국내 여행(#287)에는 Google 장소를 넣지 않는다(notDomesticTrip, Action 이 먼저 막고 SQL 이 한 번 더).
export async function createScheduleItemWithNewPlace(
  userId: string,
  tripId: string,
  input: GoogleScheduleInput,
  coords: Coords,
  region: FetchedRegion,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  const tripRows = db
    .select({ id: trips.id })
    .from(trips)
    .where(
      and(
        eq(trips.id, tripId),
        editableTrips(userId),
        notDomesticTrip(),
        spineWritableSql(userId, tripId),
      ),
    )
    .getSQL();
  const result = await db.execute<{ id: string }>(sql`
    WITH ${chosenPlaceCtes(tripRows, input.google, coords, region)}
    INSERT INTO schedule_items (trip_id, date, time, title, place, place_id, memo, for_user_id)
    SELECT ${tripId}::uuid, ${input.date}::date, ${input.time}::time, ${input.title}::text,
      chosen.label, chosen.id, ${input.memo}::text, NULL
    FROM chosen
    RETURNING id`);
  return result.rows[0]?.id ?? null;
}

// 장소 넣기(같은 것이 있으면 그것) + 일정 고치기. t 에 "이 일정이 이 여행의 척추이고 고칠 수 있음"(editableItemSql)을
// 넣어, 안 맞으면 장소도 들어가지 않는다. 바뀐 행이 없으면 false. 일정의 for_user_id 는 바꾸지 않는다.
// 기록 여행(#103)과 보기만(#104)은 모두의 장소를 새로 만들지 않으므로 이 경로 전체를 막는다(editableTrips, 설계 §5.5).
// 국내 여행(#287)에는 Google 장소를 넣지 않는다(notDomesticTrip).
export async function updateScheduleItemWithNewPlace(
  userId: string,
  tripId: string,
  itemId: string,
  input: GoogleScheduleInput,
  coords: Coords,
  region: FetchedRegion,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const tripRows = db
    .select({ id: trips.id })
    .from(trips)
    .where(
      and(
        eq(trips.id, tripId),
        editableTrips(userId),
        notDomesticTrip(),
        sql`exists (select 1 from ${scheduleItems} where ${scheduleItems.id} = ${itemId}::uuid and ${scheduleItems.tripId} = ${trips.id} and ${scheduleItems.forUserId} is null and ${editableItemSql("schedule_items", userId, tripId)})`,
      ),
    )
    .getSQL();
  const result = await db.execute<{ id: string }>(sql`
    WITH ${chosenPlaceCtes(tripRows, input.google, coords, region)}
    UPDATE schedule_items SET
      date = ${input.date}::date,
      time = ${input.time}::time,
      title = ${input.title}::text,
      memo = ${input.memo}::text,
      place = chosen.label,
      place_id = chosen.id,
      updated_at = now()
    FROM chosen
    WHERE schedule_items.id = ${itemId}::uuid AND schedule_items.trip_id = ${tripId}::uuid
    RETURNING schedule_items.id`);
  return result.rows.length > 0;
}

// --- 카카오 장소 경로 (국내 여행 #287) ---
// Google 장소 경로와 같은 모양이다. 카카오 장소를 '가 볼 곳'에 넣고(같은 카카오 장소가 이미 있으면 그것) 그 장소로 일정을 잇는다.
// 데이터를 바꾸는 CTE 한 문이고, t 에 여행 종류가 국내(trips.kind = 'domestic')인 것도 함께 건다
// (해외·기존 여행에는 카카오 장소를 넣지 않는다, createKakaoPlace 와 같은 규칙).
// 좌표·카카오 이름(kakao_name)은 서버가 카카오 검색을 다시 불러 받은 값만 받는다. 이름표·종류는 사용자가 고른 값. 지역 칸은 비운다.

type KakaoScheduleInput = ScheduleInput & { kakao: KakaoSchedulePick };
type KakaoFound = { kakaoPlaceId: string; kakaoName: string };

function chosenKakaoPlaceCtes(
  tripRows: SQL,
  pick: KakaoSchedulePick,
  kakao: KakaoFound,
  coords: Coords,
) {
  return sql`t AS (${tripRows}),
    new_place AS (
      INSERT INTO places (trip_id, kakao_place_id, kakao_name, label, category, memo, lat, lng, coords_fetched_at)
      SELECT t.id, ${kakao.kakaoPlaceId}::text, ${kakao.kakaoName}::text, ${pick.label}::text, ${pick.category}::text, NULL,
        ${coords.lat}::double precision, ${coords.lng}::double precision, now()
      FROM t
      ON CONFLICT (trip_id, kakao_place_id) DO NOTHING
      RETURNING id, label
    ),
    chosen AS (
      SELECT id, label FROM new_place
      UNION ALL
      SELECT p.id, p.label FROM places p JOIN t ON p.trip_id = t.id
      WHERE p.kakao_place_id = ${kakao.kakaoPlaceId}::text
      LIMIT 1
    )`;
}

// createScheduleItemWithNewPlace 의 카카오판. 접근할 수 없거나 고칠 수 없는 여행, 국내 여행이 아니면 아무것도 넣지 않고 null.
export async function createScheduleItemWithNewKakaoPlace(
  userId: string,
  tripId: string,
  input: KakaoScheduleInput,
  kakao: KakaoFound,
  coords: Coords,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  const tripRows = db
    .select({ id: trips.id })
    .from(trips)
    .where(
      and(
        eq(trips.id, tripId),
        eq(trips.kind, "domestic"),
        editableTrips(userId),
        spineWritableSql(userId, tripId),
      ),
    )
    .getSQL();
  const result = await db.execute<{ id: string }>(sql`
    WITH ${chosenKakaoPlaceCtes(tripRows, input.kakao, kakao, coords)}
    INSERT INTO schedule_items (trip_id, date, time, title, place, place_id, memo, for_user_id)
    SELECT ${tripId}::uuid, ${input.date}::date, ${input.time}::time, ${input.title}::text,
      chosen.label, chosen.id, ${input.memo}::text, NULL
    FROM chosen
    RETURNING id`);
  return result.rows[0]?.id ?? null;
}

// updateScheduleItemWithNewPlace 의 카카오판. t 에 "이 일정이 이 여행의 척추이고 고칠 수 있음"과 국내 여행을 함께 건다.
export async function updateScheduleItemWithNewKakaoPlace(
  userId: string,
  tripId: string,
  itemId: string,
  input: KakaoScheduleInput,
  kakao: KakaoFound,
  coords: Coords,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const tripRows = db
    .select({ id: trips.id })
    .from(trips)
    .where(
      and(
        eq(trips.id, tripId),
        eq(trips.kind, "domestic"),
        editableTrips(userId),
        sql`exists (select 1 from ${scheduleItems} where ${scheduleItems.id} = ${itemId}::uuid and ${scheduleItems.tripId} = ${trips.id} and ${scheduleItems.forUserId} is null and ${editableItemSql("schedule_items", userId, tripId)})`,
      ),
    )
    .getSQL();
  const result = await db.execute<{ id: string }>(sql`
    WITH ${chosenKakaoPlaceCtes(tripRows, input.kakao, kakao, coords)}
    UPDATE schedule_items SET
      date = ${input.date}::date,
      time = ${input.time}::time,
      title = ${input.title}::text,
      memo = ${input.memo}::text,
      place = chosen.label,
      place_id = chosen.id,
      updated_at = now()
    FROM chosen
    WHERE schedule_items.id = ${itemId}::uuid AND schedule_items.trip_id = ${tripId}::uuid
    RETURNING schedule_items.id`);
  return result.rows.length > 0;
}

// 바뀐 행이 없으면(없거나 남의 것이거나 id 형식이 틀림, 이을 장소나 "누구"가 조건에 안 맞음) false.
// 장소를 이으면 place 글자는 그 장소의 이름표로, 잇지 않으면 place_id 를 비우고 적은 글자를 그대로 둔다.
// 척추만 고친다(for_user_id IS NULL AND editableItem). 잔뼈 id 를 주면 0행 → false.
export async function updateScheduleItem(
  userId: string,
  tripId: string,
  itemId: string,
  input: ScheduleInput,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;

  if (input.placeId !== null) {
    if (!validIds(input.placeId)) return false;
    // 한 문(update … from places): 일정과 장소가 모두 같은 접근 가능한 여행일 때만 바뀐다.
    const rows = await db
      .update(scheduleItems)
      .set({ ...columnsOf(input), place: places.label, placeId: places.id })
      .from(places)
      .where(
        and(
          spineItemCondition(userId, tripId, itemId),
          placeInAccessibleTrip(userId, tripId, input.placeId),
        ),
      )
      .returning({ id: scheduleItems.id });
    return rows.length > 0;
  }
  const rows = await db
    .update(scheduleItems)
    .set({ ...columnsOf(input), placeId: null })
    .where(spineItemCondition(userId, tripId, itemId))
    .returning({ id: scheduleItems.id });
  return rows.length > 0;
}

// 끝냄은 고칠 수 있는 일정만(editableItem). 기록 여행(#103)의 척추 사본이나 남의 잔뼈는 0행 → false.
const markDone = lazyProxy(() => {
  const userId = sql.placeholder("userId");
  const tripId = sql.placeholder("tripId");
  const itemId = sql.placeholder("itemId");
  return db
    .update(scheduleItems)
    .set({ done: sql<boolean>`${sql.placeholder("done")}::boolean` })
    .where(
      and(itemCondition(userId, tripId, itemId), editableItem(userId, tripId)),
    )
    .returning({ id: scheduleItems.id })
    .prepare("schedule_done_v1");
});

export async function setScheduleItemDone(
  userId: string,
  tripId: string,
  itemId: string,
  done: boolean,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const rows = await markDone.execute({ userId, tripId, itemId, done });
  return rows.length > 0;
}

// 일정 밖으로 옮길 돈의 제목·날짜(#89 §5.4). 제목 = 일정 제목 → 장소 이름표 → 적은 장소 글자 → "지운 일정"
// (일정 밖 항목 이름 상한 EXTRA_TITLE_MAX 로 자름. LEFT 와 입력 검증 모두 글자(코드 포인트) 수), 날짜 = 일정 날짜.
// 일정 지우기와 잔뼈에서 사람이 빠질 때(빼기·스스로 빠지기, #104 §5.4) 같은 규칙을 쓴다.
// where 는 schedule_items(별칭 없음) 조건이고 권한 규칙(item-access)을 담아야 한다. owner = 잔뼈 주인(척추면 NULL).
function moneyMoveSource(where: SQL): SQL {
  return sql`SELECT ${scheduleItems.id} AS id, ${scheduleItems.date} AS date, ${scheduleItems.forUserId} AS owner,
        LEFT(COALESCE(NULLIF(${scheduleItems.title}, ''), lp.label, NULLIF(${scheduleItems.place}, ''), '지운 일정'), ${EXTRA_TITLE_MAX}::integer) AS title
      FROM ${scheduleItems}
      LEFT JOIN ${places} lp ON lp.id = ${scheduleItems.placeId}
      WHERE ${where}`;
}

// #89 §5.4: 일정을 지우면 그 일정의 내 돈 행(누구 것이든)은 일정 밖 항목으로 남기고(제목 = 일정 제목 → 장소 이름표 →
// 적은 장소 글자 → "지운 일정", 날짜 = 일정 날짜), 척추의 모임 행은 지금처럼 FK cascade 로 함께 지운다.
// 잔뼈면 모임 행도 같은 규칙으로 옮긴다(아래, #104 §6. 마이그레이션 0015 의 1) 과 같은 제목·날짜 규칙).
// 남의 내 돈 행을 옮기는 것은 지우는 사람이 볼 수 없어도 하는 시스템 동작이라, 돌려주는 값은 지운 일정 id(d)뿐이다.
// 옮기기는 s(접근 조건을 통과한 일정)가 있을 때만 일어난다. 접근할 수 없는 일정이면 s 가 비어 아무것도 바뀌지 않는다.
//
// 한 문으로 묶어도 옮긴 행이 cascade 로 지워지지 않는 까닭:
// - CTE 들은 같은 스냅숏을 보지만, d 는 schedule_items 만 지우고 budget_items 는 moved 만 건드린다(같은 행을 두 번 쓰지 않음).
// - ON DELETE CASCADE 는 RI 트리거(AFTER ROW)로, 모든 CTE 가 끝난 뒤 문 끝에서 돈다. 그 트리거의
//   `DELETE FROM budget_items WHERE schedule_item_id = $1` 은 명령 카운터를 올린 뒤의 새 스냅숏으로 돌아
//   moved 가 이미 schedule_item_id 를 NULL 로 바꾼 행을 보므로 걸리지 않는다. 남은 척추의 모임 행만 지운다.
// - 개인 지출 저장과 삭제는 여행 잠금을 공유한다. 먼저 저장된 행은 moved가 보고, 삭제 뒤 저장은 일정을 찾지 못한다.
// 잔뼈(s.owner 있음)는 모임 행도 옮긴다: 잔뼈에는 모임 돈이 없어야 하지만, 마이그레이션 적용과 새 배포 READY 사이
// 옛 코드가 붙인 모임 행이 둘째 마이그레이션 전까지 남을 수 있다(#104 §6). cascade 로 지우면 모임 돈이 되돌릴 수 없게 사라진다.
// 고칠 수 있는 일정만 지운다(s 에 editableItem. 기록 여행(#103)의 척추 사본이나 남의 잔뼈면 s 가 비어 아무것도 안 바뀜).
export async function deleteScheduleItem(
  userId: string,
  tripId: string,
  itemId: string,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const result = await executeTripBudgetWrite<{ id: string }>(
    userId,
    tripId,
    sql`
    WITH s AS (${moneyMoveSource(and(itemCondition(userId, tripId, itemId), editableItem(userId, tripId)) as SQL)}),
    moved AS (
      UPDATE budget_items
      SET schedule_item_id = NULL, title = s.title, date = s.date, updated_at = now()
      FROM s
      WHERE budget_items.schedule_item_id = s.id
        AND (budget_items.owner_user_id IS NOT NULL OR s.owner IS NOT NULL)
      RETURNING budget_items.id
    ),
    d AS (
      DELETE FROM schedule_items WHERE id IN (SELECT id FROM s) RETURNING id
    )
    SELECT id FROM d`,
  );
  return result.rows.length > 0;
}

// --- 잔뼈(#104 §5.4, §5.7) ---
// 잔뼈 = for_user_id 가 주인(만든 사람)인 일정. 주인과 schedule_item_people 에 더해진 사람만 본다.
// 주인은 늘 쓰는 사람 본인이다(입력으로 받지 않음). 모두의 장소(places)를 잇지 않고(place_id 늘 NULL) 장소 값을
// 잔뼈 칸(place·place_google_id·좌표)에 적는다. 순서(position)는 저장하지 않는다(늘 NULL, §5.5).

// 잔뼈에 적을 Google 또는 카카오 장소(#287, 둘 중 하나만). 좌표는 서버가 Google(카카오 다시 검색)에서 받은 값만.
export type BonePlace = {
  googlePlaceId: string | null;
  kakaoPlaceId: string | null;
  label: string;
  lat: number | null;
  lng: number | null;
  fetchedAt: Date;
};

// 잔뼈에 적을 장소 id 가 여행 종류와 맞는지(#287). 국내 여행에는 카카오 id 만, 해외·기존 여행에는 Google id 만.
// Action 이 placeSourceFit 으로 먼저 막고 SQL 이 한 번 더 막는다. 적는 id 가 없으면(글자만·장소 지우기) 조건 없음.
// notDomesticTrip 과 같은 제약: trips 를 별칭 없이 FROM 에 둔 문(또는 하위 쿼리)에서만 쓴다.
function boneProviderFits(place: BonePlace): SQL | undefined {
  return and(
    place.googlePlaceId !== null ? notDomesticTrip() : undefined,
    place.kakaoPlaceId !== null ? eq(trips.kind, "domestic") : undefined,
  );
}

// 잔뼈에 더할 수 있는 사람 수 상한(여행 사람 상한 21명 - 주인).
export const MAX_SCHEDULE_ITEM_PEOPLE = 20;

// 잔뼈 넣기 = 여행 접근(§5.2. 기록 여행(#103)도 됨: 기록의 주인 = 나 = 잔뼈 주인). 한 문(insert … select).
// copyFromPlaceId 면 같은 문에서 이 여행의 그 장소 값을 잔뼈 칸에 복사한다(없거나 다른 여행 장소면 0행 → null).
// 아니면 place(Google·카카오 장소) 또는 적은 글자(input.place)를 적는다. input.placeId·input.google·input.kakao 는 보지 않는다(액션이 풀어 줌).
export async function createBoneItem(
  userId: string,
  tripId: string,
  input: ScheduleInput,
  place: BonePlace | null,
  copyFromPlaceId: string | null,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  if (copyFromPlaceId !== null && !validIds(copyFromPlaceId)) return null;
  const source =
    copyFromPlaceId !== null
      ? sql`${trips} JOIN ${places} lp ON lp.trip_id = ${trips.id} AND lp.id = ${copyFromPlaceId}::uuid`
      : sql`${trips}`;
  const placeValues =
    copyFromPlaceId !== null
      ? sql`lp.label, lp.google_place_id, lp.kakao_place_id, lp.lat, lp.lng, lp.coords_fetched_at`
      : place !== null
        ? sql`${place.label}::text, ${place.googlePlaceId}::text, ${place.kakaoPlaceId}::text, ${place.lat}::double precision,
            ${place.lng}::double precision, ${place.fetchedAt.toISOString()}::timestamptz`
        : sql`${input.place}::text, NULL::text, NULL::text, NULL::double precision, NULL::double precision, NULL::timestamptz`;
  // 고른 장소 id 를 적을 때만 여행 종류를 함께 본다(복사는 이 여행의 장소라 이미 맞다).
  const fits =
    copyFromPlaceId === null && place !== null
      ? boneProviderFits(place)
      : undefined;
  const result = await executeTripBudgetWrite<{ id: string }>(
    userId,
    tripId,
    sql`
    INSERT INTO schedule_items (trip_id, date, time, title, memo, place_id, position, for_user_id,
      place, place_google_id, place_kakao_id, place_lat, place_lng, place_coords_fetched_at)
    SELECT ${trips.id}, ${input.date}::date, ${input.time}::time, ${input.title}::text, ${input.memo}::text,
      NULL::uuid, NULL::integer, ${userId}::text, ${placeValues}
    FROM ${source}
    WHERE ${trips.id} = ${tripId}::uuid AND ${accessibleTrips(userId)}${fits ? sql` AND ${fits}` : sql``}
    RETURNING id`,
  );
  return result.rows[0]?.id ?? null;
}

// 잔뼈 고치기 = 주인만(editableItem 의 잔뼈 갈래). 대상이 잔뼈인지(for_user_id IS NOT NULL)는 구조 조건으로 함께 건다.
// place: BonePlace = 그 Google(카카오) 장소로, null = 장소를 지우고 적은 글자(input.place, 비면 장소 없음)로,
// "keep" = 장소 칸(place 와 잔뼈 장소 칸 넷)을 그대로. copyFromPlaceId 면 이 여행 장소 값을 같은 문에서 복사한다.
// place_id·position·for_user_id 는 쓰지 않는다. 바뀐 행이 없으면 false.
export async function updateBoneItem(
  userId: string,
  tripId: string,
  itemId: string,
  input: ScheduleInput,
  place: BonePlace | null | "keep",
  copyFromPlaceId: string | null,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const target = and(
    itemCondition(userId, tripId, itemId),
    editableItem(userId, tripId),
    isNotNull(scheduleItems.forUserId),
  ) as SQL;
  const base = {
    date: input.date,
    time: input.time,
    title: input.title,
    memo: input.memo,
    // 잔뼈는 place_id·position 이 늘 NULL(배포 사이 옛 코드가 만든 행은 첫 고침에서 정리).
    placeId: null,
    position: null,
  };
  if (copyFromPlaceId !== null) {
    if (!validIds(copyFromPlaceId)) return false;
    const rows = await db
      .update(scheduleItems)
      .set({
        ...base,
        place: places.label,
        placeGoogleId: places.googlePlaceId,
        placeKakaoId: places.kakaoPlaceId,
        placeLat: places.lat,
        placeLng: places.lng,
        placeCoordsFetchedAt: places.coordsFetchedAt,
      })
      .from(places)
      .where(
        and(target, placeInAccessibleTrip(userId, tripId, copyFromPlaceId)),
      )
      .returning({ id: scheduleItems.id });
    return rows.length > 0;
  }
  const placeColumns =
    place === "keep"
      ? {}
      : place === null
        ? {
            place: input.place,
            placeGoogleId: null,
            placeKakaoId: null,
            placeLat: null,
            placeLng: null,
            placeCoordsFetchedAt: null,
          }
        : {
            place: place.label,
            // 둘 중 하나만 값이 있다(한 출처만, #287).
            placeGoogleId: place.googlePlaceId,
            placeKakaoId: place.kakaoPlaceId,
            placeLat: place.lat,
            placeLng: place.lng,
            placeCoordsFetchedAt: place.fetchedAt,
          };
  // 고른 장소 id 를 적을 때만 여행 종류를 함께 본다(UPDATE 에 trips 가 없어 하위 쿼리로).
  const fits =
    place !== "keep" && place !== null ? boneProviderFits(place) : undefined;
  const rows = await db
    .update(scheduleItems)
    .set({ ...base, ...placeColumns })
    .where(
      fits
        ? and(
            target,
            inArray(
              scheduleItems.tripId,
              db.select({ id: trips.id }).from(trips).where(fits),
            ),
          )
        : target,
    )
    .returning({ id: scheduleItems.id });
  return rows.length > 0;
}

// 이 여행에서 내가 볼 수 있는 잔뼈(visibleItem)의 "같이 갈 사람" 행. 접근할 수 없으면 빈 목록.
export async function listScheduleItemPeople(
  userId: string,
  tripId: string,
): Promise<{ itemId: string; userId: string }[]> {
  if (!validIds(tripId)) return [];
  return db
    .select({
      itemId: scheduleItemPeople.scheduleItemId,
      userId: scheduleItemPeople.userId,
    })
    .from(scheduleItemPeople)
    .innerJoin(
      scheduleItems,
      eq(scheduleItems.id, scheduleItemPeople.scheduleItemId),
    )
    .where(and(inAccessibleTrip(userId, tripId), visibleItem(userId)))
    .orderBy(asc(scheduleItemPeople.createdAt), asc(scheduleItemPeople.userId));
}

// 잔뼈의 "같이 갈 사람"을 이 목록으로 바꾼다. 대상이 내가 고칠 수 있는 잔뼈(editableItem + 잔뼈)일 때만, 한 문(CTE).
// 넣는 사람 = 목록 중 이 여행의 주인·함께하는 사람이고 잔뼈 주인이 아닌 사람(나머지는 조용히 버림).
// 목록에서 빠진 사람의 행은 지우고, 그 사람들의 이 잔뼈 내 돈은 일정 밖으로 옮긴다(제목·날짜 = moneyMoveSource,
// 금액 그대로. 볼 수 없는 일정에 붙은 돈이 남지 않게, §5.4). 중복을 빼고 상한을 넘으면 아무것도 바꾸지 않고 false.
// 대상이 내 잔뼈면(바뀐 것이 없어도) true.
export async function setScheduleItemPeople(
  userId: string,
  tripId: string,
  itemId: string,
  peopleIds: string[],
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const unique = [...new Set(peopleIds.filter((id) => typeof id === "string"))];
  if (unique.length > MAX_SCHEDULE_ITEM_PEOPLE) return false;
  const list =
    unique.length === 0
      ? sql`ARRAY[]::text[]`
      : sql`ARRAY[${sql.join(
          unique.map((id) => sql`${id}::text`),
          sql`, `,
        )}]::text[]`;
  const target = and(
    itemCondition(userId, tripId, itemId),
    editableItem(userId, tripId),
    isNotNull(scheduleItems.forUserId),
  ) as SQL;
  const result = await executeTripBudgetWrite<{ id: string }>(
    userId,
    tripId,
    sql`
    WITH target AS (${moneyMoveSource(target)}),
    wanted AS (
      SELECT DISTINCT w.id AS user_id
      FROM unnest(${list}) AS w(id) CROSS JOIN target
      WHERE w.id <> target.owner
        AND (EXISTS (SELECT 1 FROM trips t WHERE t.id = ${tripId}::uuid AND t.user_id = w.id)
          OR EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = ${tripId}::uuid AND m.user_id = w.id))
    ),
    removed AS (
      DELETE FROM schedule_item_people sip USING target
      WHERE sip.schedule_item_id = target.id
        AND NOT EXISTS (SELECT 1 FROM wanted WHERE wanted.user_id = sip.user_id)
      RETURNING sip.user_id
    ),
    moved AS (
      UPDATE budget_items b
      SET schedule_item_id = NULL, title = target.title, date = target.date, updated_at = now()
      FROM target, removed
      WHERE b.schedule_item_id = target.id AND b.owner_user_id = removed.user_id
      RETURNING b.id
    ),
    added AS (
      INSERT INTO schedule_item_people (schedule_item_id, user_id)
      SELECT target.id, wanted.user_id FROM target CROSS JOIN wanted
      ON CONFLICT DO NOTHING
      RETURNING user_id
    )
    SELECT id FROM target`,
  );
  return result.rows.length > 0;
}

// 남의 잔뼈에서 스스로 빠진다: 볼 수 있는 잔뼈(visibleItem)에서 내 사람 행을 지우고, 내 이 잔뼈 내 돈을 일정 밖으로
// (setScheduleItemPeople 의 빼기와 같은 규칙). 한 문. 내 행이 없으면(사람이 아님, 내 잔뼈, 척추) 아무것도 바꾸지 않고 false.
export async function leaveScheduleItem(
  userId: string,
  tripId: string,
  itemId: string,
): Promise<boolean> {
  if (!validIds(tripId, itemId)) return false;
  const target = and(
    itemCondition(userId, tripId, itemId),
    visibleItem(userId),
    isNotNull(scheduleItems.forUserId),
  ) as SQL;
  const result = await executeTripBudgetWrite<{ user_id: string }>(
    userId,
    tripId,
    sql`
    WITH target AS (${moneyMoveSource(target)}),
    removed AS (
      DELETE FROM schedule_item_people sip USING target
      WHERE sip.schedule_item_id = target.id AND sip.user_id = ${userId}::text
      RETURNING sip.user_id
    ),
    moved AS (
      UPDATE budget_items b
      SET schedule_item_id = NULL, title = target.title, date = target.date, updated_at = now()
      FROM target, removed
      WHERE b.schedule_item_id = target.id AND b.owner_user_id = removed.user_id
      RETURNING b.id
    )
    SELECT user_id FROM removed`,
  );
  return result.rows.length > 0;
}

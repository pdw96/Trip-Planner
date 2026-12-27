import "server-only";
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { type Place, places, scheduleItems, trips } from "@/db/schema";
import { isUuid } from "@/lib/ids";
import type { PlaceCategory, PlaceInput } from "@/lib/place-input";
import type { SeenRegion } from "@/lib/region-confirm";
import type { FetchedRegion, RegionIds } from "@/lib/region-ids";
import { accessibleTrips, editableTrips, notDomesticTrip } from "./trips";

// 장소 쿼리. 여행 접근은 trips.ts 의 accessibleTrips 조건 하나로만 판단한다(schedule-items.ts 와 같은 방식).
// 소유권 확인은 읽기·쓰기 문 자체의 where 조건으로 한다(확인과 쓰기 사이에 다른 요청이 끼지 않게. neon-http 때부터의 방식, pg 로 바꾼 뒤에도 유지 #146).

type Coords = { lat: number; lng: number };

// 새 장소에 넣는 지역 칸(#133). checked=false(일시적 실패)면 비워 두고 지도 칸 로더가 나중에 다시 묻는다.
// byUser 면 넣는 양식에서 사람이 본 지역이라 출처가 'user'(#247, 자동 채우기가 덮어쓰지 않고 네이버 검색어에 쓴다).
export function regionColumns(region: FetchedRegion) {
  return region.checked
    ? {
        countryPlaceId: region.ids.countryPlaceId,
        regionPlaceId: region.ids.regionPlaceId,
        cityPlaceId: region.ids.cityPlaceId,
        regionSource: region.byUser ? ("user" as const) : ("google" as const),
        regionCheckedAt: new Date(),
      }
    : {
        countryPlaceId: null,
        regionPlaceId: null,
        cityPlaceId: null,
        regionSource: null,
        regionCheckedAt: null,
      };
}

const DUPLICATE_CONSTRAINT = "places_trip_google_place_idx";
const KAKAO_DUPLICATE_CONSTRAINT = "places_trip_kakao_place_idx";

// 한 여행에 넣을 수 있는 장소 수. 장소마다 Google 호출(넣기·30일 갱신·하루 동선의 Place Details)이 생기므로 상한을 둔다.
export const MAX_PLACES_PER_TRIP = 100;

// 이 사용자가 접근할 수 있는 여행 tripId 의 id 목록(서브쿼리).
function accessibleTripIds(userId: string) {
  return db.select({ id: trips.id }).from(trips).where(accessibleTrips(userId));
}

// 이 사용자가 접근할 수 있는 여행 tripId 의 장소.
function placeInAccessibleTrip(userId: string, tripId: string): SQL {
  return and(
    eq(places.tripId, tripId),
    inArray(places.tripId, accessibleTripIds(userId)),
  ) as SQL;
}

// 장소 id 와 여행 id 를 함께 묶는다. 내 여행 id 와 남의 장소 id 를 섞어 보내도 걸리지 않는다.
function placeCondition(userId: string, tripId: string, placeId: string): SQL {
  return and(
    eq(places.id, placeId),
    placeInAccessibleTrip(userId, tripId),
  ) as SQL;
}

// 쓰기용 짝: 기록 여행(#103)을 뺀 여행만. 기록의 장소는 사본이라 넣기·고치기·지우기를 막는다.
// 읽기(listPlaces 등)와 좌표 갱신(setPlaceCoords, 시스템 동작)은 위의 accessible 쪽을 그대로 쓴다.
function editableTripIds(userId: string) {
  return db.select({ id: trips.id }).from(trips).where(editableTrips(userId));
}

function editablePlaceCondition(
  userId: string,
  tripId: string,
  placeId: string,
): SQL {
  return and(
    eq(places.id, placeId),
    eq(places.tripId, tripId),
    inArray(places.tripId, editableTripIds(userId)),
  ) as SQL;
}

function validIds(...ids: string[]): boolean {
  return ids.every(isUuid);
}

// Postgres 유니크 위반(23505) 중 "같은 여행에 같은 Google(또는 카카오) 장소" 제약만 중복으로 본다.
// pg 오류가 그대로 오거나 Drizzle 이 감싸 cause 에 담아 온다.
function isDuplicatePlaceError(
  err: unknown,
  constraintName: string = DUPLICATE_CONSTRAINT,
): boolean {
  const candidates = [err, (err as { cause?: unknown } | null)?.cause];
  return candidates.some((e) => {
    if (typeof e !== "object" || e === null) return false;
    const { code, constraint } = e as { code?: unknown; constraint?: unknown };
    return code === "23505" && constraint === constraintName;
  });
}

// 한 화면 요청 안에서 지도 칸과 일정 칸이 같은 결과를 나눠 쓰도록 cache 로 감싼다(요청마다 새로 묻는다).
export const listPlaces = cache(
  async (userId: string, tripId: string): Promise<Place[]> => {
    if (!validIds(tripId)) return [];
    return db
      .select()
      .from(places)
      .where(placeInAccessibleTrip(userId, tripId))
      .orderBy(asc(places.createdAt), asc(places.id));
  },
);

// 이 사용자가 접근할 수 있는 여행 tripId 의 장소 수. 넣기 전에 상한을 확인하는 데 쓴다(Google 을 부르기 전에).
export async function countPlaces(
  userId: string,
  tripId: string,
): Promise<number> {
  if (!validIds(tripId)) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(places)
    .where(placeInAccessibleTrip(userId, tripId));
  return row?.n ?? 0;
}

// 이 사용자가 접근할 수 있는 여행 tripId 에 같은 Google 장소가 있으면 그 장소 id. 없거나 id 형식이 틀리면 null.
// 일정 양식에서 고른 Google 장소가 이미 '가 볼 곳'에 있는지 볼 때 쓴다(#35, Google 을 부르기 전에).
export async function findPlaceIdByGoogleId(
  userId: string,
  tripId: string,
  googlePlaceId: string,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(
      and(
        eq(places.googlePlaceId, googlePlaceId),
        placeInAccessibleTrip(userId, tripId),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

// 새 장소 행(insert … select 의 열). drizzle 은 insert … select 의 열을 테이블 정의 순서대로 모두 받으므로
// 순서는 schema.ts 의 places 와 같게 둔다. places 에 칸을 더하면 여기 한 곳에 더한다(createPlace·createKakaoPlace 가 함께 쓴다).
type RegionValues = {
  countryPlaceId: string | null;
  regionPlaceId: string | null;
  cityPlaceId: string | null;
  regionSource: string | null;
  regionCheckedAt: Date | null;
};

const NO_REGION: RegionValues = {
  countryPlaceId: null,
  regionPlaceId: null,
  cityPlaceId: null,
  regionSource: null,
  regionCheckedAt: null,
};

function insertedPlaceRow(v: {
  googlePlaceId: string | null;
  kakaoPlaceId: string | null;
  kakaoName: string | null;
  label: string;
  category: PlaceCategory;
  memo: string | null;
  coords: Coords;
  region: RegionValues;
}) {
  return {
    id: sql<string>`gen_random_uuid()`.as("id"),
    tripId: trips.id,
    googlePlaceId: sql<string | null>`${v.googlePlaceId}::text`.as(
      "google_place_id",
    ),
    kakaoPlaceId: sql<string | null>`${v.kakaoPlaceId}::text`.as(
      "kakao_place_id",
    ),
    kakaoName: sql<string | null>`${v.kakaoName}::text`.as("kakao_name"),
    // 시군구 코드·못 찾은 횟수(#287 ③)는 넣을 때 비운다(지도 칸 로더가 채운다).
    krSggCode: sql<string | null>`NULL::text`.as("kr_sgg_code"),
    kakaoMisses: sql<number | null>`NULL::smallint`.as("kakao_misses"),
    label: sql<string>`${v.label}::text`.as("label"),
    lat: sql<number>`${v.coords.lat}::double precision`.as("lat"),
    lng: sql<number>`${v.coords.lng}::double precision`.as("lng"),
    coordsFetchedAt: sql<Date>`now()`.as("coords_fetched_at"),
    category: sql<string>`${v.category}::text`.as("category"),
    memo: sql<string | null>`${v.memo}::text`.as("memo"),
    countryPlaceId: sql<string | null>`${v.region.countryPlaceId}::text`.as(
      "country_place_id",
    ),
    regionPlaceId: sql<string | null>`${v.region.regionPlaceId}::text`.as(
      "region_place_id",
    ),
    cityPlaceId: sql<string | null>`${v.region.cityPlaceId}::text`.as(
      "city_place_id",
    ),
    regionSource: sql<string | null>`${v.region.regionSource}::text`.as(
      "region_source",
    ),
    regionCheckedAt:
      sql<Date | null>`${v.region.regionCheckedAt?.toISOString() ?? null}::timestamptz`.as(
        "region_checked_at",
      ),
    createdAt: sql<Date>`now()`.as("created_at"),
    updatedAt: sql<Date>`now()`.as("updated_at"),
  };
}

// 모두의 것을 고칠 수 있는 여행(editableTrips)일 때만 넣는다. 권한 확인과 넣기를 한 문(insert … select)으로 해,
// 확인 직후 보기만으로 바뀐 사람의 요청이 넣지 못하게 한다(#104). 좌표는 서버가 Google 에서 받은 값만 받는다.
// 기록 여행(#103)과 보기만(#104)은 장소를 넣지 않는다(0행 → "not_found").
// 국내 여행(#287)에는 Google 장소를 넣지 않는다(notDomesticTrip, 0행 → "not_found". Action 이 먼저 막고 SQL 이 한 번 더).
export async function createPlace(
  userId: string,
  tripId: string,
  input: PlaceInput,
  coords: Coords,
  region: FetchedRegion,
): Promise<
  { ok: true; id: string } | { ok: false; reason: "not_found" | "duplicate" }
> {
  if (!validIds(tripId)) return { ok: false, reason: "not_found" };
  try {
    const [row] = await db
      .insert(places)
      .select(
        db
          .select(
            insertedPlaceRow({
              googlePlaceId: input.googlePlaceId,
              kakaoPlaceId: null,
              kakaoName: null,
              label: input.label,
              category: input.category,
              memo: input.memo,
              coords,
              region: regionColumns(region),
            }),
          )
          .from(trips)
          .where(
            and(eq(trips.id, tripId), editableTrips(userId), notDomesticTrip()),
          ),
      )
      .returning({ id: places.id });
    if (!row) return { ok: false, reason: "not_found" };
    return { ok: true, id: row.id };
  } catch (err) {
    if (isDuplicatePlaceError(err)) return { ok: false, reason: "duplicate" };
    throw err;
  }
}

// 이 사용자가 접근할 수 있는 여행 tripId 에 같은 카카오 장소가 있으면 그 장소 id. 없거나 id 형식이 틀리면 null(#287).
export async function findPlaceIdByKakaoId(
  userId: string,
  tripId: string,
  kakaoPlaceId: string,
): Promise<string | null> {
  if (!validIds(tripId)) return null;
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .where(
      and(
        eq(places.kakaoPlaceId, kakaoPlaceId),
        placeInAccessibleTrip(userId, tripId),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

// 국내 여행(#287)의 카카오 장소 넣기. createPlace 와 같이 권한 확인과 넣기를 한 문(insert … select)으로 하고,
// 여행 종류가 국내(trips.kind = 'domestic')인 것도 같은 문에서 본다(해외·기존 여행에는 카카오 장소를 넣지 않는다).
// 좌표·카카오 이름은 서버가 카카오 검색을 다시 불러 받은 값만 받는다. 지역 칸은 비운다(③ 에서 정한다).
// 고칠 수 없는 여행(기록 #103·보기만 #104)·남의 여행·국내 아닌 여행은 0행 → "not-found".
export async function createKakaoPlace(
  userId: string,
  tripId: string,
  input: Omit<PlaceInput, "googlePlaceId">,
  kakao: { kakaoPlaceId: string; kakaoName: string },
  coords: Coords,
): Promise<
  { ok: true; id: string } | { ok: false; reason: "duplicate" | "not-found" }
> {
  if (!validIds(tripId)) return { ok: false, reason: "not-found" };
  try {
    const [row] = await db
      .insert(places)
      .select(
        db
          .select(
            insertedPlaceRow({
              googlePlaceId: null,
              kakaoPlaceId: kakao.kakaoPlaceId,
              kakaoName: kakao.kakaoName,
              label: input.label,
              category: input.category,
              memo: input.memo,
              coords,
              region: NO_REGION,
            }),
          )
          .from(trips)
          .where(
            and(
              eq(trips.id, tripId),
              eq(trips.kind, "domestic"),
              editableTrips(userId),
            ),
          ),
      )
      .returning({ id: places.id });
    if (!row) return { ok: false, reason: "not-found" };
    return { ok: true, id: row.id };
  } catch (err) {
    if (isDuplicatePlaceError(err, KAKAO_DUPLICATE_CONSTRAINT)) {
      return { ok: false, reason: "duplicate" };
    }
    throw err;
  }
}

// 바뀐 행이 없으면(없거나 남의 것이거나 id 형식이 틀림) false.
// 이름표가 바뀌면 같은 여행에서 이 장소에 이어진 일정의 place 글자도 새 이름표로 바꾼다.
// 둘을 한 문(데이터를 바꾸는 CTE)으로 묶어, 장소 행이 바뀐 경우에만 일정 글자도 바뀐다. 두 쪽 모두 접근 조건을 건다.
// 기록 여행(#103)은 장소가 사본이고 보기만(#104)은 권한이 없어 고치지 않는다(두 쪽 모두 editable 조건, 0행 → false).
// undefined 인 칸은 고치지 않는다(#347).
// region 이 있으면 사용자가 고른 지역으로 같은 UPDATE 에서 바꾼다(#133, 출처 'user' → 자동 채우기가 덮어쓰지 않음).
// 지역 ID 가 표에 있고 서로 맞는지는 호출하는 쪽이 검증했다.
export async function updatePlace(
  userId: string,
  tripId: string,
  placeId: string,
  input: {
    label: string | undefined;
    category: PlaceCategory | undefined;
    memo: string | null | undefined;
    region: RegionIds | null;
  },
): Promise<boolean> {
  if (!validIds(tripId, placeId)) return false;
  const regionSet = input.region
    ? {
        countryPlaceId: input.region.countryPlaceId,
        regionPlaceId: input.region.regionPlaceId,
        cityPlaceId: input.region.cityPlaceId,
        regionSource: "user",
        regionCheckedAt: new Date(),
      }
    : {};
  const updatedPlace = db.$with("updated_place").as(
    db
      .update(places)
      .set({
        // 자기 값을 다시 쓴다: 고칠 칸이 하나도 없어도 문이 되고, 권한은 아래 조건이 본다.
        label: input.label ?? sql`${places.label}`,
        category: input.category,
        memo: input.memo,
        ...regionSet,
      })
      .where(editablePlaceCondition(userId, tripId, placeId))
      .returning({ id: places.id }),
  );
  const updatedItems = db.$with("updated_items").as(
    db
      .update(scheduleItems)
      .set({ place: input.label ?? sql`${scheduleItems.place}` })
      .where(
        and(
          input.label === undefined ? sql`false` : undefined,
          inArray(
            scheduleItems.placeId,
            db.select({ id: updatedPlace.id }).from(updatedPlace),
          ),
          eq(scheduleItems.tripId, tripId),
          inArray(scheduleItems.tripId, editableTripIds(userId)),
          // 척추만(#104). 잔뼈는 장소를 잇지 않지만 배포 사이 옛 코드가 이은 잔뼈가 남을 수 있다.
          isNull(scheduleItems.forUserId),
        ),
      )
      .returning({ id: scheduleItems.id }),
  );
  const rows = await db
    .with(updatedPlace, updatedItems)
    .select({ id: updatedPlace.id })
    .from(updatedPlace);
  return rows.length > 0;
}

// 자동 지역을 사람이 한 번에 확인(#109). 화면이 보여 준 값(seen)과 DB 값이 셋 다 같고 아직 'google' 인 행만
// 출처를 'user' 로 바꾼다(ID 는 그대로). 그 사이 자동 채우기·다른 사람이 바꾼 행은 건드리지 않는다.
// 고칠 수 있는 여행만(기록 여행·보기만은 0행). 바뀐 행 수를 돌려준다.
export async function confirmPlaceRegions(
  userId: string,
  tripId: string,
  seen: readonly SeenRegion[],
): Promise<number> {
  if (!validIds(tripId) || seen.length === 0) return 0;
  if (!seen.every((s) => isUuid(s.placeId))) return 0;
  const matches = or(
    ...seen.map(
      (s) =>
        sql`(${places.id} = ${s.placeId}::uuid and ${places.countryPlaceId} is not distinct from ${s.countryPlaceId}::text and ${places.regionPlaceId} is not distinct from ${s.regionPlaceId}::text and ${places.cityPlaceId} is not distinct from ${s.cityPlaceId}::text)`,
    ),
  );
  const rows = await db
    .update(places)
    .set({ regionSource: "user", regionCheckedAt: new Date() })
    .where(
      and(
        eq(places.tripId, tripId),
        inArray(places.tripId, editableTripIds(userId)),
        eq(places.regionSource, "google"),
        matches,
      ),
    )
    .returning({ id: places.id });
  return rows.length;
}

// 이어진 일정은 place_id 가 null 이 되고(place 글자는 남음), 기준점(숙소) 행은 남고 place_id 만 비워져 그날부터 숙소 없음이 된다(FK set null, #118).
// 기록 여행(#103)은 장소가 사본이고 보기만(#104)은 권한이 없어 지우지 않는다(editablePlaceCondition, 0행 → false).
export async function deletePlace(
  userId: string,
  tripId: string,
  placeId: string,
): Promise<boolean> {
  if (!validIds(tripId, placeId)) return false;
  const rows = await db
    .delete(places)
    .where(editablePlaceCondition(userId, tripId, placeId))
    .returning({ id: places.id });
  return rows.length > 0;
}

// 지역 자동 채우기(#133, 지도 칸 로더). 좌표 갱신과 같은 조건(접근 가능한 여행, 시스템 동작)에
// 사용자가 고른 행은 건드리지 않는 조건을 더한다. checked=false(일시적 실패)면 지역은 그대로 두고 물은 시각만 쓴다(하루 뒤 다시).
export async function setPlaceRegion(
  userId: string,
  tripId: string,
  placeId: string,
  region: FetchedRegion,
  checkedAt: Date,
): Promise<void> {
  if (!validIds(tripId, placeId)) return;
  const set = region.checked
    ? {
        countryPlaceId: region.ids.countryPlaceId,
        regionPlaceId: region.ids.regionPlaceId,
        cityPlaceId: region.ids.cityPlaceId,
        regionSource: "google",
        regionCheckedAt: checkedAt,
      }
    : { regionCheckedAt: checkedAt };
  // 일시적 실패는 아직 Google 답이 없는 행(source 없음)에만 시각을 쓴다. 이미 Google 답이 있는 행(주변 점 다시 묻기)은
  // 시각을 그대로 두어 다음 방문에 다시 묻는다.
  await db
    .update(places)
    .set(set)
    .where(
      and(
        placeCondition(userId, tripId, placeId),
        region.checked
          ? sql`${places.regionSource} is distinct from 'user'`
          : sql`${places.regionSource} is null`,
      ),
    );
}

// 30일 좌표 갱신용. 다른 쓰기와 같이 장소 id·여행 id·접근 가능한 여행을 한 조건으로 묶는다.
// coords 가 null 이면(갱신 실패) 좌표를 비운다. 받은 시각은 fetchedAt 으로 둔다(호출하는 쪽이 경우에 따라 정한다).
export async function setPlaceCoords(
  userId: string,
  tripId: string,
  placeId: string,
  coords: Coords | null,
  fetchedAt: Date,
): Promise<void> {
  if (!validIds(tripId, placeId)) return;
  await db
    .update(places)
    .set({
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      coordsFetchedAt: fetchedAt,
    })
    .where(placeCondition(userId, tripId, placeId));
}

// 카카오 좌표 새로 받기(#287 ③, 지도 칸 로더의 시스템 동작 — setPlaceCoords 와 같은 조건). 조회한 카카오 장소가 지금도 그 행의
// 장소일 때만 쓴다. 찾음: 좌표·카카오 이름·받은 시각, 못 찾은 횟수를 0 으로. 좌표가 바뀌었으면(moved) 시군구도 비워 다시 묻게 한다.
// 못 찾음: 좌표는 두고 횟수 + 1, 받은 시각(하루 뒤 다시). 실패: 받은 시각만.
export async function setKakaoPlaceRefresh(
  userId: string,
  tripId: string,
  placeId: string,
  kakaoPlaceId: string,
  update:
    | {
        kind: "found";
        name: string;
        lat: number;
        lng: number;
        moved: boolean;
        fetchedAt: Date;
      }
    | { kind: "miss" | "failed"; fetchedAt: Date },
): Promise<void> {
  if (!validIds(tripId, placeId)) return;
  const set =
    update.kind === "found"
      ? {
          kakaoName: update.name,
          lat: update.lat,
          lng: update.lng,
          coordsFetchedAt: update.fetchedAt,
          kakaoMisses: null,
          ...(update.moved ? { krSggCode: null, regionCheckedAt: null } : {}),
        }
      : update.kind === "miss"
        ? {
            coordsFetchedAt: update.fetchedAt,
            kakaoMisses: sql`coalesce(${places.kakaoMisses}, 0) + 1`,
          }
        : { coordsFetchedAt: update.fetchedAt };
  await db
    .update(places)
    .set(set)
    .where(
      and(
        placeCondition(userId, tripId, placeId),
        eq(places.kakaoPlaceId, kakaoPlaceId),
      ),
    );
}

// 카카오 장소의 시군구 코드(#287 ③, 지도 칸 로더의 after()). sggCode undefined = 묻기 실패라 물은 시각만 쓴다(하루 뒤 다시).
// null = 행정구역 없음(바다 등). 좌표를 물은 뒤 좌표가 바뀐 행(새로 받기와 겹침)은 쓰지 않는다.
export async function setPlaceKrSggCode(
  userId: string,
  tripId: string,
  placeId: string,
  at: { lat: number; lng: number },
  sggCode: string | null | undefined,
  checkedAt: Date,
): Promise<void> {
  if (!validIds(tripId, placeId)) return;
  await db
    .update(places)
    .set(
      sggCode === undefined
        ? { regionCheckedAt: checkedAt }
        : { krSggCode: sggCode, regionCheckedAt: checkedAt },
    )
    .where(
      and(
        placeCondition(userId, tripId, placeId),
        isNotNull(places.kakaoPlaceId),
        eq(places.lat, at.lat),
        eq(places.lng, at.lng),
      ),
    );
}

// 여행 한 줄(#134)이 세는 장소. 모두의 일정(for_user_id IS NULL, 장소 있음, 날짜가 여행 기간 안)과
// 밤 숙소(start_date 가 기간 안이거나 첫날에 걸리는 행. 단 효력 날짜가 끝날 이상이면 밤이 아니므로 뺀다 —
// day-route.ts basesForDay 가 마지막 날 끝점 숙소를 두지 않는 것과 같다. 하루짜리 여행은 숙소를 세지 않는다). 잔뼈·'가 볼 곳'만 있는 장소는 세지 않는다.
// 숙소의 "첫날에 걸리는 행"은 place_id 가 NULL 인 행까지 포함해 첫날 이하 최대 start_date 를 고른 뒤 장소가 있을 때만 센다
// (NULL 행 = 이날부터 숙소 없음). 숙소 행의 date 는 greatest(start_date, 여행 start_date).
// 카카오 장소(#287 ③)는 Google 지역 칸이 비어 있고 kr_sgg_code 로 센다(trip-regions.ts 의 toStop → placeRegionIds).
export type CountedPlaceRow = {
  tripId: string;
  date: string;
  lodging: boolean;
  placeId: string;
  kakaoPlaceId: string | null;
  krSggCode: string | null;
} & RegionIds;

type RawRow = {
  trip_id: string;
  date: string;
  lodging: boolean;
  place_id: string;
  country_place_id: string | null;
  region_place_id: string | null;
  city_place_id: string | null;
  kakao_place_id: string | null;
  kr_sgg_code: string | null;
};

// 정렬: 여행 → 날짜 → 일정 먼저(숙소 뒤) → position NULLS LAST → time NULLS LAST → created_at → id.
// 형식이 틀린 여행 id 는 쿼리 전에 거르고, 나머지는 accessibleTrips(userId) 안으로 좁힌다. 빈 목록은 쿼리하지 않는다.
export async function listCountedPlaces(
  userId: string,
  tripIds: readonly string[],
): Promise<CountedPlaceRow[]> {
  const ids = tripIds.filter(isUuid);
  if (ids.length === 0) return [];
  const idList = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute<RawRow>(sql`
    SELECT trip_id, date, lodging, place_id, country_place_id, region_place_id, city_place_id,
      kakao_place_id, kr_sgg_code
    FROM (
      SELECT trips.id AS trip_id, si.date::text AS date, false AS lodging, p.id AS place_id,
        p.country_place_id, p.region_place_id, p.city_place_id, p.kakao_place_id, p.kr_sgg_code,
        si.date AS sort_date, si.position AS sort_position, si.time AS sort_time,
        si.created_at AS sort_created, si.id AS sort_id
      FROM trips
      JOIN schedule_items si ON si.trip_id = trips.id
        AND si.for_user_id IS NULL AND si.place_id IS NOT NULL
        AND si.date BETWEEN trips.start_date AND trips.end_date
      JOIN places p ON p.id = si.place_id AND p.trip_id = trips.id
      WHERE trips.id IN (${idList}) AND ${accessibleTrips(userId)}
      UNION ALL
      SELECT trips.id, greatest(tb.start_date, trips.start_date)::text, true, p.id,
        p.country_place_id, p.region_place_id, p.city_place_id, p.kakao_place_id, p.kr_sgg_code,
        greatest(tb.start_date, trips.start_date), NULL::int, NULL::time,
        tb.created_at, NULL::uuid
      FROM trips
      JOIN trip_bases tb ON tb.trip_id = trips.id
        AND (tb.start_date BETWEEN trips.start_date AND trips.end_date
          OR tb.start_date = (SELECT max(b.start_date) FROM trip_bases b
            WHERE b.trip_id = trips.id AND b.start_date <= trips.start_date))
        AND greatest(tb.start_date, trips.start_date) < trips.end_date
      JOIN places p ON p.id = tb.place_id AND p.trip_id = trips.id
      WHERE trips.id IN (${idList}) AND ${accessibleTrips(userId)}
    ) counted
    ORDER BY trip_id, sort_date, lodging, sort_position NULLS LAST, sort_time NULLS LAST,
      sort_created, sort_id`);
  return result.rows.map((r) => ({
    tripId: r.trip_id,
    date: r.date,
    lodging: r.lodging,
    placeId: r.place_id,
    countryPlaceId: r.country_place_id,
    regionPlaceId: r.region_place_id,
    cityPlaceId: r.city_place_id,
    kakaoPlaceId: r.kakao_place_id,
    krSggCode: r.kr_sgg_code,
  }));
}

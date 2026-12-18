import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Google 값은 place id 와 좌표(30일)만 저장(§3.2).
// Drizzle 스키마. 테이블 변경 후 `npm run db:generate` 로 마이그레이션을 만들고, .claude/rules/migrations.md 의 마이그레이션 PR 순서를 따릅니다.

// --- 인증 (Better Auth) ---
// user · session · account · verification 은 Better Auth 가 요구하는 테이블입니다.
// 테이블·컬럼 이름과 타입은 Better Auth 의 Drizzle 스키마를 그대로 따르므로 임의로 바꾸지 않습니다.

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// --- 여행 ---

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    notes: text("notes"),
    // 초대 링크(#15). 비밀값 원문은 저장하지 않고 SHA-256 hex 만 둔다. null 이면 링크가 꺼져 있다.
    inviteTokenHash: text("invite_token_hash").unique(),
    inviteTokenCreatedAt: timestamp("invite_token_created_at", {
      withTimezone: true,
    }),
    // 떼어 낸 기록(#103). detached_at 이 있으면 기록 여행(주인 = 나간 사람). 원래 여행이 지워지면 detached_from_trip_id 만 null.
    detachedFromTripId: uuid("detached_from_trip_id").references(
      (): AnyPgColumn => trips.id,
      { onDelete: "set null" },
    ),
    detachedAt: timestamp("detached_at", { withTimezone: true }),
    // 여행 종류(#287). 'domestic'(국내 → 카카오 장소) | 'overseas'(해외 → Google). null = 이 칸 전에 만든 여행(지금 동작).
    // 만들 때만 정하고 고치지 않는다(src/lib/trip-kind.ts 가 장소 공급자를 정한다).
    kind: text("kind"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("trips_user_id_idx").on(t.userId),
    check(
      "trips_detached_check",
      sql`${t.detachedFromTripId} IS NULL OR ${t.detachedAt} IS NOT NULL`,
    ),
    // 고유 아님: 같은 여행에서 떼어 낸 기록이 한 사람에게 여럿일 수 있다.
    index("trips_detached_from_idx")
      .on(t.userId, t.detachedFromTripId)
      .where(sql`${t.detachedFromTripId} IS NOT NULL`),
    check("trips_dates_check", sql`${t.endDate} >= ${t.startDate}`),
    check(
      "trips_kind_check",
      sql`${t.kind} IS NULL OR ${t.kind} IN ('domestic', 'overseas')`,
    ),
  ],
);

export type Trip = typeof trips.$inferSelect;
export type NewTrip = typeof trips.$inferInsert;

// --- 함께하는 사람 (#15) ---
// 주인은 trips.user_id 이고 여기에는 주인이 아닌 사람만 넣는다.

// 함께하는 사람의 권한(#104). 보기만은 모두의 것을 못 바꾸고 내 몫(잔뼈·내 돈·내 예산)만 쓴다.
export type MemberRole = "viewer" | "editor";

export const tripMembers = pgTable(
  "trip_members",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // 'viewer'(보기만) | 'editor'(고치기). 이 칸이 생기기 전부터 함께하던 사람은 'editor' 로 채웠고(마이그레이션 0016),
    // 새로 들어오는 사람은 'viewer' 다. 주인은 trips.user_id 라 이 표에 행이 없다.
    role: text("role").$type<MemberRole>().notNull().default("viewer"),
  },
  (t) => [
    primaryKey({ columns: [t.tripId, t.userId] }),
    index("trip_members_user_id_idx").on(t.userId),
    check("trip_members_role_check", sql`${t.role} IN ('viewer', 'editor')`),
  ],
);

export type TripMember = typeof tripMembers.$inferSelect;

// --- 기록 여행의 함께한 사람 (#103) ---
// 기록 여행에 그때 함께한 사람. 이름은 저장하지 않고 user.name 에서 읽는다. 탈퇴하면 행이 함께 지워진다.

export const tripRecordCompanions = pgTable(
  "trip_record_companions",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    wasOwner: boolean("was_owner").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.userId] })],
);

export type TripRecordCompanion = typeof tripRecordCompanions.$inferSelect;

// --- 장소 ---
// Google 값은 google_place_id(무기한)와 lat·lng(30일, coords_fetched_at 기준)만 저장한다. label 은 사용자가 확인한 이름표다.
// 국내 여행(#287)의 장소는 카카오 값(kakao_place_id·kakao_name·좌표)을 둔다. 한 행은 Google 과 카카오 중 하나만 갖는다.

export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    // 카카오 장소면 null(#287).
    googlePlaceId: text("google_place_id"),
    // 카카오 장소 id(#287). 카카오에서 저장하는 값은 id·이름·좌표·coords_fetched_at 뿐이다(주소·전화번호·place_url 은 저장하지 않는다).
    // 카카오 운영정책은 받은 데이터를 캐시하면 "최신 데이터로 유지" 하라고 하므로 좌표와 이름을 새로 받는다.
    kakaoPlaceId: text("kakao_place_id"),
    // 카카오가 준 장소 이름. label 은 사용자가 고칠 수 있어 좌표를 새로 받을 때 검색어로 쓸 수 없어 따로 둔다(설계 '장소').
    kakaoName: text("kakao_name"),
    // 카카오 장소의 시군구 코드(#287 ③, 카카오 좌표 → 행정구역 변환의 행정기관코드 앞 5자리). 다녀온 곳·여행 한 줄·통계가
    // src/lib/region-sgg.ts 로 지역 표의 도·시군에 잇는다. 카카오 행에는 Google 지역 Place ID 를 두지 않는다.
    // 물은 시각은 region_checked_at 을 함께 쓴다(못 받으면 하루 뒤 다시).
    krSggCode: text("kr_sgg_code"),
    // 카카오 좌표 새로 받기(#287 ③)에서 같은 장소를 연달아 찾지 못한 횟수. null = 0. 7번이면 더 묻지 않는다.
    kakaoMisses: smallint("kakao_misses"),
    label: text("label").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    coordsFetchedAt: timestamp("coords_fetched_at", {
      withTimezone: true,
    }).notNull(),
    category: text("category").notNull(),
    memo: text("memo"),
    // 나라·도·시군의 Google 지역 Place ID(#133). Place ID 만 저장한다(서비스별 약관 일반 조항 3 "Google ID Caching").
    // 이름은 저장하지 않고 우리 지역 표(src/lib/region-lookup.ts)에서 꺼낸다.
    countryPlaceId: text("country_place_id"),
    regionPlaceId: text("region_place_id"),
    cityPlaceId: text("city_place_id"),
    // 'google' = Geocoding 으로 받음, 'user' = 사용자가 장소 고치기에서 고름(자동 채우기가 덮어쓰지 않음).
    regionSource: text("region_source"),
    // 마지막으로 Google 에 물은 시각. 일시적 실패면 하루 뒤 다시 묻는다(src/lib/region-ids.ts needsRegionCheck).
    regionCheckedAt: timestamp("region_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("places_trip_google_place_idx").on(t.tripId, t.googlePlaceId),
    uniqueIndex("places_trip_kakao_place_idx").on(t.tripId, t.kakaoPlaceId),
    index("places_trip_id_idx").on(t.tripId),
    check(
      "places_category_check",
      sql`${t.category} in ('lodging', 'sight', 'food', 'cafe', 'etc')`,
    ),
    check(
      "places_region_source_check",
      sql`${t.regionSource} in ('google', 'user')`,
    ),
    // 장소는 Google 과 카카오 중 정확히 하나에서 온다(#287).
    check(
      "places_one_source_check",
      sql`(${t.googlePlaceId} IS NULL) <> (${t.kakaoPlaceId} IS NULL)`,
    ),
    // 카카오 이름은 카카오 장소에만, 그리고 늘 함께 있다.
    check(
      "places_kakao_name_check",
      sql`(${t.kakaoPlaceId} IS NULL) = (${t.kakaoName} IS NULL)`,
    ),
    check(
      "places_kr_sgg_code_check",
      sql`${t.krSggCode} IS NULL OR (${t.kakaoPlaceId} IS NOT NULL AND ${t.krSggCode} ~ '^[0-9]{5}$')`,
    ),
    check(
      "places_kakao_misses_check",
      sql`${t.kakaoMisses} IS NULL OR (${t.kakaoPlaceId} IS NOT NULL AND ${t.kakaoMisses} >= 0)`,
    ),
  ],
);

export type Place = typeof places.$inferSelect;

// --- 일정 ---
// 여행 기간 검사 제약은 걸지 않는다. 여행 날짜를 줄여도 일정을 남겨 "여행 기간 밖 일정"으로 보이기 위해서다.

export const scheduleItems = pgTable(
  "schedule_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    // 분 단위만 쓴다("HH:MM"). 읽으면 "HH:MM:SS" 로 온다.
    time: time("time"),
    // 장소가 있으면 비울 수 있다(#35). 비면 화면에 place 글자를 제목 자리에 보인다.
    title: text("title"),
    place: text("place"),
    placeId: uuid("place_id").references(() => places.id, {
      onDelete: "set null",
    }),
    memo: text("memo"),
    done: boolean("done").notNull().default(false),
    // 그날 안의 순서(작을수록 위). 비어 있으면 그날은 아직 순서를 저장한 적이 없어 시각 순 정렬을 쓴다(#41).
    // 순서에 영향을 주는 쓰기는 그날 전체를 0, 1, 2, … 로 다시 쓴다.
    position: integer("position"),
    // 잔뼈(개인 일정)의 주인 = 만든 사람(#104 재설계 §5.1). null = 척추(모두의 일정).
    // 잔뼈는 주인과 schedule_item_people 에 더해진 사람에게만 보인다. 주인이 나가면 기록으로 따라가고,
    // 계정이 지워지면 함께 지운다.
    forUserId: text("for_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    // 잔뼈의 장소(§5.7). 잔뼈는 모두의 places 를 잇지 않고(place_id 없음) 값을 여기에 둔다. 이름표는 place 칸.
    // Google 값 저장 규칙은 places 와 같다(Place ID 무기한, 좌표 30일 = place_coords_fetched_at 기준).
    placeGoogleId: text("place_google_id"),
    // 잔뼈의 카카오 장소 id(#287). place_google_id 와 함께 있지 않는다.
    placeKakaoId: text("place_kakao_id"),
    placeLat: doublePrecision("place_lat"),
    placeLng: doublePrecision("place_lng"),
    placeCoordsFetchedAt: timestamp("place_coords_fetched_at", {
      withTimezone: true,
    }),
    // 기록 안 모두 일정 사본의 원래 일정 id(#103). 다시 붙일 때 내 돈을 원래 일정에 잇는 데만 쓴다.
    copiedFromId: uuid("copied_from_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("schedule_items_trip_id_date_idx").on(t.tripId, t.date),
    // 척추·잔뼈 모양(#104 설계 §5.10). 잔뼈의 모임 돈 금지는 budget_items 에 걸쳐 CHECK 로 걸 수 없어 쿼리가 지킨다.
    // 잔뼈는 모두의 장소를 잇지 않는다(장소 값은 잔뼈 칸에).
    check(
      "schedule_items_bone_no_place_id_check",
      sql`${t.forUserId} IS NULL OR ${t.placeId} IS NULL`,
    ),
    // 척추는 잔뼈 장소 칸을 쓰지 않는다.
    check(
      "schedule_items_spine_no_bone_place_check",
      sql`${t.forUserId} IS NOT NULL OR (${t.placeGoogleId} IS NULL AND ${t.placeKakaoId} IS NULL AND ${t.placeLat} IS NULL AND ${t.placeLng} IS NULL AND ${t.placeCoordsFetchedAt} IS NULL)`,
    ),
    // 잔뼈 장소는 Google 과 카카오 중 하나만(#287).
    check(
      "schedule_items_bone_one_source_check",
      sql`${t.placeGoogleId} IS NULL OR ${t.placeKakaoId} IS NULL`,
    ),
    // 좌표는 위도·경도가 함께 있고, 있으면 받은 시각도 있다. Google 에 물었는데 좌표가 없으면 받은 시각만 있다(places 와 같은 뜻).
    check(
      "schedule_items_place_coords_check",
      sql`(${t.placeLat} IS NULL) = (${t.placeLng} IS NULL) AND (${t.placeLat} IS NULL OR ${t.placeCoordsFetchedAt} IS NOT NULL)`,
    ),
    // 잔뼈는 순서를 저장하지 않는다(보일 때 hangBones 가 시각으로 건다).
    check(
      "schedule_items_bone_no_position_check",
      sql`${t.forUserId} IS NULL OR ${t.position} IS NULL`,
    ),
  ],
);

export type ScheduleItem = typeof scheduleItems.$inferSelect;

// --- 잔뼈에 더해진 사람 (#104 재설계 §5.1) ---
// 잔뼈 주인이 더한 사람. 주인 본인은 넣지 않는다. 일정이나 사람이 지워지면 행도 함께 지운다.

export const scheduleItemPeople = pgTable(
  "schedule_item_people",
  {
    scheduleItemId: uuid("schedule_item_id")
      .notNull()
      .references(() => scheduleItems.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.scheduleItemId, t.userId] }),
    index("schedule_item_people_user_id_idx").on(t.userId),
  ],
);

export type ScheduleItemPerson = typeof scheduleItemPeople.$inferSelect;

// --- 기준 숙소 ---
// 여행의 날짜별 기준점(숙소 장소). 장소가 지워지면 행은 남기고 place_id 를 비운다 = 그날부터 숙소 없음(#118).

export const tripBases = pgTable(
  "trip_bases",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    startDate: date("start_date").notNull(),
    placeId: uuid("place_id").references(() => places.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.startDate] })],
);

export type TripBase = typeof tripBases.$inferSelect;

// --- 예산 (#14) ---
// 금액은 통화 최소 단위 정수(원·엔은 1, 달러는 센트), 10^12 미만. 환율은 "현지 통화 1 = 예산 통화 몇".
// 설정이 바뀌어도 금액의 통화가 사라지지 않도록, 통화 바꾸기 조건은 쓰기 쿼리가 확인한다(설계 §5.2).

export const tripBudgets = pgTable(
  "trip_budgets",
  {
    tripId: uuid("trip_id")
      .primaryKey()
      .references(() => trips.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(),
    // #89: 모임 예산 총액. 각자(personal) 여행은 비어 있을 수 있다.
    totalAmount: bigint("total_amount", { mode: "number" }),
    // #89: 여행 방식(여행 주인만 고른다). 새로 적을 때의 "누구 돈"과 보이는 카드를 정한다.
    mode: text("mode").notNull().default("shared"),
    localCurrency: text("local_currency"),
    plannedRate: numeric("planned_rate", { precision: 20, scale: 10 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("trip_budgets_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      "trip_budgets_local_currency_check",
      sql`${t.localCurrency} is null or (${t.localCurrency} ~ '^[A-Z]{3}$' and ${t.localCurrency} <> ${t.currency})`,
    ),
    check(
      "trip_budgets_total_check",
      sql`${t.totalAmount} is null or (${t.totalAmount} >= 0 and ${t.totalAmount} < 1000000000000)`,
    ),
    check(
      "trip_budgets_mode_check",
      sql`${t.mode} in ('shared', 'personal', 'both')`,
    ),
    check(
      "trip_budgets_rate_check",
      sql`(${t.localCurrency} is null and ${t.plannedRate} is null) or (${t.localCurrency} is not null and ${t.plannedRate} > 0)`,
    ),
  ],
);

export type TripBudget = typeof tripBudgets.$inferSelect;

// #89: 사람마다 본인만 보는 내 예산. currency 는 정할 때의 예산 통화(통화가 바뀌면 낡은 값을 알아보려고).
export const tripPersonalBudgets = pgTable(
  "trip_personal_budgets",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.tripId, t.userId] }),
    check(
      "trip_personal_budgets_total_check",
      sql`${t.totalAmount} >= 0 and ${t.totalAmount} < 1000000000000`,
    ),
    check(
      "trip_personal_budgets_currency_check",
      sql`${t.currency} ~ '^[A-Z]{3}$'`,
    ),
  ],
);

export type TripPersonalBudget = typeof tripPersonalBudgets.$inferSelect;

// 일정에 붙은 금액(일정 하나에 한 행, 일정을 지우면 함께 지움) 또는 일정 밖 항목(이름, 날짜 없으면 여행 전체).
// 실제 지출이 현지 통화면 결제일·환율·출처를 함께 저장한다. 저장한 환율은 나중에 저절로 바뀌지 않는다.
export const budgetItems = pgTable(
  "budget_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    scheduleItemId: uuid("schedule_item_id").references(
      () => scheduleItems.id,
      { onDelete: "cascade" },
    ),
    // #89: owner_user_id null = 모임 돈, 값이 있으면 그 사람만 보는 내 돈.
    ownerUserId: text("owner_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    title: text("title"),
    date: date("date"),
    estimateAmount: bigint("estimate_amount", { mode: "number" }),
    estimateCurrency: text("estimate_currency"),
    actualAmount: bigint("actual_amount", { mode: "number" }),
    actualCurrency: text("actual_currency"),
    actualPaidOn: date("actual_paid_on"),
    actualRate: numeric("actual_rate", { precision: 20, scale: 10 }),
    actualRateSource: text("actual_rate_source"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("budget_items_trip_id_idx").on(t.tripId),
    // #89: 일정마다 모임 행 하나, 사람마다 내 돈 행 하나.
    uniqueIndex("budget_items_schedule_shared_idx")
      .on(t.scheduleItemId)
      .where(sql`${t.ownerUserId} is null`),
    uniqueIndex("budget_items_schedule_owner_idx")
      .on(t.scheduleItemId, t.ownerUserId)
      .where(sql`${t.ownerUserId} is not null`),
    check(
      "budget_items_link_check",
      sql`(${t.scheduleItemId} is not null and ${t.title} is null and ${t.date} is null) or (${t.scheduleItemId} is null and ${t.title} is not null)`,
    ),
    check(
      "budget_items_estimate_check",
      sql`(${t.estimateAmount} is null and ${t.estimateCurrency} is null) or (${t.estimateAmount} >= 0 and ${t.estimateAmount} < 1000000000000 and ${t.estimateCurrency} ~ '^[A-Z]{3}$')`,
    ),
    check(
      "budget_items_actual_check",
      sql`(${t.actualAmount} is null and ${t.actualCurrency} is null) or (${t.actualAmount} >= 0 and ${t.actualAmount} < 1000000000000 and ${t.actualCurrency} ~ '^[A-Z]{3}$')`,
    ),
    check(
      "budget_items_rate_check",
      sql`(${t.actualRate} is null and ${t.actualRateSource} is null and ${t.actualPaidOn} is null) or (${t.actualAmount} is not null and ${t.actualRate} > 0 and ${t.actualRateSource} in ('ecb', 'manual', 'planned') and ${t.actualPaidOn} is not null)`,
    ),
    check(
      "budget_items_some_amount_check",
      sql`${t.estimateAmount} is not null or ${t.actualAmount} is not null`,
    ),
  ],
);

export type BudgetItem = typeof budgetItems.$inferSelect;

// 만료 세션 정리 기록(#194 설계 §5.3). 매시간 정리(/api/internal/purge)가 돌 때마다 한 행을 쓴다(0건이어도).
// 「표준 개인정보 보호지침」 제10조③(파기 기록)·④(결과 확인)를 위한 것이라 개수와 시각만 두고 회원을 알아볼 값은 넣지 않는다.
// 개인정보가 아니어서 보관 기간을 따로 두지 않는다(하루 24행).
export const purgeRuns = pgTable(
  "purge_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ranAt: timestamp("ran_at", { withTimezone: true }).defaultNow().notNull(),
    sessionsDeleted: integer("sessions_deleted").notNull(),
    verificationsDeleted: integer("verifications_deleted").notNull(),
    sessionsCleared: integer("sessions_cleared").notNull(),
  },
  (t) => [index("purge_runs_ran_at_idx").on(t.ranAt)],
);

// --- 앱 안 문의 (#144) ---
// 회원이 앱에서 보낸 문의와 운영자의 답. 탈퇴하면 함께 지워진다(cascade). 고른 여행이 지워지면 여행 없이 남는다.
// 답을 기다리는지는 answered_at 이 비었는지로 본다. 보유 기간(답을 마친 날부터 1년)은 처리방침에 적혀 있다.
export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id").references(() => trips.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    answer: text("answer"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("inquiries_user_id_created_at_idx").on(t.userId, t.createdAt),
    check(
      "inquiries_body_check",
      sql`char_length(${t.body}) between 1 and 2000`,
    ),
    check(
      "inquiries_answer_check",
      sql`(${t.answer} is null and ${t.answeredAt} is null) or (char_length(${t.answer}) between 1 and 4000 and ${t.answeredAt} is not null)`,
    ),
  ],
);

export type Inquiry = typeof inquiries.$inferSelect;

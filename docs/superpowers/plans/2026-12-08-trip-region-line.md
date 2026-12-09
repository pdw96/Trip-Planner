# 여행의 나라·지역 한 줄과 새 여행 양식 (#134) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 새 여행 양식에서 여행지·나라 칸을 빼고, 일정 장소로 정한 나라·지역 한 줄을 여행 줄·여행 화면에 보이며, 예산 처음 통화·네이버 지도·통계를 장소 기준으로 바꾼다(PR 1). 이어서 두 칸을 지운다(PR 2).

**Architecture:** 세는 장소(모두의 일정 + 밤 숙소, 여행 기간 안)를 쿼리 한 번으로 읽어(`trip-regions.ts`), 순수 함수 `tripRegionSummary`(`regions.ts`)가 한 줄·주 나라를 만든다. 서버 래퍼(`region-lookup.ts`)가 지역 표를 묶고, 목록(`trip-lists.ts`)과 여행 화면(`cache` 로 묶은 로더)이 같은 함수를 쓴다. 네이버 지도는 장소별 나라와 주 나라로 만든 `NaverRule` 을 화면에 내린다. 통계는 SQL 안에서 같은 규칙으로 센다.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle ORM(`node-postgres`), Postgres 16, `node --test`, Biome.

**Spec:** `docs/superpowers/specs/2026-12-08-trip-region-line-design.md`

## Global Constraints

- 사용자 문구(그대로): "장소를 더하면 나라가 보여요", "지역 모름", " 외 N곳", 양식 안내 "어느 나라·지역인지는 일정에 장소를 넣으면 저절로 정해져요".
- 구분자: 나라와 지역 사이 " · ", 항목 사이 ", ".
- 세는 장소 = 모두의 일정(`for_user_id IS NULL`, `place_id` 있음, 날짜가 여행 기간 안) + 밤 숙소(`trip_bases.place_id` 있음, `start_date` 가 기간 안이거나 첫날에 걸리는 행 = 첫날 이하에서 가장 늦은 `start_date` 행). 잔뼈·'가 볼 곳'만 있는 장소는 세지 않는다.
- 한국을 세는 여행: 나라를 아는 세는 장소가 모두 한국이거나, 세는 숙소 중 한국 장소가 있거나, 어느 날의 세는 일정 장소(같은 장소 한 번, 나라 모름 무시)가 모두 한국이고 2곳 이상. 아니면 한국 장소를 뺀다. 한 줄·주 나라·통계에 같게.
- `src/lib/*.ts` 중 시험 대상(`regions.ts`, `leg-display.ts`, `trip-input.ts`, `stats-shape.ts`)은 다른 모듈을 import 하지 않는다(타입만).
- 지역 표(`region-table.ts`)는 브라우저로 보내지 않는다. 한 줄은 서버에서 글자로 만든다.
- 사용자 데이터 쿼리는 `src/db/queries/<이름>.ts`, `import "server-only"`, 첫 인자 `userId`, `accessibleTrips(userId)` 로 범위를 좁힌다.
- PR 1 코드는 `trips.destination`·`trips.country_code` 를 읽지도 쓰지도 않는다(insert 의 Drizzle `default` 는 예외, 설계 §6.3). `schema.ts` 에는 남긴다.
- 커밋 전 `npm run lint`(출력을 파일로, 종료 코드 따로)·`npm run typecheck`·`npm test`.
- 구현 전에 `node_modules/next/dist/docs/` 의 관련 문서를 읽는다(AGENTS.md).

## Review Focus

1. 함께하는 사람(보기만 포함)이 여행을 볼 때, 주인의 잔뼈('나만' 일정) 장소가 한 줄에 섞이지 않는다 → Task 3 쿼리가 `for_user_id IS NULL` 만 읽는지 시험 데이터로 확인.
2. 같은 장소가 일정 여러 날과 숙소에 함께 나와도 한 줄·주 나라 장소 수에 한 번만 → Task 1 시험.
3. 여행 시작일을 뒤로 미뤄 첫날 숙소가 시작일 전 행인 여행 → Task 1(입력에 숙소로 들어오면 셈)과 Task 3 쿼리(그 행을 고름) 확인.
4. 지역 값이 아직 없는 장소(채우기 전)만 있는 여행 → "지역 모름", 예산 처음 통화 빈칸, 네이버는 Google → Task 1·2 시험.
5. 떼어 낸 기록 여행 → 기록 사본의 일정·숙소·장소로 같은 규칙. 목록에서 기록 줄도 한 줄이 보인다 → Task 3 브라우저 확인.

---

### Task 1: 한 줄 만들기 순수 함수

**Files:**
- Modify: `src/lib/regions.ts`
- Test: `src/lib/regions.test.mjs`

**Interfaces:**
- Consumes: `RegionIndex`, `indexRegions`, 내부 `entryOf`·`countryEntry`·`hasRegions`(같은 파일), `RegionIds`(`region-ids.ts`, 타입만).
- Produces:
  ```ts
  export type TripStop = { placeId: string; date: string; lodging: boolean; ids: RegionIds };
  export type TripRegionSummary = {
    full: string;            // 여행 화면 제목 아래
    short: string;           // 여행 줄·홈 (항목 3개 + " 외 N곳")
    countries: string[];     // 한국 규칙 적용 뒤, 들른 순서의 나라 코드
    mainCountryCode: string | null;
    unknownIds: string[];    // 표에 없는 ID(로그용)
  };
  export function tripRegionSummary(index: RegionIndex, stops: readonly TripStop[]): TripRegionSummary;
  ```
  `stops` 는 들른 순서(설계 §5)로 이미 정렬돼 온다. 함수는 다시 정렬하지 않는다.

- [ ] **Step 1: 실패하는 시험** — 시험용 작은 표(일본·후쿠오카현·오이타현·구마모토현·사가현, 한국·강원특별자치도(강릉·속초)·부산(metro, 기장 군)·인천(metro), 태국·방콕, 캄보디아·시엠레아프, 싱가포르(도 없음))로 `indexRegions` 를 만들고:
  - `tripRegionSummary: 장소 없음` → `full`·`short` 모두 "장소를 더하면 나라가 보여요", `countries` `[]`, `mainCountryCode` `null`.
  - `해외 한 나라 여러 도` (후쿠오카, 오이타) → "일본 · 후쿠오카현, 오이타현", main "JP".
  - `여러 나라 들른 순서` (방콕, 시엠레아프) → "태국 · 방콕, 캄보디아 · 시엠레아프", `countries` `["TH","KH"]`.
  - `국내 도·광역시` (부산, 강릉, 속초) → "부산, 강원특별자치도 · 강릉, 속초"; (부산, 기장) → "부산 · 기장".
  - `같은 장소 여러 번` (같은 placeId 가 1일·3일·숙소) → 한 번만, 장소 수도 한 번.
  - `도 모름` (나라만 아는 일본 장소 + 후쿠오카) → "일본 · 후쿠오카현"; 나라만 아는 일본 장소뿐 → "일본"; 도 모르는 한국 장소뿐 → "한국"; 싱가포르 → "싱가포르".
  - `나라 모름만` (ids 모두 null) → "지역 모름", main null.
  - `한국: 공항과 해외 같은 날` (1일 인천, 1일 후쿠오카) → "일본 · 후쿠오카현", `countries` `["JP"]`, main "JP".
  - `한국: 공항만 있는 날` (1일 인천, 2일 후쿠오카·오이타) → "일본 · 후쿠오카현, 오이타현".
  - `한국: 국내 이틀 + 해외` (1일 부산 장소 A·B, 3일 후쿠오카) → "한국 · 부산, 일본 · 후쿠오카현".
  - `한국: 한국 숙소` (1일 인천 + 1일 후쿠오카, 숙소 강릉) → 한국을 센다, 한국 묶음은 "한국 · 인천, 강원특별자치도" 꼴(나라 · 도, 시군 없음).
  - `한국: 나라 모르는 장소가 섞인 날` (1일 부산 A·B + 나라 모름 C, 3일 후쿠오카) → 한국을 센다.
  - `줄이기` (후쿠오카, 오이타, 구마모토, 사가, 방콕) → short "일본 · 후쿠오카현, 오이타현, 구마모토현 외 2곳", full 은 다섯 항목 모두.
  - `주 나라 같은 수` (방콕 1곳, 후쿠오카 1곳, 들른 순서 방콕 먼저) → "TH"; (방콕 1곳, 후쿠오카·오이타 2곳) → "JP".
  - `표에 없는 ID` → 그 ID 가 `unknownIds` 에, 이름은 모르는 것으로.

- [ ] **Step 2: 실패 확인** — `npm test`, `tripRegionSummary is not a function` 꼴로 실패.

- [ ] **Step 3: `tripRegionSummary` 구현** — 순서: 장소마다 나라·도·시군 정하기(`regionLabel` 과 같은 방법: 도가 있으면 나라는 도의 나라로 보충) → 나라 모름 제외 → 한국 규칙(Global Constraints) → 같은 placeId 첫 등장만 → 나라별 묶기(첫 등장 순서) → 문자열. 항목 = ", " 로 나뉘는 한 덩어리("일본 · 후쿠오카현" 이 한 항목, 뒤의 "오이타현" 이 한 항목). 국내 여행만 시군을 붙이고, 해외와 섞인 한국은 "한국 · 도" 꼴. 주 나라 = 남은 장소의 나라별 개수 최대, 같으면 첫 등장이 이른 나라.

- [ ] **Step 4: 통과 확인** — `npm test` 전부 PASS.

- [ ] **Step 5: 커밋** — `feat: 여행 나라·지역 한 줄 계산 (#134)`.

### Task 2: 네이버 지도 고르기 순수 함수

**Files:**
- Modify: `src/lib/leg-display.ts:199-202`
- Test: `src/lib/leg-display.test.mjs:225-229`

**Interfaces:**
- Produces:
  ```ts
  export type NaverRule = { krPlaceIds: readonly string[]; otherPlaceIds: readonly string[]; fallback: boolean };
  export function naverRule(places: readonly { id: string; countryCode: string | null }[], mainCountryCode: string | null): NaverRule;
  export function opensNaver(rule: NaverRule, placeId: string | null): boolean;
  ```
  `usesNaverMap(countryCode)` 은 지우거나 `naverRule` 안에서만 쓴다(구현자 판단).

- [ ] **Step 1: 실패하는 시험** — `naverRule([{id:"a",countryCode:"KR"},{id:"b",countryCode:"JP"},{id:"c",countryCode:null}], "JP")` 에서 `opensNaver(rule,"a")` true, `"b"` false, `"c"` false(주 나라 JP), `null` false, 모르는 id false. 주 나라 `"KR"` 이면 `"c"`·`null` true. 주 나라 `null` 이면 `"c"` false. 옛 `usesNaverMap` 시험은 이 시험으로 바꾼다.
- [ ] **Step 2: 실패 확인** — `npm test`.
- [ ] **Step 3: 구현** — `fallback = mainCountryCode === "KR"`. 나라를 아는 장소만 두 목록에 넣는다.
- [ ] **Step 4: 통과 확인** — `npm test`.
- [ ] **Step 5: 커밋** — `feat: 네이버 지도를 장소 나라로 고르기 (#134)`.

### Task 3: 세는 장소 쿼리와 한 줄 보이기

**Files:**
- Create: `src/db/queries/trip-regions.ts`
- Create: `src/app/trips/trip-regions.ts` (서버 전용 로더)
- Modify: `src/lib/region-lookup.ts`, `src/app/(tabs)/trip-lists.ts`, `src/app/ui/trip-row.tsx:53`, `src/app/(tabs)/next-trip-section.tsx:79`, `src/app/trips/[id]/page.tsx:73`

**Interfaces:**
- Consumes: `tripRegionSummary`, `TripStop`, `TripRegionSummary` (Task 1).
- Produces:
  ```ts
  // src/db/queries/trip-regions.ts
  export type CountedPlaceRow = { tripId: string; date: string; lodging: boolean; placeId: string } & RegionIds;
  export async function listCountedPlaces(userId: string, tripIds: readonly string[]): Promise<CountedPlaceRow[]>;
  // src/lib/region-lookup.ts
  export function tripRegions(stops: readonly TripStop[]): TripRegionSummary; // 표에 없는 ID 로그는 placeRegionLabel 과 같은 방식
  // src/app/trips/trip-regions.ts
  export const loadTripRegions: (userId: string, tripId: string) => Promise<TripRegionSummary>; // React cache
  export function summariesByTrip(rows: readonly CountedPlaceRow[]): Map<string, TripRegionSummary>;
  // ListedTrip 에 regionLine: string (short) 추가
  ```
  `listCountedPlaces` 는 여행 id 를 `accessibleTrips(userId)` 안으로 좁히고, 형식이 틀린 id 는 쿼리 전에 거른다. 정렬은 여행 id → 날짜 → 일정 먼저(숙소 뒤) → `position` NULLS LAST → `time` NULLS LAST → `created_at`. 숙소 행의 `date` 는 `greatest(start_date, 여행 start_date)`. 빈 배열이면 쿼리하지 않는다.

- [ ] **Step 1: 쿼리 작성** — Global Constraints 의 세는 장소 정의 그대로. 숙소의 "첫날에 걸리는 행"은 `place_id` 가 NULL 인 행까지 포함해 첫날 이하 최대 `start_date` 를 고른 뒤, 그 행의 `place_id` 가 있을 때만 센다(NULL 행 = "이날부터 숙소 없음").
- [ ] **Step 2: 로더와 래퍼 작성** — `summariesByTrip` 은 행을 여행별로 묶어 `TripStop` 으로 바꾸고 `tripRegions` 를 부른다. 행이 없는 여행도 결과에 있어야 하므로 부르는 쪽이 여행 id 목록으로 기본값(장소 없음 요약)을 채운다.
- [ ] **Step 3: 화면 연결** — `loadTripLists` 가 `listCountedPlaces(userId, trips.map(t=>t.id))` 를 `listTrips` 와 함께(병렬로) 부르고 `regionLine` 을 붙인다. `TripRow`·`NextTripSection` 은 `trip.destination` 자리에 `trip.regionLine`. 여행 화면 제목 아래는 `(await loadTripRegions(user.id, trip.id)).full`.
- [ ] **Step 4: 개발 DB 시험 데이터로 확인** — `pg_ctlcluster 16 main start`, `npm run db:migrate`, `browser-check` 스킬로 로그인. 시험 여행 셋: (가) 일본만, (나) 인천 공항 + 일본 같은 날, (다) 부산 이틀 + 후쿠오카, 그리고 (가)에 함께하는 두 번째 계정의 잔뼈 장소(오이타)와 '가 볼 곳'만의 장소(구마모토). 기대: 목록·홈·여행 화면 줄이 (가) "일본 · 후쿠오카현", (나) "일본 · 후쿠오카현", (다) "한국 · 부산, 일본 · 후쿠오카현". 두 번째 계정으로 봐도 (가) 는 같다. 장소 없는 여행은 "장소를 더하면 나라가 보여요".
- [ ] **Step 5: lint·typecheck·test 뒤 커밋** — `feat: 여행 줄과 여행 화면에 나라·지역 한 줄 (#134)`.

### Task 4: 네이버 지도 판단을 화면에 내리기

**Files:**
- Modify: `src/app/trips/[id]/map-section.tsx:193`, `src/app/trips/[id]/trip-map-panel.tsx` (`naverMap` prop, `legRows` 528행), `src/app/trips/[id]/place-row.tsx:87`, `src/app/trips/[id]/schedule-section.tsx:191`, `src/app/trips/[id]/schedule-editor.tsx` (`naverMap` 컨텍스트, 612-624행), `src/app/trips/[id]/schedule-day-items.tsx:356-358`, `src/lib/travel-lines.ts`(이동 줄에 도착 장소 id)

**Interfaces:**
- Consumes: `NaverRule`, `naverRule`, `opensNaver` (Task 2), `loadTripRegions` (Task 3), `placeRegionLabel(ids).countryCode`(`region-lookup.ts`).
- Produces: `naverMap: NaverRule` prop/컨텍스트(지금 `boolean` 자리). `useNaverMap(): NaverRule`. 이동 줄 보기(`LineView`)에 `toPlaceId: string | null`.

- [ ] **Step 1: 서버에서 규칙 만들기** — 지도 칸·일정 칸이 각자 읽은 장소 행으로 `naverRule(places.map(p => ({ id: p.id, countryCode: placeRegionLabel(ids).countryCode })), (await loadTripRegions(userId, trip.id)).mainCountryCode)`.
- [ ] **Step 2: 쓰는 곳 바꾸기** — 장소 줄: `opensNaver(rule, place.id)`. 지도 이동 줄: `opensNaver(rule, to.id)`. 일정 줄: 이어진 장소가 있으면 `opensNaver(rule, item.placeId)`, 잔뼈·글자만이면 `opensNaver(rule, null)`. 일정표 이동 줄: `opensNaver(rule, line.toPlaceId)`. 잔뼈 정류장 id(`item:<id>`)는 목록에 없어 주 나라를 따른다.
- [ ] **Step 3: 브라우저 확인** — Task 3 의 (다) 여행: 부산 장소 링크·부산행 이동 줄은 `map.naver.com`, 후쿠오카 장소·후쿠오카행 이동 줄은 `google.com/maps`. (가) 여행의 잔뼈 장소 링크는 Google(주 나라 JP).
- [ ] **Step 4: lint·typecheck·test 뒤 커밋** — `feat: 장소마다 네이버/Google 지도 고르기 (#134)`.

### Task 5: 예산 처음 통화

**Files:**
- Modify: `src/app/trips/[id]/budget-section.tsx:23`

**Interfaces:**
- Consumes: `loadTripRegions` (Task 3), `countryCurrency`(`countries.ts`).

- [ ] **Step 1: 바꾸기** — `const main = (await loadTripRegions(userId, trip.id)).mainCountryCode; const local = main ? countryCurrency(main) : null;`. 예산이 있거나 `!trip.canEdit` 면 지금처럼 부르지 않는다(로더 호출도 그 조건 안에서).
- [ ] **Step 2: 브라우저 확인** — 예산 없는 (가) 여행에서 예산 정하기를 열면 현지 통화 JPY 와 기준환율 칸, 장소 없는 여행은 현지 통화 빈칸.
- [ ] **Step 3: 커밋** — `feat: 예산 처음 통화를 일정 장소의 나라로 (#134)`.

### Task 6: 양식에서 두 칸 빼기와 마이그레이션

**Files:**
- Modify: `src/db/schema.ts:110` (`destination` 에 `.default("")`), `src/db/queries/trips.ts:79-86` (`tripColumns`·`TripRow` 에서 두 칸 제외), `src/db/queries/trip-records.ts:121-122`, `src/lib/trip-input.ts`, `src/lib/trip-input.test.mjs`, `src/app/trips/actions.ts:23,27`, `src/app/trips/trip-form.tsx`, `src/app/trips/new/page.tsx`, `src/app/trips/[id]/edit/page.tsx`, `trip: Trip` 을 받는 섹션들(`budget-section.tsx`·`schedule-section.tsx`·`map-section.tsx`·`budget-data.ts`)의 타입, `src/lib/countries.ts`(안 쓰게 된 `countryOptions`·`countryNameIndex` 등만 지움), `src/app/trips/[id]/region-field.tsx:48`·`src/app/account/delete/heir-select.tsx:28` 주석, `.claude/rules/ui.md`(`country-field.tsx` 언급 → `region-field.tsx`), `.claude/rules/maps.md`(지명 표 항목 지움, 경로 목록의 `scripts/build-place-names.mjs` 지움)
- Delete: `src/app/trips/country-field.tsx`, `src/lib/place-match.ts`, `src/lib/place-match.test.mjs`, `src/lib/place-names.ts`, `src/lib/place-names.test.mjs`, `scripts/build-place-names.mjs`
- Create (생성물): `drizzle/0020_*.sql`, `drizzle/meta/*`

**Interfaces:**
- Produces: `TripFields = { title; startDate; endDate; notes }`, `TripInput = { title; startDate; endDate; notes: string | null }`. `TripRow` 에 `destination`·`countryCode` 없음.

- [ ] **Step 1: 시험 고치기** — `trip-input.test.mjs` 에서 여행지·나라 시험을 지우고, `destination`·`countryCode` 를 넘겨도 결과 `value` 에 없음을 단언하는 시험 하나.
- [ ] **Step 2: 입력·양식·Action** — 두 필드와 오류 문구("여행지를 입력해 주세요.", "나라를 목록에서 다시 골라 주세요.")를 지운다. 양식에 안내 문구(Global Constraints)를 `Field` 설명 글자 모양으로 제목 칸 아래에.
- [ ] **Step 3: 스키마와 읽기** — `destination` 에 `.default("")`(NOT NULL 유지). `tripColumns` 에서 두 칸 제외, `trip-records.ts` 의 INSERT·SELECT 에서 두 칸 제외. `grep -rn "destination\|countryCode\|country_code" src` 로 `trips` 의 두 칸이 남은 곳이 `schema.ts` 와 지역(`places`)·Google 응답 쪽뿐인지 본다.
- [ ] **Step 4: 마이그레이션** — `npm run db:generate`. 기대 SQL: `ALTER TABLE "trips" ALTER COLUMN "destination" SET DEFAULT '';` 한 줄. `npm run db:migrate`(로컬). 파일은 손으로 고치지 않는다.
- [ ] **Step 5: 지우기와 규칙 문서** — 위 Delete 목록, 주석·`.claude/rules` 고치기.
- [ ] **Step 6: 확인** — lint·typecheck·test. 브라우저: 새 여행 양식에 제목·날짜·메모·안내만, 만들기 성공, 고치기 저장 성공, 개발 DB 에서 새 여행의 `destination` 이 `''`.
- [ ] **Step 7: 커밋** — `feat: 새 여행 양식에서 여행지·나라 칸 빼기 (#134)`.

### Task 7: 통계의 여행 나라

**Files:**
- Modify: `src/db/queries/stats.ts` (`lt` 에서 `country_code` 제외, `tripCountries` 집계), `src/lib/stats-shape.ts` (`StatsRaw.tripCountries`, `shapeStats` 두 번째 인자), `src/lib/stats-shape.test.mjs`, `src/app/api/internal/stats/route.ts:49`(위험 경로), `src/lib/region-lookup.ts` (한국 나라 지역 ID 내보내기)

**Interfaces:**
- Produces:
  ```ts
  // StatsRaw
  tripCountries: { countryPlaceId: string | null; trips: number }[];
  // shapeStats(raw, region: (ids: RegionIds) => { countryCode: string | null; label: string }, asOfDate)
  // 응답의 tripCountries 는 지금처럼 { country: string | null; trips: number }[] (나라 코드, 같은 코드는 합침)
  // region-lookup.ts
  export const KR_COUNTRY_PLACE_ID: string;
  ```

- [ ] **Step 1: 실패하는 시험** — `stats-shape.test.mjs`: `tripCountries` 원재료 `[{countryPlaceId:"jp",trips:2},{countryPlaceId:"jp2",trips:1},{countryPlaceId:null,trips:1}]`, `region` 가짜가 `jp`·`jp2` 를 모두 `"JP"` 로 → 응답 `[{country:"JP",trips:3},{country:null,trips:1}]`(여행 수 내림차순, null 은 뒤).
- [ ] **Step 2: 실패 확인** — `npm test`.
- [ ] **Step 3: SQL** — 세는 장소 CTE(Task 3 과 같은 정의, `lt` 여행, 0시 전에 만든 행) → 한국 규칙(인자 `KR_COUNTRY_PLACE_ID`) → 여행별 DISTINCT `country_place_id`(NULL 제외) → 나라별 여행 수. 나라를 아는 세는 장소가 없는 여행은 `country_place_id NULL` 로 한 번. 결과는 지금처럼 `json_agg`. `stats.ts` 가 `KR_COUNTRY_PLACE_ID` 를 `region-lookup.ts` 에서 import 한다.
- [ ] **Step 4: `shapeStats` 와 route** — 두 번째 인자를 `{countryCode,label}` 을 돌려주는 함수로 바꾸고, `placeRegions` 는 `.label`, `tripCountries` 는 `.countryCode` 로 묶는다(코드 모름은 null 에 합침). route 는 `shapeStats(raw, placeRegionLabel, asOfDate)`.
- [ ] **Step 5: 확인** — `npm test`. 개발 DB 에서 `curl -s localhost:3000/api/internal/stats -H 'x-stats-key: <로컬 시험 열쇠>'` 의 `tripCountries` 가 Task 3 시험 여행과 맞는다((가)(나) JP, (다) KR·JP 각 1, 장소 없는 여행 null).
- [ ] **Step 6: 커밋** — `feat: 통계 여행 나라를 일정 장소 기준으로 (#134)`.

### Task 8: PR 1 마무리

- [ ] **Step 1: 두 칸이 없는 DB 에서 PR 1 코드 확인(설계 §6.3)** — 개발 DB 에서만 `ALTER TABLE trips DROP COLUMN destination, DROP COLUMN country_code;` 를 직접 실행하고 목록·홈·여행 화면·고치기 저장·여행 지우기(기록 떼어 내기)·통계 주소가 오류 없이 도는지 본다. 새 여행 만들기는 실패해야 정상. 끝나면 `npm run db:reset:dev` 로 되돌린다.
- [ ] **Step 2: 위험 경로 확인** — `git fetch origin main` 뒤 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'`. 기대: `src/db/schema.ts`, `drizzle/…`, `.claude/rules/ui.md`, `.claude/rules/maps.md`, `src/app/api/internal/stats/route.ts`.
- [ ] **Step 3: 리뷰** — `/code-review`. 인가 범위 쿼리(`trip-regions.ts`)를 더했으니 `/security-review` 도.
- [ ] **Step 4: PR 본문** — 맨 위 "사람 확인 필요"(위험 경로와 이유), 마이그레이션 SQL 전문, 파괴적 아님, "옛 코드와 새 DB" 두 판정(설계 §6.3 PR 1), 받아들인 위험 없음. `Closes` 는 달지 않는다(PR 2 가 닫는다). 사용자가 써 볼 것은 #117 에.

### Task 9: PR 2 — 두 칸 삭제 (PR 1 배포 READY 뒤, 별도 PR)

- [ ] **Step 1: 멈추고 보고** — 파괴적 마이그레이션이라 PR 을 열기 전에 사용자에게 무엇이 지워지는지(여행 4개의 옛 여행지 글자·나라 코드, 되살릴 수 없음)와 몇 분 동안 새 여행 만들기가 실패할 수 있음을 알리고 승인을 받는다.
- [ ] **Step 2: 스키마** — `schema.ts` 에서 `destination`·`countryCode`·`trips_country_code_check` 를 지우고 `npm run db:generate`, 로컬 `npm run db:migrate`.
- [ ] **Step 3: PR** — SQL 전문, 파괴적, 옛 코드와 새 DB(설계 §6.3 PR 2), 받아들인 위험(새 여행 만들기 몇 분 실패). `Closes #134`. 머지 뒤 `docs/status.md` 롤백 금지선에 PR 1 배포를 더한다.
- [ ] **Step 4: 처리방침** — 2026-12-12 이후 #194 개정 PR 에 '여행지, 나라' 빼기를 함께 넣도록 #194 에 댓글로 남긴다.

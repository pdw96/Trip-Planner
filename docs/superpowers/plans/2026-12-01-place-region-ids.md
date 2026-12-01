# 장소 나라·지역 저장 (#133) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 장소를 넣으면 서버가 Google Geocoding 으로 나라·도·시군의 Place ID 를 받아 저장하고, 우리 지역 표로 이름을 보이며, 모르면 장소 고치기에서 고를 수 있게 한다.

**Architecture:** `places` 에 지역 ID 세 칸 + 출처 + 물은 시각을 더한다. 순수 모듈 둘(`region-ids.ts`: Geocoding 응답에서 ID 꺼내기·다시 물을지, `regions.ts`: 표로 이름·고르기 목록·검증)과 생성된 표(`region-table.ts`)를 서버 전용 래퍼(`region-lookup.ts`)가 묶는다. 넣기 두 경로와 지도 칸 로더(지금 장소 채우기)가 `fetchRegionIds` 를 부른다.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle ORM(neon-http), Google Geocoding API(웹 서비스, 서버 키), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-01-place-region-ids-design.md`

## Global Constraints

- 저장하는 Google 값은 Place ID 뿐. Geocoding 응답의 이름·주소·`formatted_address` 는 읽지도 저장하지도 않는다(설계 §3.1).
- 순수 모듈(`src/lib/region-ids.ts`, `src/lib/regions.ts`)은 다른 모듈을 import 하지 않는다(타입 import 제외). 표는 부르는 쪽이 넘긴다.
- 지역 표 전체를 브라우저로 보내지 않는다. 고르기 목록은 Server Action 이 그 나라 줄만 돌려준다.
- 한국 도 이름: 특별시·광역시·특별자치시는 짧게(서울, 부산, 대구, 인천, 광주, 대전, 울산, 세종), 도는 지금 공식 이름(경기도, 강원특별자치도, 충청북도, 충청남도, 전북특별자치도, 전라남도, 경상북도, 경상남도, 제주특별자치도). 표 구조는 Google 을 따른다(나주 → 전라남도, 군위 → 경상북도).
- 한 줄 모양: 해외 "일본 · 후쿠오카현", 한국 도 "강원특별자치도 · 강릉", 한국 광역시 "부산", 광역시 아래 군 "부산 · 기장", 나라만 "한국 · 지역 모름", 모름 "지역 모름".
- 다시 묻기: `region_source IS NULL` 이고 좌표가 있고, `region_checked_at IS NULL` 이거나 (`country_place_id IS NULL` 이고 `region_checked_at` 이 24시간 넘게 지남).
- 사용자 오류 문구는 한국어. Server Action 순서: `getCurrentUser()` → 필드별 검증 → `userId` 범위 쿼리 → 무효화(`CLAUDE.md`).
- 서버 로그: `[geocoding] <동작>: HTTP <상태> <status>` 와 `[regions] 표에 없는 ID: <종류> <ID>` 만. 키·주소·좌표를 찍지 않는다.
- 마이그레이션은 `npm run db:generate` 결과 그대로(손으로 고치지 않음). 적용은 사람 `human-approved` 뒤 `npm run db:migrate`(실행 직전 사람 확인).
- 커밋 전 `npm run lint`, `npm run typecheck`, `npm test` 통과.

## Review Focus

1. Geocoding 이 `OVER_QUERY_LIMIT`·`REQUEST_DENIED`·시간 초과로 실패할 때 장소 넣기는 성공하고 지역 칸만 비며, 다음 날 지도 칸 로더가 다시 묻는다 → Task 2 `pickRegionIds` 시험 + Task 5 액션 흐름.
2. 사용자가 고른 지역(`region_source = 'user'`)을 지도 칸 로더의 자동 채우기가 덮어쓰지 않는다 → Task 4 `setPlaceRegion` 조건 + PGlite 확인.
3. 고치기에서 표에 없는 ID, 다른 나라의 도, 다른 도의 시군을 보내면 저장하지 않고 "지역을 다시 골라 주세요." → Task 3 `isValidRegionPick` 시험 + Task 7 액션.
4. 장소 고치기에서 지역을 건드리지 않고 저장하면 `region_source` 가 바뀌지 않는다(자동 값이 'user' 로 굳지 않음) → Task 7.
5. 같은 여행에 이미 있는 Google 장소를 일정에서 고르면 Geocoding 을 부르지 않는다(지금 좌표 호출과 같음) → Task 5.

---

### Task 1: 스키마와 마이그레이션

**Files:**
- Modify: `src/db/schema.ts:203-235` (`places`)
- Create: `drizzle/0012_*.sql`, `drizzle/meta/*` (생성)

**Interfaces:**
- Produces: `places.countryPlaceId`, `places.regionPlaceId`, `places.cityPlaceId` (text, null 가능), `places.regionSource` (text, null 가능, `'google' | 'user'`), `places.regionCheckedAt` (timestamptz, null 가능). `Place` 타입에 같은 이름 필드.

- [ ] **Step 1:** `places` 에 다섯 칸을 더한다. DB 칸 이름 `country_place_id`, `region_place_id`, `city_place_id`, `region_source`, `region_checked_at`(`withTimezone: true`). 검사 제약 `check("places_region_source_check", sql\`${t.regionSource} in ('google', 'user')\`)`. 칸 위에 한 줄 주석: Google Place ID 만 저장(약관 일반 조항 3), 이름은 `region-lookup.ts`.
- [ ] **Step 2:** `npm run db:generate`. Expected: 새 SQL 하나, `ALTER TABLE "places" ADD COLUMN` 다섯 줄 + `ADD CONSTRAINT "places_region_source_check" CHECK (...)`. DROP·NOT NULL·타입 변경이 없음을 눈으로 확인.
- [ ] **Step 3:** `npm run typecheck` 통과.
- [ ] **Step 4:** Commit `feat: places 에 지역 Place ID 칸 (#133)`.

### Task 2: Geocoding 응답에서 지역 ID 꺼내기 (순수)

**Files:**
- Create: `src/lib/region-ids.ts`
- Test: `src/lib/region-ids.test.mjs`

**Interfaces:**
- Produces:
  - `type RegionIds = { countryPlaceId: string | null; regionPlaceId: string | null; cityPlaceId: string | null }`
  - `const EMPTY_REGION_IDS: RegionIds` (셋 다 null)
  - `pickRegionIds(body: unknown, isMetroCounty: (placeId: string) => boolean): { ok: true; ids: RegionIds } | { ok: false }`
  - `const REGION_RETRY_MS = 24 * 60 * 60 * 1000`
  - `needsRegionCheck(p: { regionSource: string | null; regionCheckedAt: Date | null; countryPlaceId: string | null; lat: number | null; lng: number | null }, now: Date): boolean`

- [ ] **Step 1: 실패하는 시험 작성** (응답 모양은 Geocoding 웹 서비스 JSON: `{ status, results: [{ place_id, types }] }`)
  - `picks country, admin1 and locality ids` — 경포 모양(`political`/`locality`/`administrative_area_level_1`/`country` 줄) → `{ countryPlaceId: "C", regionPlaceId: "R", cityPlaceId: "L" }`.
  - `takes the first result of each type` — `locality` 두 줄이면 앞 것.
  - `uses a metro county from sublocality_level_1` — 기장 모양: `sublocality_level_1`(id "K") + `locality`(id "BUSAN_L") + `administrative_area_level_1`(id "BUSAN_R"); `isMetroCounty = (id) => id === "K"` → `cityPlaceId: "K"`. 같은 응답에 `isMetroCounty = () => false` → `cityPlaceId: "BUSAN_L"`.
  - `country only` — 해운대해수욕장 모양(`street_address`, `postal_code`, `country`) → `{ countryPlaceId: "C", regionPlaceId: null, cityPlaceId: null }`.
  - `ZERO_RESULTS is a checked empty answer` → `{ ok: true, ids: EMPTY_REGION_IDS }`.
  - `transient statuses fail` — `OVER_QUERY_LIMIT`, `REQUEST_DENIED`, `UNKNOWN_ERROR`, `INVALID_REQUEST`, 그리고 `null`·`"x"`·`{ status: "OK" }`(results 없음) → `{ ok: false }`.
  - `ignores rows without a string place_id`.
  - `needsRegionCheck`: (a) source "user" → false, (b) 좌표 null → false, (c) checkedAt null → true, (d) country 있음 + checkedAt 2년 전 → false, (e) country null + checkedAt 25시간 전 → true, (f) country null + checkedAt 23시간 전 → false.
- [ ] **Step 2:** `npm test` → 새 시험 FAIL(모듈 없음).
- [ ] **Step 3:** `region-ids.ts` 구현. `status === "OK"` 만 결과를 읽고 `ZERO_RESULTS` 는 빈 답, 그 밖은 실패.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: Geocoding 응답에서 지역 Place ID 꺼내기 (#133)`.

### Task 3: 지역 표 만들기와 이름·고르기·검증 (순수 + 데이터)

**Files:**
- Create: `src/lib/regions.ts`, `src/lib/regions.test.mjs`
- Create: `scripts/region-table/build.mjs` (맨 위 한 줄: 왜 필요한지 — 지역 표를 다시 만들 때 쓴다), `src/lib/region-table.ts` (생성물)
- Create: `src/lib/region-lookup.ts` (`import "server-only"`)

**Interfaces:**
- Consumes: `RegionIds` (Task 2).
- Produces (`regions.ts`):
  - `type RegionKind = "country" | "region" | "metro" | "city"` — `metro` 는 한국 특별시·광역시·특별자치시, 그 아래 `city` 는 군만.
  - `type RegionRow = readonly [placeId: string, kind: RegionKind, countryCode: string, name: string, parentId: string | null]`
  - `type RegionIndex` (불투명), `indexRegions(rows: readonly RegionRow[]): RegionIndex`
  - `regionLabel(index: RegionIndex, ids: RegionIds): { countryCode: string | null; label: string; unknownIds: string[] }`
  - `isMetroCounty(index: RegionIndex, placeId: string): boolean` (부모가 `metro` 인 `city`)
  - `type RegionOption = { id: string; name: string }`
  - `regionPickerOptions(index: RegionIndex, countryPlaceId: string | null): { countries: RegionOption[]; regions: (RegionOption & { cities: RegionOption[] })[] }` — 나라는 이름 가나다순, 도는 이름순, 한국은 도마다 시군을 단다(해외는 `cities: []`).
  - `isValidRegionPick(index: RegionIndex, pick: RegionIds): boolean` — 나라·도는 필수, 시군은 선택. 나라 줄 kind `country`, 도 줄 kind `region|metro` 이고 부모 = 나라, 시군 줄 kind `city` 이고 부모 = 도.
- Produces (`region-table.ts`): `export const REGION_ROWS: readonly RegionRow[]`
- Produces (`region-lookup.ts`): `placeRegionLabel(ids: RegionIds): { countryCode: string | null; label: string }` (표에 없는 ID 를 `[regions] 표에 없는 ID: <종류> <ID>` 로 서버 인스턴스당 한 번 로그), `regionIsMetroCounty(placeId: string): boolean`, `regionOptions(countryPlaceId: string | null)`, `isValidPick(pick: RegionIds): boolean`.

- [ ] **Step 1: 실패하는 시험 작성** (`regions.test.mjs`, 작은 고정 표로)
  - 고정 표: KR(나라), `KR_GW`(region 강원특별자치도) ← `GN`(city 강릉), `KR_BS`(metro 부산) ← `GJ`(city 기장), JP(나라), `JP_FK`(region 후쿠오카현).
  - `regionLabel`: `{JP, JP_FK, X}` → "일본 · 후쿠오카현"(해외 시군 무시), `{KR, KR_GW, GN}` → "강원특별자치도 · 강릉", `{KR, KR_GW, null}` → "강원특별자치도", `{KR, KR_BS, KR_BS}` → "부산", `{KR, KR_BS, GJ}` → "부산 · 기장", `{KR, null, null}` → "한국 · 지역 모름", 셋 다 null → "지역 모름", `{KR, "NEW", null}` → "한국 · 지역 모름" + `unknownIds: ["NEW"]`, `{null, JP_FK, null}` → "일본 · 후쿠오카현"(도 줄의 나라 코드로), `countryCode` 확인.
  - `isMetroCounty`: GJ → true, GN → false, 없는 ID → false.
  - `isValidRegionPick`: 맞는 조합 true, 시군 없이 true, 도 없음 false, 표에 없는 ID false, JP + KR_GW false, KR_GW + GJ(다른 도의 시군) false, 도 자리에 시군 ID false.
  - `regionPickerOptions(KR)`: 도 목록에 강원(시군 [강릉])·부산(시군 [기장]); `regionPickerOptions(null)`: `regions: []`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** `regions.ts` 구현. 나라 이름은 표의 `name`(만들 때 `Intl.DisplayNames("ko")` 로 채움).
- [ ] **Step 4:** `npm test` → PASS. Commit `feat: 지역 표 이름·고르기·검증 (#133)`.
- [ ] **Step 5: 표 만들기 스크립트** `scripts/region-table/build.mjs` (Node, 서버 키 `GOOGLE_MAPS_SERVER_KEY` 로 `https://maps.googleapis.com/maps/api/geocode/json` 역지오코딩, `language=ko`, 초당 10건 이하, 응답은 scratchpad 에 캐시해 다시 돌릴 때 재사용하고 커밋하지 않음).
  - 입력(받아서 scratchpad 에 둠, 커밋 안 함): Natural Earth `ne_10m_admin_1_states_provinces`(대표점 `latitude`·`longitude`, `name_ko` 없으면 `name_en`; `raw.githubusercontent.com/nvkelso/natural-earth-vector` 또는 `www.naturalearthdata.com`), admdongkor 2026-10-01판(`raw.githubusercontent.com/vuski/admdongkor`, 시군구별 행정동 하나의 내부 점), 나라는 `COUNTRY_CODES` 마다 `components=country:XX` 정지오코딩의 `country` 결과.
  - 한국 줄은 Natural Earth 대신 admdongkor 와 위 Global Constraints 의 도 이름 목록으로 만든다. 도·metro 의 ID 는 시군 점의 역지오코딩 결과에서 `administrative_area_level_1` 로 받고, 부모·이름은 그 ID 기준으로 묶는다(Google 구조). 광역시 아래 군 5개(기장·달성·울주·강화·옹진)는 `sublocality_level_1` ID 로 받는다. 군위는 Google 대로 경상북도 아래 `locality`.
  - 같은 ID 에 이름이 여럿 걸리거나 결과가 없으면 검토 목록(`scratchpad/region-review.txt`)에 쓰고 표에서는 첫 이름을 쓴다. 검토 목록의 한국 줄은 모두 손으로 정한 뒤 다시 만든다.
  - 출력 `src/lib/region-table.ts`: 머리 주석에 데이터 판(Natural Earth 5.1.x 판 이름, admdongkor `ver20261001`)·받은 날짜·만든 날짜·만드는 법·라이선스(Natural Earth 퍼블릭 도메인, admdongkor CC BY 4.0 + 공공누리 1유형). 한 줄에 한 행.
- [ ] **Step 6: 표 확인 시험** (`regions.test.mjs` 에 실제 표로): 시험 파일에서 `region-table.ts` 를 import 해도 된다(데이터 파일, 다른 모듈 없음).
  - 한국 도·metro 17개가 위 이름 목록과 정확히 같다.
  - `KR` 아래 `city` 중 부모가 metro 인 것은 정확히 5개, 이름 {기장, 달성, 울주, 강화, 옹진}.
  - 시험에서 받은 ID(설계 §3.2)가 있으면 이름을 확인: 강원 `ChIJiY2WWew3`로 시작하는 ID → "강원특별자치도", 후쿠오카 `ChIJJbF-93qB` → "후쿠오카현", 전북 `ChIJXbhMo3ZA` → "전북특별자치도", 나주 `ChIJy9IgWRsu` 의 부모 이름 → "전라남도", 군위 `ChIJWXjSTYHT` 의 부모 이름 → "경상북도".
  - 모든 행의 부모가 표 안에 있고, ID 가 겹치지 않는다.
- [ ] **Step 7:** `region-lookup.ts` 를 쓴다(표를 한 번 `indexRegions`).
- [ ] **Step 8:** `npm test`, `npm run typecheck` → PASS. `region-table.ts` 크기를 PR 본문에 적는다. Commit `feat: 지역 표 (#133)`.

### Task 4: 쿼리 — 넣기·채우기·고치기·기록 복사

**Files:**
- Modify: `src/db/queries/places.ts` (`createPlace`, `updatePlace`, 새 `setPlaceRegion`)
- Modify: `src/db/queries/schedule-items.ts:270-358` (`chosenPlaceCtes`, `createScheduleItemWithNewPlace`, `updateScheduleItemWithNewPlace`)
- Modify: `src/db/queries/trip-records.ts:113-119` (`new_places`)

**Interfaces:**
- Consumes: `RegionIds`, `EMPTY_REGION_IDS` (Task 2).
- Produces:
  - `type FetchedRegion = { ids: RegionIds; checked: boolean }` (`places.ts` 에서 export) — `checked=false` 면 일시적 실패: ID 비우고 `region_checked_at = null`, `region_source = null`. `checked=true` 면 ID 저장, `region_source = 'google'`, `region_checked_at = now()`.
  - `createPlace(userId, tripId, input, coords, region: FetchedRegion)`
  - `createScheduleItemWithNewPlace(userId, tripId, input, coords, region: FetchedRegion)`, `updateScheduleItemWithNewPlace(userId, tripId, itemId, input, coords, region: FetchedRegion)` — `chosenPlaceCtes` 의 INSERT 가 다섯 칸을 넣는다(이미 있는 장소를 고르면 지역은 그대로).
  - `setPlaceRegion(userId: string, tripId: string, placeId: string, region: FetchedRegion, checkedAt: Date): Promise<void>` — `placeCondition` + `region_source IS DISTINCT FROM 'user'`. `checked=false` 면 ID 는 그대로 두고 `region_checked_at = checkedAt` 만 쓴다(하루 뒤 다시).
  - `updatePlace(userId, tripId, placeId, input: { label; category; memo; region: RegionIds | null })` — `region` 이 null 이 아니면 같은 UPDATE 에서 세 ID + `region_source = 'user'` + `region_checked_at = now()`.

- [ ] **Step 1:** 위 시그니처대로 고친다. 기록 복사 `new_places` 의 INSERT·SELECT 칸 목록에 다섯 칸을 더한다.
- [ ] **Step 2:** PGlite 하네스(scratchpad, 커밋 안 함, `docs/status.md` '쿼리 구조')로 SQL 확인: (a) `setPlaceRegion` 이 `region_source='user'` 행을 바꾸지 않음, (b) 남의 여행 장소 id 로 0행, (c) `chosenPlaceCtes` 새 장소에 지역이 들어가고 이미 있던 장소는 그대로, (d) 떼기 CTE 가 다섯 칸을 복사, (e) `updatePlace` 에 region null 이면 지역 칸 그대로.
- [ ] **Step 3:** `npm run typecheck` 는 Task 5 에서 호출부를 고친 뒤 통과하므로 여기서는 쿼리 파일만 컴파일 오류가 호출부뿐인지 본다.
- [ ] **Step 4:** Commit (Task 5 와 함께 해도 된다) `feat: 장소 지역 저장 쿼리 (#133)`.

### Task 5: Geocoding 호출과 넣기 경로

**Files:**
- Modify: `src/lib/google-maps-server.ts` (새 `fetchRegionIds`)
- Modify: `src/app/trips/place-actions.ts` (`createPlaceAction`)
- Modify: `src/app/trips/schedule-actions.ts:343-420` (`GoogleResolution`, `resolveGooglePlace`, `writeWithPlace`, 두 호출부)

**Interfaces:**
- Consumes: `pickRegionIds` (Task 2), `regionIsMetroCounty` (Task 3), `FetchedRegion`·쿼리 (Task 4).
- Produces: `fetchRegionIds(coords: { lat: number; lng: number }): Promise<FetchedRegion>` — 서버 키 없음·HTTP 오류·시간 초과(5초)·`pickRegionIds` 실패 → `{ ids: EMPTY_REGION_IDS, checked: false }`. 요청은 `GET https://maps.googleapis.com/maps/api/geocode/json?latlng=<lat>,<lng>&language=ko` + 키(머리글 `X-Goog-Api-Key` 가 되면 그것, 안 되면 `key` 쿼리. 어느 쪽이든 URL·키를 로그에 넣지 않음). 로그 `[geocoding] region: HTTP <n> <status>`.

- [ ] **Step 1:** `fetchRegionIds` 구현. 이 컨테이너에서 실제 키로 한 번 불러(경포해변 좌표 37.8058, 128.8966) 세 ID 가 오는지 확인하고, 머리글 방식이 되는지 기록한다.
- [ ] **Step 2:** `createPlaceAction`: `fetchPlaceCoords` 성공 뒤 `fetchRegionIds(coords)` → `createPlace(..., region)`. 지역 실패는 넣기를 막지 않는다.
- [ ] **Step 3:** `resolveGooglePlace` 의 `kind: "new"` 에 `region: FetchedRegion` 을 더하고, `writeWithNewPlace(input, coords, region)` 로 넘긴다. `existing` 경로는 Geocoding 을 부르지 않는다.
- [ ] **Step 4:** `npm run lint`, `npm run typecheck`, `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: 장소를 넣을 때 지역 Place ID 받기 (#133)`.

### Task 6: 지금 장소 채우기 (지도 칸 로더)

**Files:**
- Modify: `src/app/trips/[id]/map-section.tsx` (`refreshStaleCoords` 다음)

**Interfaces:**
- Consumes: `needsRegionCheck` (Task 2), `fetchRegionIds` (Task 5), `setPlaceRegion` (Task 4).
- Produces: `fillMissingRegions(userId: string, rows: Place[], now: Date): Promise<Place[]>` (이 파일 안) — 좌표 갱신 뒤의 행을 받아, `needsRegionCheck` 인 장소만 병렬로 묻고 저장한 값으로 행을 갱신해 돌려준다. 저장 실패는 화면을 막지 않는다(`[places] region: 지역 저장 실패` 로그, 행은 그대로).

- [ ] **Step 1:** 구현. 기록 여행도 같은 조건(읽기 접근)으로 채운다(시스템 값).
- [ ] **Step 2:** dev 서버에서 지역이 빈 장소가 있는 여행을 열어 DB 의 다섯 칸이 채워지고, 다시 열면 Geocoding 을 부르지 않는지(서버 로그) 확인.
- [ ] **Step 3:** Commit `feat: 여행 화면을 열 때 지역 없는 장소 채우기 (#133)`.

### Task 7: 장소 줄 표시와 지역 고치기

**Files:**
- Modify: `src/app/trips/[id]/map-types.ts` (`PanelPlace`)
- Modify: `src/app/trips/[id]/map-section.tsx` (PanelPlace 만들기)
- Modify: `src/app/trips/[id]/place-row.tsx` (줄 표시, 고치기 양식)
- Create: `src/app/trips/[id]/region-field.tsx` (`"use client"`, 고치기 양식의 지역 칸)
- Modify: `src/app/trips/place-actions.ts` (`updatePlaceAction`, 새 `loadRegionOptionsAction`)
- Modify: `src/lib/place-input.ts` (필요하면 `PlaceFields` 에 지역 필드), `src/app/trips/messages.ts` (`REGION_INVALID = "지역을 다시 골라 주세요."`)

**Interfaces:**
- Consumes: `placeRegionLabel`, `regionOptions`, `isValidPick` (Task 3), `updatePlace` (Task 4).
- Produces:
  - `PanelPlace.regionLabel: string`, `PanelPlace.region: RegionIds`
  - `loadRegionOptionsAction(countryPlaceId: string | null): Promise<{ countries: RegionOption[]; regions: (RegionOption & { cities: RegionOption[] })[] } | null>` — 로그인 확인 뒤 `regionOptions`. 비로그인 → null. `countryPlaceId` 는 표에 없으면 null 로 본다.
  - 양식 필드 이름 `countryPlaceId`, `regionPlaceId`, `cityPlaceId`.

- [ ] **Step 1:** 장소 줄: 메모 줄 아래, 거리·일정 줄 위에 `text-sm text-sub` 로 `regionLabel`.
- [ ] **Step 2:** `region-field.tsx`: 처음에는 `regionLabel` + [바꾸기] 버튼. 누르면 `loadRegionOptionsAction(place.region.countryPlaceId)` 로 목록을 받아 나라 → 도 → (시군이 있으면) 시군 `<select>` 를 보인다. 나라를 바꾸면 다시 부른다. 접힌 동안에는 지역 필드를 보내지 않는다(이름 없는 요소). 아래에 출처 한 줄: "지역 데이터: Natural Earth, 행정동 경계(vuski/admdongkor, CC BY 4.0)". 기록 여행(`readOnly`)에는 칸이 없다.
- [ ] **Step 3:** `updatePlaceAction`: `formData` 에 `regionPlaceId` 가 있으면 세 필드를 문자열로 읽어(빈 시군은 null) `isValidPick` → 틀리면 `errors.region = REGION_INVALID` 로 돌려준다(저장 안 함). 맞으면 `updatePlace(..., { ..., region })`. 없으면 `region: null`.
- [ ] **Step 4:** `npm run lint`, `npm run typecheck`, `npm test` → PASS.
- [ ] **Step 5: 브라우저 확인** (`run` 스킬, Playwright, 휴대폰 너비 390). 로그인 화면은 `docs/status.md` '로그인한 화면의 브라우저 확인'(임시 테스트 계정은 사용자 승인) 또는 '#97 DB 없이 화면 확인' 방식. 확인: 장소 줄의 지역 글자, "지역 모름" 장소에서 [바꾸기] → 한국 → 부산광역시 → 기장 → 저장 → "부산 · 기장", 지역을 건드리지 않고 이름표만 저장하면 `region_source` 가 그대로, `page.route` 로 `regionPlaceId` 를 다른 나라 도로 바꿔 보내면 "지역을 다시 골라 주세요."
- [ ] **Step 6:** Commit `feat: 장소 줄에 지역 보이기, 장소 고치기에서 지역 고르기 (#133)`.

### Task 8: 마무리와 PR

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-place-region-ids-design.md` (머리: "사용자 승인(2026-12-01). 빌더 확인(서브에이전트) 반영.")
- 지움: `src/app/e2e-region-spike/`(커밋된 적 없음), `.git/info/exclude` 의 그 줄

- [ ] **Step 1:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` 통과.
- [ ] **Step 2:** `/code-review`, `/security-review`(장소 쓰기·소유권 조건을 건드림). 막는 지적 처리.
- [ ] **Step 3:** PR #136 본문: 맨 위 "사람 확인 필요"(위험 경로: `src/db/schema.ts`, `drizzle/**`), `Closes #133`, 마이그레이션 SQL 전문, 파괴적 아님, "옛 코드와 새 DB" 두 시점 판정(설계 §6.8), 표 크기·출처, 운영 브라우저 키 Geocoding 은 빼도 된다는 안내, 남은 지적.
- [ ] **Step 4:** draft 해제 → Codex 리뷰를 본다. 자동 머지는 켜지 않는다(마이그레이션 PR). 사람이 `human-approved` 를 붙이면 실행 직전 확인을 받고 `npm run db:migrate`, 성공하면 자동 머지.
- [ ] **Step 5:** 배포 READY 뒤 새 장소 하나로 지역이 붙는지, 지금 장소 17곳이 채워졌는지 DB 로 확인해 PR 댓글. 안 열린 여행은 #117 에 "여행을 한 번씩 열기". `docs/status.md` '다음 할 일'·'알아 둘 것' 갱신.

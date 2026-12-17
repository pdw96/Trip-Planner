# 국내 여행은 카카오 — ① 여행 종류·카카오 장소 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 새 여행을 국내/해외로 나누고, 국내 여행은 Google·네이버를 부르지 않고 카카오로 장소를 찾고 넣고 카카오맵 링크를 연다. 모두 꺼 둔 채 머지한다.

**Architecture:**
- 여행 종류(`trips.kind`)에서 장소 공급자(`'google' | 'kakao'`)를 정한다. 그 값 하나로 화면(검색 칸·지도 칸·링크)과 Server Action·하루 동선이 갈린다. 공급자를 정하는 것은 순수 모듈 `src/lib/trip-kind.ts` 한 곳이다.
- 카카오 호출은 서버만 한다(REST 키). 브라우저는 우리 Route Handler 로 검색한다.
- 장소를 넣을 때 서버가 같은 검색을 다시 불러 그 id 가 결과에 있을 때만 좌표를 쓴다.
- 기존 여행(`kind` null)과 해외 여행의 Google 경로는 그대로 두고, Google 경로가 카카오 행(`google_place_id` null)을 건너뛰게만 한다.

**Tech Stack:** Next.js 16 App Router(Server Action·Route Handler), Drizzle(`pg`), `node --test` 단위 시험, Biome.

**Spec:** `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md` (① 단계만. ②·③ 은 다른 계획). 실행하는 사람은 설계와 이 계획을 함께 읽는다.

## Global Constraints

- 처리방침 표지 `kakaoMaps` 를 다는 판은 이 PR 에서 만들지 않는다. 프로덕션에서 카카오 기능은 꺼진 채다.
- 켜짐 판단은 `kakaoMapsEnabled()` 하나다. 프로덕션(`VERCEL_ENV=production`)은 표지만 보고, 그 밖은 `KAKAO_MAPS_DEV=1` 일 때도 켠다.
- 꺼져 있으면 여행 만들기에 종류 칸이 없고, `kind` 는 null 로 저장한다. 보낸 `kind` 값은 무시한다.
- 국내 여행(`kind='domestic'`) 화면·Action·Route Handler 는 Google(`*.googleapis.com`, 지도 스크립트)·네이버를 부르지 않는다.
- 해외 여행(`kind='overseas'`)은 Google 그대로이고, 네이버 링크만 붙이지 않는다. 기존 여행(`kind` null)은 바뀌지 않는다.
- `kind` 는 만들 때만 정한다. 여행 고치기(`updateTripAction`·`updateTrip`)는 `kind` 를 읽지도 쓰지도 않는다.
- 카카오 키워드 검색: `GET https://dapi.kakao.com/v2/local/search/keyword.json`, 머리글 `Authorization: KakaoAK <KAKAO_REST_API_KEY>`, `size=15`, `page` 1~45, 시간 제한 5초.
- 검색어 `q` 는 다듬은 뒤 1~100자다.
- 카카오에서 저장하는 값은 `kakao_place_id`·`kakao_name`·좌표·`coords_fetched_at` 뿐이다. 주소·전화번호·`place_url` 은 저장하지 않는다.
- 로그는 `logServerError` 로 남기고, 검색어·장소 이름을 넣지 않는다: `[kakao] 장소 검색 실패 <HTTP 상태>`, `[kakao] 장소 검색 실패 <오류 이름>`.
- 사용자 문구(정확히):
  - 종류 안 고름: `국내 여행인지 해외 여행인지 골라 주세요.`
  - 종류 칸 도움말: `국내 여행은 카카오맵, 해외 여행은 Google 지도로 장소를 찾고 길을 안내해요.` / `만든 뒤에는 바꿀 수 없어요.`
  - 종류 표시: `국내 여행` / `해외 여행`
  - 지도 자리: `지도는 준비 중이에요`
  - 검색 출처: `검색 결과 제공: 카카오`
  - 검색 실패·키 없음: `지금은 장소를 검색할 수 없어요. 직접 적거나 잠시 뒤 다시 해 주세요.`
  - id 다시 확인 실패: `장소를 찾지 못했어요. 다시 검색해 주세요.`
- 환경 변수 이름: `KAKAO_REST_API_KEY`(서버, Vercel Production Sensitive), `KAKAO_MAPS_DEV`(로컬만). JS 키는 ② 에서 더한다.
- 단위 시험이 읽는 `src/lib/*.ts` 순수 모듈은 다른 모듈을 import 하지 않는다(`docs/status.md`).
- 커밋 전 `npm run lint`(출력을 파일로, 종료 코드 따로)·`npm run typecheck`·`npm test` 가 통과해야 한다.
- 마이그레이션은 `src/db/schema.ts` 를 고치고 `npm run db:generate` 로만 만든다. 생성된 SQL 은 손으로 고치지 않는다. 규칙은 `.claude/rules/migrations.md` 를 따른다.

## Review Focus

1. **국내 여행 화면을 열었을 때 Google·네이버 요청이 하나라도 나가는 것.** 지도 칸·일정 칸·장소 줄·이동 줄·`after()` 작업 모두에서 0건이어야 한다. → Task 8 의 브라우저 확인에서 네트워크 기록으로 본다.
2. **꾸민 요청.** 낡은 화면이나 꾸민 POST 가 국내 여행에 Google id 를, 해외·기존 여행에 카카오 id 를 보내면 저장하지 않고 거절해야 한다. → Task 5·6 의 시험.
3. **표지가 꺼진 프로덕션에서 `kind=domestic` 을 꾸며 보낸 여행 만들기.** `kind` 는 null 로 저장돼야 한다. → Task 3 의 시험.
4. **고른 뒤 검색 결과가 바뀐 경우.** 검색어를 고쳤거나 카카오 결과 순서가 바뀌어 다시 검색한 결과에 그 id 가 없으면 `장소를 찾지 못했어요. 다시 검색해 주세요.` 를 보이고, 다른 장소를 조용히 저장하지 않아야 한다. → Task 1(id 고르기 순수 함수)·Task 5 의 시험.
5. **국내 여행에서 나갈 때(떼어 낸 기록, #103).** 기록 여행에도 `kind`·카카오 장소가 복사되고, 잔뼈가 카카오 id 로 다시 이어져야 한다. → Task 6 의 로컬 DB 확인.

---

### Task 1: 순수 모듈 — 여행 종류, 카카오 응답, 켜짐 판단

**Files:**
- Create: `src/lib/trip-kind.ts`, `src/lib/trip-kind.test.mjs`
- Create: `src/lib/kakao-local.ts`, `src/lib/kakao-local.test.mjs`
- Modify: `src/lib/privacy-versions.ts`, `src/lib/privacy-versions.test.mjs`

**Interfaces:**
- Produces (`trip-kind.ts`):
  - `TRIP_KINDS = ["domestic", "overseas"] as const`, `type TripKind`
  - `isTripKind(v: unknown): v is TripKind`
  - `type PlaceProvider = "google" | "kakao"`
  - `placeProvider(kind: TripKind | null): PlaceProvider` — domestic → kakao, 그 밖 → google
  - `showsNaverLinks(kind: TripKind | null): boolean` — null 일 때만 true
  - `TRIP_KIND_LABELS: Record<TripKind, string>` = `{ domestic: "국내 여행", overseas: "해외 여행" }`
  - `kakaoMapsEnabledFor(o: { vercelEnv: string | undefined; devFlag: string | undefined; policyActive: boolean }): boolean`
- Produces (`kakao-local.ts`):
  - `type KakaoPlace = { kakaoPlaceId: string; name: string; address: string; category: PlaceCategoryCode; lat: number; lng: number }`. `PlaceCategoryCode` 는 이 파일 안에서 `"lodging"|"sight"|"food"|"cafe"|"etc"` 로 다시 적는다(순수 모듈 규칙).
  - `KAKAO_PAGE_SIZE = 15`, `KAKAO_PAGE_MAX = 45`, `KAKAO_QUERY_MAX = 100`, `KAKAO_PLACE_ID_PATTERN = /^\d{1,20}$/`
  - `parseKakaoKeyword(body: unknown): { places: KakaoPlace[]; isEnd: boolean }`
  - `kakaoCategory(code: string): PlaceCategoryCode`
  - `normalizeKakaoQuery(raw: string): string | null` — 공백을 다듬고 1~100자(코드 포인트)면 그 값, 아니면 null
  - `type KakaoPick = { kakaoPlaceId: string; query: string; page: number }`
  - `parseKakaoPick(raw: { kakaoPlaceId: string; kakaoQuery: string; kakaoPage: string }): KakaoPick | null`
  - `pickFromResults(places: KakaoPlace[], kakaoPlaceId: string): KakaoPlace | null`
  - `kakaoPlaceUrl(kakaoPlaceId: string): string`
  - `kakaoRouteUrl(from: KakaoPoint | null, to: KakaoPoint): string`, `type KakaoPoint = { label: string; lat: number; lng: number }`
- Produces (`privacy-versions.ts`): 항목 타입에 `kakaoMaps?: true`, `kakaoMapsActiveIn(list, now): boolean`, `kakaoMapsActive(now = new Date()): boolean`(다른 표지 래퍼와 같은 모양). `PRIVACY_VERSIONS` 는 바꾸지 않는다.

- [ ] **Step 1: 실패하는 시험을 쓴다**
  - `trip-kind.test.mjs`:
    - `placeProvider("domestic") === "kakao"`, `placeProvider("overseas") === "google"`, `placeProvider(null) === "google"`.
    - `showsNaverLinks(null) === true`, domestic·overseas 는 false.
    - `isTripKind("domestic")` true, `"both"`·`""`·`null` false.
    - `kakaoMapsEnabledFor`:
      - `{vercelEnv:"production", devFlag:"1", policyActive:false}` → false
      - `{vercelEnv:"production", devFlag:undefined, policyActive:true}` → true
      - `{vercelEnv:undefined, devFlag:"1", policyActive:false}` → true
      - `{vercelEnv:"preview", devFlag:undefined, policyActive:false}` → false
      - `{vercelEnv:undefined, devFlag:"0", policyActive:false}` → false
  - `kakao-local.test.mjs`:
    - 공식 문서 예시 모양의 응답을 넣는다. 문서 `documents[]`: `id`, `place_name`, `category_group_code`, `address_name`, `road_address_name`, `x`, `y`, `meta.is_end`.
    - `parseKakaoKeyword` 가 `{kakaoPlaceId:"26338954", name, address: road_address_name || address_name, category, lat: Number(y), lng: Number(x)}` 를 낸다.
    - 좌표가 숫자가 아니거나 한국 범위 밖(위도 33~39, 경도 124~132)이거나 id 가 패턴에 안 맞는 행은 버린다.
    - `kakaoCategory`: `FD6`→food, `CE7`→cafe, `AD5`→lodging, `AT4`·`CT1`→sight, `SW8`·`""`→etc.
    - `normalizeKakaoQuery("  해운대  ") === "해운대"`, `""`·101자 → null.
    - `parseKakaoPick`: id `"abc"`·page `"0"`·`"46"`·빈 query → null. 맞는 값 → `{kakaoPlaceId, query, page: 1}`.
    - `pickFromResults`: 있는 id → 그 장소, 없는 id → null.
    - `kakaoRouteUrl({label:"출발",lat:37.39477123,lng:127.11119217},{label:"도착",lat:37.41993056,lng:127.12628814})` 는 `https://map.kakao.com/link/by/traffic/%EC%B6%9C%EB%B0%9C,37.39477123,127.11119217/%EB%8F%84%EC%B0%A9,37.41993056,127.12628814` 이다(공식 문서 `landingURL` 예시와 같다).
    - `from` 이 null 이면 도착 장소 하나만 있는 길찾기 링크다. 형식은 Step 3 에서 정한다.
  - `privacy-versions.test.mjs`: `kakaoMapsActiveIn` 을 `naverLocalSearchActiveIn` 시험과 같은 세 경우(시행 전·시행일·표지 없는 판)로 본다.
- [ ] **Step 2: 실패를 본다** — `npm test` → 새 시험이 "Cannot find module" 이나 undefined 함수로 FAIL.
- [ ] **Step 3: 구현한다**
  - `kakaoPlaceUrl` 은 `https://place.map.kakao.com/<id>` 로 둔다. Task 4 에서 실제 응답의 `place_url` 과 같은 형식인지 확인하고, 다르면 고친다.
  - 도착만 있는 링크는 `https://map.kakao.com/link/to/<인코딩 이름>,<위도>,<경도>` 로 둔다. Task 8 에서 휴대폰으로 열어 확인한다.
  - `kakaoMapsEnabledFor`:
    - `vercelEnv === "production"` 이면 `policyActive` 만 본다.
    - 아니면 `policyActive || devFlag === "1"` 이다.
- [ ] **Step 4: 통과를 본다** — `npm test` PASS, `npm run lint`·`npm run typecheck` 통과.
- [ ] **Step 5: 커밋** — `git add` 위 파일 → `국내/해외 여행 종류와 카카오 응답 순수 모듈 (#287)`

### Task 2: 스키마·마이그레이션과 Google 경로의 null 처리

**Files:**
- Modify: `src/db/schema.ts`
- Create: `drizzle/0024_*.sql`, `drizzle/meta/*`(생성물)
- Modify: `google_place_id`·`place_google_id` 를 `string` 으로 쓰던 곳들(`npm run typecheck` 가 알려 준다. 예: `src/db/queries/places.ts`, `src/app/trips/day-route-loader.ts`, `src/app/trips/[id]/map-section.tsx`, `src/lib/place-groups.ts`, `src/db/queries/schedule-items.ts`)

**Interfaces:**
- Produces (DB):
  - `trips.kind text` null 가능, 검사 제약 `trips_kind_check`: `kind IS NULL OR kind IN ('domestic','overseas')`.
  - `places`:
    - `google_place_id` NOT NULL 을 푼다.
    - `kakao_place_id text` 와 `kakao_name text` 를 더한다(둘 다 null 가능).
    - 검사 제약 `places_one_source_check`: `(google_place_id IS NULL) <> (kakao_place_id IS NULL)`.
    - 검사 제약 `places_kakao_name_check`: `(kakao_place_id IS NULL) = (kakao_name IS NULL)`.
    - 고유 색인 `places_trip_kakao_place_idx` `(trip_id, kakao_place_id)`.
  - `schedule_items`:
    - `place_kakao_id text` 를 더한다.
    - `schedule_items_spine_no_bone_place_check` 에 `place_kakao_id IS NULL` 을 더한다.
    - 새 검사 제약 `schedule_items_bone_one_source_check`: `place_google_id IS NULL OR place_kakao_id IS NULL`.
- Produces (TS): `Place.googlePlaceId: string | null`, `Place.kakaoPlaceId: string | null`, `Place.kakaoName: string | null`, `ScheduleItem.placeKakaoId: string | null`, `Trip.kind: string | null`.

- [ ] **Step 1: `schema.ts` 를 고친다**
  - 위 칸·제약·색인을 더한다.
  - 칸 주석에 이유를 적는다: 카카오 운영정책 "최신 데이터로 유지", `kakao_name` 은 좌표 새로 받기용(설계 '장소').
- [ ] **Step 2: 마이그레이션을 만든다**
  - `npm run db:generate` 를 돌린다.
  - 생성된 SQL 에 DROP·타입 변경·NOT NULL 추가가 없는지 본다. `DROP NOT NULL` 은 파괴적이 아니다.
  - 기존 제약을 바꾸느라 `DROP CONSTRAINT … ADD CONSTRAINT` 가 생기면 PR 본문에 그대로 적는다.
- [ ] **Step 3: 로컬 DB 에 적용한다**
  - `pg_ctlcluster 16 main start && npm run db:migrate` → 성공.
  - psql 로 제약을 확인한다:
    - google·kakao 둘 다 null 인 places 행 INSERT → 실패
    - 둘 다 있는 행 → 실패
    - 척추 일정에 `place_kakao_id` → 실패
- [ ] **Step 4: 타입 오류를 고친다**
  - `npm run typecheck` 가 알려 주는 곳마다 Google 을 부르는 경로가 `googlePlaceId === null` 인 행을 건너뛰게 한다. 좌표 새로 받기(`refreshStaleCoords`·`refreshStaleBoneCoords`), 지역 채우기, 하루 동선의 `fetchPlaceRegion`, `directionsUrl`·`placeUrl` 이 그렇다.
  - 동작은 바꾸지 않는다. 지금 DB 에는 그런 행이 없다.
  - `RoutePlace` 는 `googlePlaceId: string | null` 과 `kakaoPlaceId: string | null` 을 갖는다.
  - 잔뼈 정류장 키(`item:<id>:<…>`)는 카카오면 `item:<id>:kakao:<kakaoId>` 로 한다. `withBonePlaces` 의 키를 만드는 곳과 읽는 곳을 같이 고친다.
- [ ] **Step 5: 검사** — `npm run typecheck`·`npm run lint`·`npm test` 통과, `npm run build` 통과.
- [ ] **Step 6: 커밋** — `여행 종류·카카오 장소 칸 마이그레이션 (#287)`

### Task 3: 여행 만들기의 종류 칸과 표시

**Files:**
- Modify: `src/lib/trip-input.ts`, `src/lib/trip-input.test.mjs`
- Modify: `src/app/trips/actions.ts`, `src/app/trips/trip-form.tsx`, `src/app/trips/new/page.tsx`, `src/db/queries/trips.ts`(`createTrip`)
- Create: `src/lib/kakao-enabled.ts`(server-only)
- Modify: `src/app/trips/[id]/page.tsx`(종류 표시), `src/app/trips/[id]/edit/page.tsx`(글자로만 표시)

**Interfaces:**
- Consumes: `isTripKind`, `TRIP_KIND_LABELS`, `kakaoMapsEnabledFor`, `kakaoMapsActive` (Task 1)
- Produces:
  - `kakaoMapsEnabled(now?: Date): boolean` in `src/lib/kakao-enabled.ts` — `kakaoMapsEnabledFor({ vercelEnv: process.env.VERCEL_ENV, devFlag: process.env.KAKAO_MAPS_DEV, policyActive: kakaoMapsActive(now) })`
  - `parseTripKind(raw: string, required: boolean): { ok: true; kind: TripKind | null } | { ok: false; error: string }` in `trip-input.ts` (Task 1 의 `TRIP_KINDS` 값을 파일 안에 다시 적는다 — 순수 모듈 규칙)
  - `TripFieldErrors` 에 `kind?: string`
  - `createTrip(userId, input: TripInput, kind: TripKind | null)`

- [ ] **Step 1: 실패하는 시험** (`trip-input.test.mjs`)
  - `parseTripKind("", true)` → `{ok:false, error:"국내 여행인지 해외 여행인지 골라 주세요."}`
  - `parseTripKind("both", true)` → 같은 오류
  - `parseTripKind("domestic", true)` → `{ok:true, kind:"domestic"}`
  - `parseTripKind("domestic", false)` → `{ok:true, kind:null}`(꺼졌을 때 보낸 값 무시 — Review Focus 3)
  - `parseTripKind("", false)` → `{ok:true, kind:null}`
- [ ] **Step 2: FAIL 을 본다** — `npm test`.
- [ ] **Step 3: 구현**
  - `createTripAction`: `kakaoMapsEnabled()` 를 `required` 로 넘겨 `formData.get("kind")` 를 검사한다. 오류는 다른 칸 오류와 함께 돌려준다.
  - `updateTripAction` 은 그대로 둔다. `updateTrip` 이 `kind` 를 쓰지 않는지 본다.
  - `trip-form.tsx`: `kindChoice: boolean` prop 을 받아, 참이면 날짜 아래에 라디오 둘(`국내`/`해외`, name `kind`, 기본 선택 없음)과 도움말 두 줄을 그린다. 새 여행 화면은 `kakaoMapsEnabled()` 를 넘긴다. 고치기 화면은 false 를 넘기고, `trip.kind` 가 있으면 `TRIP_KIND_LABELS` 글자를 보인다.
  - 여행 화면: 제목 근처에 `TRIP_KIND_LABELS[trip.kind]` 를 작게 보인다. `kind` 가 null 이면 그리지 않는다.
- [ ] **Step 4: PASS** — `npm test`·`lint`·`typecheck`.
- [ ] **Step 5: 커밋** — `여행 만들 때 국내/해외 고르기 (#287)`

### Task 4: 카카오 검색 서버 모듈과 Route Handler

**Files:**
- Create: `src/lib/kakao-local-server.ts`(server-only)
- Create: `src/app/trips/[id]/kakao-places/route.ts`
- Modify: `.env.example`(`KAKAO_REST_API_KEY=`, `KAKAO_MAPS_DEV=`)

**Interfaces:**
- Consumes: `parseKakaoKeyword`, `normalizeKakaoQuery`, `KAKAO_PAGE_SIZE`, `KAKAO_PAGE_MAX` (Task 1). `kakaoMapsEnabled` (Task 3). `getTrip`, `placeProvider`.
- Produces:
  - `searchKakaoKeyword(query: string, page: number): Promise<{ ok: true; places: KakaoPlace[]; isEnd: boolean } | { ok: false; reason: "no-key" | "failed" }>` — 모양·로그·시간 제한은 `src/lib/naver-local-server.ts` 를 따른다.
  - `GET /trips/[id]/kakao-places?q=<검색어>&page=<1..45>` → `{ ok: true; places: { kakaoPlaceId: string; name: string; address: string; category: string }[]; isEnd: boolean } | { ok: false }`, `Cache-Control: no-store`. 좌표는 보내지 않는다.

- [ ] **Step 1: Route Handler 를 쓴다**
  - 순서(설계 '카카오 장소 검색'):
    1. `getCurrentUser()` 가 없으면 401.
    2. `id` 가 uuid 가 아니면 404.
    3. `getTrip(user.id, id)` 가 null 이면 404. 보기만 하는 사람·떼어 낸 기록 주인도 통과한다 — 잔뼈 장소를 붙일 수 있는 사람과 같다.
    4. `placeProvider(trip.kind) !== "kakao"` 이거나 `!kakaoMapsEnabled()` 이면 404.
    5. `q` 가 `normalizeKakaoQuery` 로 null 이거나 page 가 범위 밖이면 400.
    6. 키가 없으면 503, 카카오 실패면 502.
  - 주석에 `naver-places/route.ts` 처럼 상태 코드 목록을 적는다.
- [ ] **Step 2: 로컬에서 권한을 확인한다**
  - `browser-check` 스킬의 테스트 계정 방식으로 로컬 DB 에 여행 셋을 넣는다: 국내 여행(주인), 같은 여행의 보기만 하는 사람, 해외 여행.
  - `KAKAO_MAPS_DEV=1 npm run dev` 로 띄우고 curl 로 확인한다. 키가 없으면 통과한 요청은 503 이다.
    - 비로그인 → 401
    - 남의 여행 → 404
    - 보기만 하는 사람 → 503
    - 해외 여행 → 404
    - `q=` 빈 값 → 400
    - `KAKAO_MAPS_DEV` 없이 → 404
- [ ] **Step 3: 실제 응답을 확인한다(키가 있을 때)**
  - 세션에 `dapi.kakao.com` 과 카카오 REST 키(네트워크 시크릿)가 있으면, 국내 여행에서 `q=해운대 암소갈비` 로 200 과 15곳 이하를 본다.
  - 응답의 `place_url` 이 `kakaoPlaceUrl(id)` 와 같은 형식인지 본다. 다르면 Task 1 함수와 시험을 고친다.
  - 키가 없으면 이 단계는 "확인 못 함" 으로 PR 본문에 적는다.
- [ ] **Step 4: 검사** — `lint`·`typecheck`·`test`.
- [ ] **Step 5: 커밋** — `카카오 장소 검색 Route Handler (#287)`

### Task 5: 국내 여행의 '가 볼 곳' 넣기와 지도 칸

**Files:**
- Create: `src/app/trips/[id]/place-provider.tsx`(client 컨텍스트)
- Create: `src/app/trips/[id]/kakao-place-search.tsx`(client)
- Create: `src/app/trips/[id]/place-search.tsx`(client, 공급자에 따라 Google/카카오 검색 칸 고르기)
- Modify: `src/app/trips/[id]/place-add-form.tsx`, `src/app/trips/[id]/trip-map-panel.tsx`, `src/app/trips/[id]/map-section.tsx`, `src/app/trips/[id]/place-row.tsx`
- Modify: `src/app/trips/place-actions.ts`, `src/db/queries/places.ts`

**Interfaces:**
- Consumes: Task 1 의 `KakaoPick`·`parseKakaoPick`·`pickFromResults`·`kakaoPlaceUrl`. Task 4 의 `searchKakaoKeyword`·`GET kakao-places`. `parsePlaceEdit`(`src/lib/place-input.ts`, 이름표·분류·메모 검사).
- Produces:
  - `PlaceProviderContext` / `usePlaceProvider(): { provider: PlaceProvider; tripId: string }`
  - `type PlacePick = { source: "google"; googlePlaceId: string; label: string; category: string } | { source: "kakao"; kakaoPlaceId: string; query: string; page: number; label: string; category: string }`
  - `<PlaceSearch onPick={(pick: PlacePick) => void} … />` — google 이면 지금의 `GooglePlaceSearch` 를 감싸고, kakao 면 `KakaoPlaceSearch` 다.
  - 양식 hidden 칸: google 은 지금처럼 `googlePlaceId`. kakao 는 `kakaoPlaceId`·`kakaoQuery`·`kakaoPage`.
  - `findPlaceIdByKakaoId(userId, tripId, kakaoPlaceId): Promise<string | null>`
  - `createKakaoPlace(userId, tripId, input: Omit<PlaceInput, "googlePlaceId">, kakao: { kakaoPlaceId: string; kakaoName: string }, coords: Coords): Promise<{ ok: true; id: string } | { ok: false; reason: "duplicate" | "not-found" }>`
    - INSERT 조건은 `editableTrips(userId)` 이면서 `trips.kind = 'domestic'` 이다. 같은 SQL 문 안에 둔다.
    - 지역 칸은 null 이고, `coords_fetched_at` 은 지금이다.

- [ ] **Step 1: `createPlaceAction` 을 여행 종류로 가른다**
  - 장소 수 상한 확인까지의 순서는 그대로다. 그 뒤 `placeProvider(trip.kind)` 로 가른다.
  - google: 지금 코드 그대로. 단 폼에 `kakaoPlaceId` 가 있으면 `PLACE_NOT_FOUND` 로 거절한다.
  - kakao:
    1. `kakaoMapsEnabled()` 가 아니면 `notFound()`.
    2. `parseKakaoPick` 이 null 이거나 `googlePlaceId` 칸이 비어 있지 않으면 `PLACE_NOT_FOUND`.
    3. `parsePlaceEdit` 로 이름표·분류·메모를 검사한다.
    4. `searchKakaoKeyword(pick.query, pick.page)` 를 부르고 `pickFromResults` 를 돌린다. null 이면 `PLACE_NOT_FOUND`, 검색 실패면 `SAVE_FAILED`.
    5. `createKakaoPlace` 를 부른다. `kakaoName` 은 다시 검색한 결과의 `name` 이다. duplicate 면 `PLACE_DUPLICATE`.
  - 국내 여행에서는 `newPlaceRegionPick`·`fetchRegionIds` 를 부르지 않는다.
- [ ] **Step 2: `previewPlaceRegionAction` 막기** — 국내 여행이면 Google 을 부르기 전에 null 을 돌려준다.
- [ ] **Step 3: 화면**
  - `map-section.tsx`:
    - 공급자가 kakao 면 `refreshStaleCoords`·`refreshStaleBoneCoords`·`fillMissingRegions`·`RegionConfirmBar`·`loadNaverRule` 을 부르지 않는다.
    - `TripMapPanel` 에 `provider="kakao"`, `maps={null}` 을 넘긴다.
  - `trip-map-panel.tsx`:
    - kakao 면 `APIProvider` 로 감싸지 않는다.
    - 지도 자리에 `지도는 준비 중이에요` 를 보인다(② 가 바꾼다).
    - 아래 Google 출처 줄을 그리지 않는다.
    - 장소 목록·넣기 양식은 그대로 보인다.
  - `place-add-form.tsx`: `GooglePlaceSearch` 대신 `PlaceSearch` 를 쓴다. kakao 면 `NewPlaceRegion` 을 그리지 않는다.
  - `kakao-place-search.tsx`:
    - 입력칸과 [검색] 단추가 있다. 엔터로도 검색한다.
    - `fetch(/trips/<id>/kakao-places?q=&page=1)` 로 결과 목록(이름·주소·분류)을 보인다. `isEnd` 가 거짓이면 [더 보기] 로 다음 쪽을 이어 붙인다.
    - 목록 아래에 `검색 결과 제공: 카카오` 를 둔다. 실패면 `지금은 장소를 검색할 수 없어요. 직접 적거나 잠시 뒤 다시 해 주세요.`
    - 고르면 그 결과가 나온 `query`·`page` 와 함께 `onPick` 을 부른다.
  - `place-row.tsx`:
    - kakao 면 지역 칸(`RegionField`)을 그리지 않는다.
    - 장소 링크는 `kakaoPlaceUrl(kakaoPlaceId)` 이고, 글자는 `카카오맵 ↗` 이다.
    - Google·네이버 링크는 그리지 않는다.
- [ ] **Step 4: 시험**
  - 순수 함수 시험은 Task 1 에 이미 있다.
  - 여기서는 로컬 DB 에서 `createKakaoPlace` 를 직접 돌려 본다(`.claude/rules/queries.md` '쿼리 동작을 직접 돌려 보기'):
    - 해외 여행 id 로 → `not-found`
    - 같은 카카오 id 두 번 → `duplicate`
    - 보기만 하는 사람 → `not-found`
- [ ] **Step 5: 검사·커밋** — `lint`·`typecheck`·`test` → `국내 여행의 가 볼 곳을 카카오로 넣기 (#287)`

### Task 6: 일정 칸(척추·잔뼈)과 떼어 낸 기록

**Files:**
- Modify: `src/lib/schedule-input.ts`, `src/lib/schedule-input.test.mjs`
- Modify: `src/app/trips/schedule-actions.ts`, `src/db/queries/schedule-items.ts`
- Modify: `src/app/trips/[id]/schedule-item-form.tsx`, `src/app/trips/[id]/schedule-editor.tsx`, `src/app/trips/[id]/schedule-section.tsx`
- Modify: `src/lib/place-groups.ts`(+ 시험), `src/db/queries/trip-records.ts`(+ `trip-records.test.mjs` 가 SQL 모양을 보면 함께)

**Interfaces:**
- Consumes: Task 5 의 `PlacePick`·`PlaceSearch`·`findPlaceIdByKakaoId`·`searchKakaoKeyword`·`pickFromResults`.
- Produces:
  - `ScheduleFields` 에 `kakaoPlaceId`·`kakaoQuery`·`kakaoPage`·`kakaoLabel`·`kakaoCategory`.
  - `ScheduleInput.kakao: KakaoSchedulePick | null`, `type KakaoSchedulePick = { kakaoPlaceId: string; query: string; page: number; label: string; category: string }`.
  - 장소는 하나만 쓴다: kakao → google → placeId → 글자 순(kakao 가 있으면 나머지는 비운다).
  - `createScheduleItemWithNewKakaoPlace(userId, tripId, input, kakao: { kakaoPlaceId; kakaoName }, coords)` — `createScheduleItemWithNewPlace` 와 같은 CTE 한 문. `ON CONFLICT (trip_id, kakao_place_id)` 이고, 조건에 `trips.kind='domestic'` 을 넣는다.
  - `BonePlace` = `{ googlePlaceId: string | null; kakaoPlaceId: string | null; label; lat; lng; fetchedAt }`(둘 중 하나만).

- [ ] **Step 1: 실패하는 시험** (`schedule-input.test.mjs`)
  - kakao 와 google 을 함께 보내면 kakao 만 남고 `google` 은 null 이다.
  - kakao 의 page `"0"` → `errors.place` 가 Google 과 같은 고르기 오류 문구다.
  - kakao 만 보내고 제목이 비면 통과한다(장소가 있으면 제목을 비울 수 있다, #35).
- [ ] **Step 2: FAIL 을 본다.**
- [ ] **Step 3: 구현**
  - `schedule-actions.ts`: `resolveGooglePlace` 옆에 `resolveKakaoPlace(userId, tripId, pick)` 를 둔다. 순서는 같은 카카오 id 가 이미 있으면 그 장소 → 장소 수 상한 → 다시 검색·`pickFromResults` → `{kind:"new", coords, kakaoName}` 이다.
  - `resolveBonePlace` 에 kakao 갈래를 더한다. "keep"(같은 카카오 id)·같은 id 의 여행 장소 복사·새 장소(좌표만) 가 있다.
  - 각 Action 은 `placeProvider(trip.kind)` 와 보낸 공급자가 맞지 않으면 `PLACE_NOT_FOUND` 로 거절한다(Review Focus 2). kakao 갈래는 `kakaoMapsEnabled()` 가 아니면 거절한다.
  - 잔뼈 넣기·고치기의 장소 칸 쓰기(`createBoneItem`, 잔뼈 고치기 쿼리, `copyFromPlaceId` 복사)는 `place_kakao_id` 도 쓰고 복사한다.
  - `scheduleDaysByPlace`(`place-groups.ts`), `listPlaceIdsInHiddenBones`, `withBonePlaces` 는 잔뼈를 `place_google_id` 와 같은 방식으로 `place_kakao_id` 로도 장소에 잇는다. `place-groups.test.mjs` 에 카카오 잔뼈가 그 장소의 일차로 세지는 경우를 더한다.
  - `trip-records.ts`:
    - `detachMembersCtes` 의 여행 복사에 `kind` 를 더한다.
    - 장소 복사에 `kakao_place_id`·`kakao_name` 을 더한다.
    - 잔뼈·숙소 다시 잇기는 google id 또는 kakao id 로 맞춘다.
    - `reattachRecordCtes` 도 같은 규칙으로 맞춘다.
  - 화면:
    - `schedule-section.tsx` 는 `provider` 를 넘긴다.
    - `schedule-editor.tsx` 는 kakao 면 `APIProvider` 로 감싸지 않는다. `searchEnabled` 는 kakao 면 `!record` 다. 기록 여행은 지금처럼 검색을 끈다.
    - `schedule-item-form.tsx` 는 `PlaceSearch` 를 쓰고, kakao 면 hidden 칸 다섯 개를 채우고 `NewPlaceRegion` 을 그리지 않는다.
- [ ] **Step 4: 로컬 DB 확인** (Review Focus 5)
  - 국내 여행을 만든다. 카카오 장소 하나, 그 장소를 쓰는 척추 일정, 같은 카카오 id 의 함께하는 사람 잔뼈를 넣는다.
  - 그 사람이 나가게 한다(`leaveTrip`). 기록 여행을 본다:
    - `kind='domestic'`
    - 장소의 `kakao_place_id`·`kakao_name` 이 복사됨
    - 잔뼈의 `place_kakao_id` 가 그대로
    - `scheduleDaysByPlace` 가 그 장소를 센다
  - 다시 붙이기(`reattach`) 뒤에도 같은지 본다.
- [ ] **Step 5: 검사·커밋** — `lint`·`typecheck`·`test` → `국내 여행의 일정 칸 카카오 장소와 떼어 낸 기록 (#287)`

### Task 7: 하루 동선과 이동 줄 링크

**Files:**
- Modify: `src/app/trips/day-route-loader.ts`, `src/lib/leg-display.ts`, `src/lib/leg-display.test.mjs`
- Modify: `src/app/trips/trip-regions.ts`(`loadNaverRule`), `src/app/trips/[id]/schedule-section.tsx`, `src/app/trips/[id]/trip-map-panel.tsx`, `src/app/trips/[id]/schedule-day-items.tsx`, `src/app/trips/[id]/day-legs.tsx`

**Interfaces:**
- Consumes: `kakaoRouteUrl`, `kakaoPlaceUrl`, `placeProvider`, `showsNaverLinks` (Task 1)
- Produces:
  - `legDirectionsUrl(provider: PlaceProvider, from: LinkPlace | null, to: LinkPlace): string | null` in `leg-display.ts`.
    - `type LinkPlace = { label: string; googlePlaceId: string | null; lat: number | null; lng: number | null }`
    - google 은 지금의 `directionsUrl` 이다. kakao 는 `kakaoRouteUrl` 이다. 좌표가 없으면 null(링크 없음).
  - `loadNaverRule(userId, tripId, places, kind: TripKind | null)` — `showsNaverLinks(kind)` 가 거짓이면 빈 규칙(`krPlaceIds: []`, `fallback: false`, `directionsTripId: null`).

- [ ] **Step 1: 실패하는 시험** (`leg-display.test.mjs`)
  - `legDirectionsUrl("kakao", 출발(좌표 있음), 도착(좌표 있음))` 이 Task 1 의 `landingURL` 형식과 같다.
  - `legDirectionsUrl("kakao", null, 도착)` → 도착만 있는 링크.
  - `legDirectionsUrl("kakao", 출발, 도착 좌표 없음)` → null.
  - `legDirectionsUrl("google", …)` → 지금의 `directionsUrl` 과 같은 값.
- [ ] **Step 2: FAIL 을 본다.**
- [ ] **Step 3: 구현**
  - `loadDayRoute`:
    - 여행 공급자가 kakao 면 `fetchPlaceRegion`·`fetchTransit`·`fetchWalk` 를 부르지 않는다.
    - 모든 구간을 지금의 `straight` 결과(직선거리)로 돌려준다. ③ 이 카카오 대중교통으로 바꾼다.
    - `directionsUrl` 은 `legDirectionsUrl("kakao", …)` 로 만든다.
  - `directionsUrl(` 을 쓰는 네 곳(`day-route-loader.ts`, `schedule-section.tsx`, `trip-map-panel.tsx`, `schedule-day-items.tsx`)이 `legDirectionsUrl(provider, …)` 을 쓴다.
  - 링크 글자: kakao 면 `카카오맵 ↗`, google 은 지금 그대로(`Google 지도 ↗`).
  - `loadNaverRule` 을 부르는 곳(`map-section.tsx`, `schedule-section.tsx`, `naver-places/route.ts`)이 `trip.kind` 를 넘긴다. 해외 여행은 `NaverLink` 가 그려지지 않고 `naver-places` 는 404 다.
- [ ] **Step 4: PASS·검사** — `npm test`·`lint`·`typecheck`.
- [ ] **Step 5: 커밋** — `국내 여행 이동 줄은 카카오맵, 해외 여행은 네이버 링크 없음 (#287)`

### Task 8: 문서, 전체 확인, PR 준비

**Files:**
- Modify: `.claude/rules/maps.md`(카카오 절: 키·켜짐 판단·저장 규칙·검색 Route Handler·넣을 때 다시 확인·국내 여행에서 Google 금지), `docs/status.md`('다음 할 일' 에 #287 ①②③ 과 표지 판 순서, '알아 둘 것' 에 카카오 무료량은 첫 활성화 앱에만)
- GitHub: #284 본문에 카카오 항목(보내는 것 셋, 설계 '처리방침')을 더한다. PR #288 본문에 마이그레이션 SQL 전문·파괴적 아님·"옛 코드와 새 DB" 판정(설계 '옛 코드와 새 DB')·남은 확인을 적는다.

- [ ] **Step 1: 문서를 고친다** — 위 파일. 경로 규칙 수정은 위험 경로라 `human-approved` 가 필요하다고 PR 맨 위 "사람 확인 필요" 에 적는다.
- [ ] **Step 2: 전체 검사** — `npm run lint`(종료 코드 따로) · `npm run typecheck` · `npm test` · `npm run build` · `env -u DATABASE_URL VERCEL_ENV=preview npx next build`(프리뷰 빌드가 키 없이 되는지).
- [ ] **Step 3: 브라우저 확인** (`browser-check` 스킬, `KAKAO_MAPS_DEV=1 npm run dev`)
  - 새 여행 화면에 종류 칸이 있는지, 고르지 않고 만들면 `국내 여행인지 해외 여행인지 골라 주세요.` 가 뜨는지 본다.
  - `KAKAO_MAPS_DEV` 없이 띄우면 종류 칸이 없는지 본다.
  - 국내 여행을 만들고 여행 화면을 연다(Review Focus 1). Playwright 네트워크 기록에 `googleapis.com`·`gstatic.com`·`naver` 요청이 0건인지, 지도 자리에 `지도는 준비 중이에요` 가 있는지, 지역 확인 줄·지역 칸이 없는지 본다.
  - 키가 있으면 검색 → 고르기 → 넣기 → 장소 줄의 `카카오맵 ↗` 를 본다. 일정 칸에서 새 카카오 장소로 척추·잔뼈를 하나씩 넣는다. 두 장소 사이 이동 줄의 `카카오맵 ↗` 주소를 본다.
  - 키가 없으면 검색 실패 문구가 보이는지만 보고, 나머지는 "키 없어 확인 못 함" 으로 PR 에 적는다.
  - 해외 여행: 지금처럼 Google 지도·검색이 보이고 네이버 링크가 없는지 본다. 기존 여행(종류 없음): 바뀐 것이 없는지 본다.
- [ ] **Step 4: 위험 경로 확인** — 커밋 뒤 `git fetch origin main` → `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'`, 결과를 PR 본문에 적는다.
- [ ] **Step 5: 커밋·푸시** — `문서: 카카오 규칙과 다음 할 일 (#287)` → `git push`. 이어서 CLAUDE.md 의 PR 흐름(`/code-review`, `/security-review`(권한 코드를 건드림), draft 해제, Codex, 자동 머지)을 따른다.

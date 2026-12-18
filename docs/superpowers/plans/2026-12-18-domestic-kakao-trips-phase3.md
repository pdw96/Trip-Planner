# 국내 여행은 카카오 — ③ 대중교통 시간·지역·좌표 새로 받기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 국내 여행의 이동 줄에 카카오 대중교통 시간과 경로 선을 보이고, 카카오 장소를 다녀온 곳 지도·여행 한 줄·통계에서 지금과 같은 지역으로 세고, 카카오 장소 좌표를 30일마다 새로 받는다. 모두 꺼 둔 채 머지한다.

**Architecture:**
- 카카오 호출은 서버만 한다. 응답 해석은 순수 모듈(`kakao-transit.ts`·`kakao-region.ts`·`kakao-refresh.ts`·`polyline.ts`), 호출은 `kakao-local-server.ts`.
- 대중교통 응답은 지금의 `LegResult` 모양으로 바꾼다. 경로 좌표는 인코딩 폴리라인 글자로 `TransitSummary.polyline` 에 싣고, 카카오 지도 칸이 풀어 그린다.
- 지역은 카카오가 좌표로 준 행정동 코드의 앞 5자리(시군구)를 `places.kr_sgg_code` 에 두고, 읽을 때 생성 표(`region-sgg.ts`, 시군구 코드 → 지역 표의 도·시군 열쇠)로 바꿔 센다. 카카오 행에 Google 값은 저장하지 않는다.

**Tech Stack:** Next.js 16 App Router(Route Handler·`after()`), Drizzle(`pg`), `node --test`, Biome.

**Spec:** `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md` (③ 단계: '하루 동선 (③)'·'좌표 새로 받기 (③)'·'지역 (③)'). ①·② 는 PR #288·#289.

## Global Constraints

- 처리방침 판은 만들지 않는다. 카카오 호출(대중교통·지역·좌표 새로 받기)은 모두 `kakaoMapsEnabled()` 가 참일 때만 한다. 꺼져 있으면 국내 여행은 지금처럼 직선거리 줄이고 아무것도 새로 받지 않는다.
- 국내 여행은 Google·네이버를 부르지 않는다. 해외·기존 여행의 동작은 바뀌지 않는다.
- 대중교통: `GET https://dapi.kakao.com/v2/routing/publictraffic`, `start_x`(경도)·`start_y`(위도)·`end_x`·`end_y`, 머리글 `Authorization: KakaoAK <키>`, 시간 제한 5초. 출발 시각 인자는 없다.
- 행정구역: `GET https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=<경도>&y=<위도>`. `region_type` `H` 문서의 `code`(10자리)를 먼저, 없으면 `B`. 앞 5자리를 저장한다. 바다(문서 없음)는 null.
- 좌표 새로 받기: 키워드 검색에 `x`·`y`·`radius=2000`(m, 공식 최대 20000)을 더해 `kakao_name` 으로 찾는다. 같은 id 가 있으면 좌표·이름을 고친다. 없으면 좌표를 두고 하루 뒤 다시(`coords_fetched_at = 지금 - 29일`), 7번 연속 못 찾으면 더 묻지 않는다. 비우지 않는다.
- 로그(`logServerError`)에는 HTTP 상태·카카오 `code`·오류 이름만: `[kakao] 대중교통 실패 <…>`, `[kakao] 지역 실패 <…>`. 좌표·이름·검색어는 넣지 않는다. 표에 없는 시군구 코드는 `[regions] 표에 없는 시군구 코드: <코드>`(경고, 요청마다 한 번).
- 이동 줄 안내 한 줄(정확히): `카카오 대중교통 기준이에요. 출발 시각은 반영하지 않아요.`
- 마이그레이션은 칸 추가만(파괴적 아님): `places.kr_sgg_code text`, `places.kakao_misses smallint`(둘 다 null 가능) + 검사 제약. `schema.ts` → `npm run db:generate`.
- 순수 모듈은 다른 모듈을 import 하지 않는다(타입만). 커밋 전 `npm run lint`·`npm run typecheck`·`npm test`.

## Review Focus

- 카카오 응답이 `OK` 인데 경로가 걸어서만이면(가까운 두 곳) → 대중교통이 아니라 도보 줄. 시험: `parseKakaoTransit` 걷기만.
- 무료량 초과(HTTP 400, `code: -10`)·시간 초과 → 그 구간만 실패 줄, 다른 구간과 화면은 그대로. 시험: `fetchKakaoTransit` 가 400 을 `{ ok: false }` 로.
- 2026-07 개편 전 코드(광주 29xxx·전남 46xxx·인천 옛 구·화성 41590)를 카카오가 줄 때 → 같은 지역으로 센다. 시험: `region-sgg.test.mjs` 가 옛·새 코드 둘 다.
- 지역을 아직 받지 못한 카카오 장소 → "한국 · 지역 모름" 으로 국내로 센다(빠지지 않음). 시험: `sggRegionIds` 에 null.
- 꺼진 상태(표지 없음)에서 국내 여행 하루 동선·지도 칸 → 카카오 호출 0건. 브라우저 확인(가짜 fetch 기록)과 코드에서 `kakaoMapsEnabled()` 분기.

---

### Task 1: 폴리라인 인코딩과 카카오 대중교통 해석

**Files:** Create `src/lib/polyline.ts`, `src/lib/polyline.test.mjs`, `src/lib/kakao-transit.ts`, `src/lib/kakao-transit.test.mjs`. Modify `src/lib/leg-display.ts`(Notice 에 `"kakao"`·`NOTICES.kakao`).

**Interfaces:**
- Produces: `encodePolyline(points: readonly { lat: number; lng: number }[]): string`, `decodePolyline(encoded: string): { lat: number; lng: number }[]`(Google 인코딩 폴리라인 알고리즘, 정밀도 1e5).
- Produces: `parseKakaoTransit(body: unknown): LegResult`(타입은 지역 복사 — 순수 모듈끼리 import 하지 않는다. 시험이 `leg-display.ts` 의 `legText` 로 결과를 읽어 모양이 맞는지 본다).

- [ ] 시험: `encodePolyline([{38.5,-120.2},{40.7,-120.95},{43.252,-126.453}]) === "_p~iF~ps|U_ulLnnqC_mqNvxq`@"`, 되풀기 왕복.
- [ ] 시험 `parseKakaoTransit`: `OK` + 첫 경로 BUS 한 단계 → `{kind:"transit", transit:{durationSeconds: totalTime, lineName: vehicles[0].name, vehicle:"BUS", transfers, polyline: 모든 단계 points 를 이은 인코딩}}`; SUBWAY → `vehicle:"SUBWAY"`; 걷기 단계만 → `{kind:"walk", walk:{durationSeconds, polyline}, notice:null}`; `NO_RESULTS`·`EQUAL_POINTS`·`STARTNODES_NULL`·`ENDNODES_NULL` → `{kind:"straight", notice:null}`; `INVALID_REQUEST`·모양 틀림 → `{kind:"failed"}`.
- [ ] 구현, `npm test` 통과, 커밋.

### Task 2: 카카오 서버 호출 — 대중교통·행정구역·근처 검색

**Files:** Modify `src/lib/kakao-local-server.ts`. Create `src/lib/kakao-region.ts`, `src/lib/kakao-region.test.mjs`. 시험 `src/lib/kakao-local-server.test.mjs`(fetch 바꿔 끼우기, `--conditions=react-server` 가 필요하면 순수 부분만 시험).

**Interfaces:**
- Produces: `parseKakaoRegionCode(body: unknown): string | null`(5자리).
- Produces: `fetchKakaoTransit(from: LatLng, to: LatLng): Promise<{ ok: true; result: LegResult } | { ok: false }>`, `fetchKakaoRegionCode(at: LatLng): Promise<{ ok: true; sggCode: string | null } | { ok: false }>`, `searchKakaoKeyword(query, page, near?: { lat: number; lng: number; radius: number })`.
- [ ] 시험 `parseKakaoRegionCode`: 문서의 예(H `4113565500`) → `"41135"`; H 없고 B 만 → B 앞 5자리; 빈 documents → null; 10자리가 아닌 code → null.
- [ ] 구현(키 없으면 `{ok:false}`, 로그 규칙은 Global Constraints), 커밋.

### Task 3: 하루 동선에 카카오 대중교통

**Files:** Modify `src/app/trips/day-route-loader.ts`, `src/app/trips/[id]/kakao-map-canvas.tsx`(선의 `encodedPath` 를 `decodePolyline` 으로 풀어 그림), `src/app/trips/[id]/trip-map-panel.tsx` 는 그대로(이미 `transit.polyline` 을 `encodedPath` 로 싣는다).
- 국내 여행 + `kakaoMapsEnabled()`: 좌표가 둘 다 있는 구간마다 `fetchKakaoTransit`(같은 장소 쌍은 한 요청에 한 번, 동시 5), 실패는 `failed`. 결과가 transit·walk 면 안내 `"kakao"` 를 더한다(`NOTICE_ORDER` 에 넣음).
- 꺼짐 → 지금처럼 `STRAIGHT_ONLY`.
- [ ] 구현, 타입·린트 통과, 커밋.

### Task 4: 마이그레이션과 시군구 표

**Files:** Modify `src/db/schema.ts`, generated `drizzle/0025_*.sql`. Create `scripts/region-table/sgg.mjs`(실행법 머리 주석), `src/lib/region-sgg.ts`(생성물), `src/lib/region-sgg.test.mjs`. Modify `scripts/region-table/korea-names.mjs`(옛 시도 코드 29 → 광주, 46 → 전라남도) + 그 시험, `scripts/region-table/build.mjs` 머리 주석(표를 다시 만들면 sgg.mjs 도).
- `places.kr_sgg_code text`, `places.kakao_misses smallint`, 검사 `places_kr_sgg_code_check`: `kr_sgg_code IS NULL OR (kakao_place_id IS NOT NULL AND kr_sgg_code ~ '^[0-9]{5}$')`, `places_kakao_misses_check`: `kakao_misses IS NULL OR (kakao_place_id IS NOT NULL AND kakao_misses >= 0)`.
- 생성 표: `SGG_REGION_ROWS: readonly (readonly [sggCode: string, regionPlaceId: string, cityPlaceId: string | null])[]`. vuski/admdongkor `ver20250701`(개편 전)과 `ver20261001` 두 판의 시군구를 이름(`sidoName`·`cityName`)으로 지역 표 행에 잇는다. 이을 수 없으면 스크립트가 멈춘다.
- [ ] 시험: 모든 행의 도·시군 id 가 `REGION_ROWS` 에 있고 시군의 위 지역이 그 도다. `26350`→부산(시군 없음), `26710`→부산·기장, `41111`→경기도·수원, `46110`·`12110`→전라남도·목포, `29110`·`12210`→광주, `28110`·`28125`→인천.
- [ ] `npm run db:generate`, 로컬 DB 에 `npm run db:migrate`, 커밋.

### Task 5: 카카오 장소의 지역으로 세기

**Files:** Modify `src/lib/regions.ts`(`sggRegionIds`), `src/lib/regions.test.mjs`, `src/lib/region-lookup.ts`(`kakaoRegionIds(krSggCode)`), `src/db/queries/places.ts`(`listCountedPlaces` 가 `kakao_place_id`·`kr_sgg_code` 도), `src/app/trips/trip-regions.ts`(`toStop`), `src/app/trips/[id]/map-section.tsx`(`placeRegion`), `src/db/queries/stats.ts`, `src/app/trips/[id]/budget-section.tsx`(국내 여행이면 주 나라 KR).
- `sggRegionIds(rows, krCountryPlaceId, code: string | null): { ids: RegionIds; known: boolean }` — 나라는 늘 한국, 표에 있으면 도·시군, 없으면 둘 다 null(`known=false` 는 코드가 있는데 표에 없을 때만).
- 통계 SQL: 카카오 장소(`kakao_place_id IS NOT NULL`)의 나라 = 한국, 도 = 시군구 표의 도(JSON 두 배열로 넘김).
- [ ] 시험 `sggRegionIds`, 구현, 로컬 DB 에서 `listCountedPlaces`·`loadStatsRaw` 를 시험 행으로 돌려 보기, 커밋.

### Task 6: 지역 채우기와 좌표 새로 받기

**Files:** Create `src/lib/kakao-refresh.ts`, `src/lib/kakao-refresh.test.mjs`. Modify `src/db/queries/places.ts`(`setKakaoPlaceRefresh`, `setPlaceKrSggCode`), `src/db/queries/schedule-items.ts`(`setKakaoBoneCoords`), `src/app/trips/[id]/map-section.tsx`.

**Interfaces:**
- `KAKAO_REFRESH_MAX_MISSES = 7`, `needsKakaoRefresh(p: { kakaoPlaceId; coordsFetchedAt: Date; kakaoMisses: number | null; lat; lng }, now): boolean`, `needsKakaoRegionCheck(p: { kakaoPlaceId; krSggCode; regionCheckedAt; lat; lng }, now): boolean`(코드가 없고 안 물었거나 하루 지남).
- 지도 칸 로더(국내 + 켜짐): 장소는 `needsKakaoRefresh` 인 것만 근처 검색(동시 5) → 찾음: 좌표·이름·`kakao_misses=0`·받은 시각 지금, 좌표가 바뀌었으면 시군구도 다시 받음. 못 찾음: `kakao_misses+1`, 받은 시각 지금 - 29일. 실패: 받은 시각 지금 - 29일. 잔뼈(`place_kakao_id`): 같은 카카오 id 의 장소가 있으면 그 좌표를 복사, 없으면 이름표(`place`)로 근처 검색 → 찾음: 좌표, 못 찾음: 좌표 두고 받은 시각 지금, 실패: 지금 - 29일. 지역 없는 장소는 `after()` 에서 한 방문 20곳, 동시 3.
- [ ] 시험 `needsKakaoRefresh`(29일/30일, misses 6/7, 좌표 없음), `needsKakaoRegionCheck`, 구현, 로컬 DB 로 쿼리 확인, 커밋.

### Task 7: 문서·확인·PR

- `.claude/rules/maps.md` 카카오 절(③ 내용), `docs/status.md` '다음 할 일'(#287 ③ 머지 뒤 남는 것), #284 에 카카오 보낼 것(좌표 → 행정구역, 대중교통) 확인.
- 브라우저 확인: 로컬에서 `KAKAO_MAPS_DEV=1` + 가짜 카카오 응답(서버 fetch 는 막혀 있으므로 하루 동선 Route Handler 응답을 Playwright `page.route` 로 바꿔 끼움)으로 이동 줄 글자·안내·카카오 지도 실선, Google·네이버 요청 0건. 꺼진 상태에서 카카오 요청 0건.
- `/code-review`, `/security-review`(인가 코드는 안 바꾸지만 쿼리 권한 조건을 더하므로), PR(마이그레이션 SQL·판정·옛 코드와 새 DB).

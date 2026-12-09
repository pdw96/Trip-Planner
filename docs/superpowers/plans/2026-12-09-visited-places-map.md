# 다녀온 곳 지도 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 내 여행 탭의 "다녀온 곳" 카드와, 도·광역시/나라를 고르면 그 안의 다녀온 시·군/광역 지역을 칠한 지도를 보이는 다녀온 곳 화면(#126).

**Architecture:** 공개 경계 데이터(Natural Earth 한국 관점 admin-0, admin-1, admdongkor)를 스크립트로 줄여 지역 표의 Google 지역 Place ID 를 열쇠로 하는 나라별 TS 모듈로 만든다(PR 1). 화면은 추억 여행의 세는 장소(#134 와 같은 쿼리·같은 한국 규칙)를 순수 함수로 모으고, 고른 큰 단위의 경계만 동적 import 해 서버에서 SVG 로 그린다(PR 2). 런타임 Google 호출 없음.

**Tech Stack:** Next.js 16 App Router(Server Components, `searchParams` Promise), React 19, Tailwind 4, TypeScript, `node --test`(`*.test.mjs`), mapshaper 0.8.21(`npx`, `package.json` 에 넣지 않음).

**Spec:** `docs/superpowers/specs/2026-12-09-visited-places-map-design.md`

## Global Constraints

- 런타임에 Google 을 부르지 않는다. 그리는 데 쓰는 Google 값은 지역 Place ID(열쇠)뿐.
- `region-table.ts` 는 다시 만들지 않는다. 경계는 표에 있는 ID 에만 만든다.
- `package.json`·`next.config.ts`·`.claude/**` 를 고치지 않는다(위험 경로). `.claude/rules/maps.md` 항목은 마지막에 따로 문서 PR.
- 시험 대상 순수 모듈(`src/lib/regions.ts`, `src/lib/geo-svg.ts`)은 다른 모듈을 import 하지 않는다(타입만).
- 지역 표·경계 표·user id 는 브라우저로 보내지 않는다. 지도는 Server Component 가 그린 SVG.
- 색은 `globals.css` CSS 변수(다크 모드는 변수만 바꿈), 컴포넌트에 `dark:` 금지.
- 사용자에게 보이는 문구는 한국어, 시안 문구가 기본: "다녀온 곳", "해외 나라", "국내 시·군", "여행", "도·광역시", "나라", "1번", "2번 넘게", "지역 모름", "장소를 더하면 보여요", "국내에서 다녀온 곳이 아직 없어요", "해외에서 다녀온 곳이 아직 없어요".
- 출처 문구: "지도 데이터: Natural Earth · 통계청 SGIS 행정동 경계(공공누리 제1유형, 가공: vuski/admdongkor, CC BY 4.0)".
- 한국 큰 단위의 멀리 떨어진 섬(울릉도·독도, 서해5도)은 빼지 않고 귀퉁이 상자에 그린다. 해외는 다녀오지 않은 먼 섬을 범위에서 뺀다.
- 커밋 전 `npm run lint`(출력은 파일로, 종료 코드 따로 확인)·`npm run typecheck`·`npm test`.

## Review Focus

1. 다녀온 여행에 장소가 하나도 없거나 모두 지역 모름 → 카드·화면이 오류 없이 안내 문구를 보인다(Task 3 시험 "장소 없는 여행", Task 6 브라우저 확인).
2. 주소 매개변수가 틀림(`?scope=x&unit=없는값`, 다녀오지 않은 나라 코드) → 오류 없이 기본 선택(Task 5 `pickSelection` 시험).
3. 경계 표에 없는 큰 단위·작은 단위(표 ID 인데 경계 없음) → 목록은 나오고 지도는 그 부분만 빠진다, `[region-geo] 경계 없음: <ID>` 한 번(Task 6 브라우저 확인: Task 2 검토 목록의 경계 없는 표 ID 하나를 시험 장소에 넣어 본다. 목록에 없으면 시험 DB 에서 장소의 `region_place_id` 를 임시로 그런 ID 로 바꿔 본다).
4. 다른 사람의 '나만' 일정 장소·'가 볼 곳'만의 장소·해외 여행의 출국 공항 → 세지 않는다(Task 3 시험, `listCountedPlaces` 재사용으로 보장).
5. 이름이 긴 지역(예: "전북특별자치도", "라스알카이마 토후국")과 겹치는 지도 이름 → 고르기 상자·목록이 휴대폰 폭에서 넘치지 않고, 겹치는 지도 이름은 하나만(Task 4 시험 "겹치는 이름", Task 6 브라우저 확인).

---

## PR 1: 경계 데이터

### Task 1: 한국 이름 규칙을 모듈로 꺼내기

**Files:**
- Create: `scripts/region-table/korea-names.mjs`
- Modify: `scripts/region-table/build.mjs`(`SIDO`·`METRO`·`sidoName`·`cityName` 을 import 로 바꿈)
- Test: `scripts/region-table/korea-names.test.mjs`

**Interfaces:**
- Produces: `export const METRO: Set<string>`, `export function sidoName(sido: string, sgg: string): string | undefined`, `export function cityName(sggnm: string, metro: boolean): string | null` — `build.mjs` 의 지금 정의를 그대로 옮긴다.

- [ ] **Step 1: 시험 쓰기** — `sidoName("12","12210")==="광주"`, `sidoName("12","12710")==="전라남도"`, `sidoName("51","51150")==="강원특별자치도"`, `cityName("수원시장안구",false)==="수원"`, `cityName("강릉시",false)==="강릉"`, `cityName("기장군",true)==="기장"`, `cityName("해운대구",true)===null`, `METRO.has("부산")`.
- [ ] **Step 2:** `node --test scripts/region-table/korea-names.test.mjs` → 모듈 없음으로 FAIL.
- [ ] **Step 3:** 옮기기. `build.mjs` 는 import 해서 쓰고 동작은 그대로.
- [ ] **Step 4:** 시험 PASS. `node --check scripts/region-table/build.mjs`.
- [ ] **Step 5:** 커밋 `refactor: 지역 표 한국 이름 규칙을 모듈로 (#126)`.

### Task 2: 경계 표 만드는 스크립트와 생성물

**Files:**
- Create: `scripts/region-geo/build.mjs`, `scripts/region-geo/match.mjs`(순수 짝 맞추기), `scripts/region-geo/match.test.mjs`, `scripts/region-geo/manual-pairs.json`(처음엔 `{}`)
- Create(생성물): `src/lib/region-geo/<CC>.ts`(나라마다), `src/lib/region-geo/index.ts`
- 시험 위치 메모: `npm test` 는 `src/**` 만 돈다. `scripts/**/*.test.mjs` 는 PR 본문 확인 명령으로 적는다.

**Interfaces:**
- Produces(생성물 모양, 이후 Task 5 가 읽음):
  ```ts
  // src/lib/region-geo/<CC>.ts — 머리 주석: 생성물, 손으로 고치지 않음, 만든 날짜, 출처 3개, 다시 만드는 명령
  import type { RegionGeo } from "./index";
  export const GEO: RegionGeo = { units: { "<큰 단위 ID>": [/* 고리 */] }, parts: { "<작은 단위 ID>": [/* 고리 */] } };
  // src/lib/region-geo/index.ts
  export type Ring = readonly number[];           // [lng, lat, lng, lat, ...], 소수 3자리
  export type RegionGeo = { units: Readonly<Record<string, readonly Ring[]>>; parts: Readonly<Record<string, readonly Ring[]>> };
  export const GEO_LOADERS: Readonly<Record<string, () => Promise<{ GEO: RegionGeo }>>> = { JP: () => import("./JP"), KR: () => import("./KR"), /* … */ };
  ```
  - 해외 나라 파일: `units[나라 ID]` = 한국 관점 admin-0 경계, `parts[광역 지역 ID]` = 같은 ID 로 짝지은 admin-1 줄들을 합친 경계.
  - `KR.ts`: `units[도·광역시 ID]` = 시도 경계(광주·전남은 표 스크립트 규칙으로 나눔), `parts[시·군 ID]` = 시군구 합친 경계(수원처럼 여럿이면 합침). 광역시 아래 군은 넣지 않는다.
- `match.mjs` Produces: `matchOverseas(neRows, tableRows): { byId: Map<string, NeRow[]>, unmatched: NeRow[] }` — (나라 코드, `name_ko || name_en || name`)이 그 나라 `region` 행 이름 하나와만 같으면 짝, 아니면 `unmatched`. `matchKorea(sggUnits, tableRows): { units: Map<regionId, sgg[]>, parts: Map<cityId, sgg[]>, missing: string[] }` — Task 1 규칙으로 (도 이름, 시·군 이름)을 만들어 표의 KR 행에 잇는다.

- [ ] **Step 1: `match.test.mjs` 쓰기** — 이름 하나와 같으면 짝, 같은 나라에 같은 이름 행이 둘이면 `unmatched`, 다른 나라의 같은 이름은 짝 아님, `manual-pairs` 가 이름 짝보다 앞섬; 한국: 수원 4구 → 한 시 ID, 기장군(광역시 아래 군) → `parts` 에 없음, 해운대구 → 부산 `units` 에만, 표에 없는 시 → `missing`.
- [ ] **Step 2:** `node --test scripts/region-geo/match.test.mjs` FAIL.
- [ ] **Step 3: `match.mjs` 구현.**
- [ ] **Step 4:** 시험 PASS.
- [ ] **Step 5: `build.mjs` 구현** — 인자 `--ne0 <ne_10m_admin_0_countries_kor.geojson> --ne1 <ne_10m_admin_1_states_provinces.geojson> --hjd <HangJeongDong_ver20261001.geojson> --cache <폴더> --review <파일> --out src/lib/region-geo`. 순서:
  1. `npx -y mapshaper@0.8.21` 를 `child_process` 로 불러 각 입력을 단순화한다. `-simplify <비율> keep-shapes`(작은 섬 지우지 않음), hjd 는 `-dissolve sgg copy-fields=sido,sggnm` 를 먼저. 비율은 휴대폰 폭에서 보고 정한다(시작값: admin-1 3%, admin-0 5%, hjd 15%).
  2. 해외: `matchOverseas` → `unmatched` 만 표 스크립트와 같은 대표점 역지오코딩(`administrative_area_level_1`, v4, 머리글 키, 캐시)으로 표 ID 에 잇기 → 그래도 없으면 검토 목록. `manual-pairs.json`(`{ "<iso_3166_2 또는 ne_id>": "<표 ID>" }`)을 먼저 적용.
  3. 한국: `matchKorea`. Google 호출 없음.
  4. 표의 `country`·`region`·`metro`·`city` 중 경계가 없는 ID 를 검토 목록에 적고 수를 출력. 독도(경북 울릉군 경계 안 북위 37.24 동경 131.87 근처)·백령도(북위 37.97 동경 124.7 근처)를 포함하는 고리가 `KR.ts` 에 있는지 확인하고, 없으면 실패한다.
  5. 나라별 파일과 `index.ts` 를 쓴다(명시 import 표 — 템플릿 문자열 동적 import 금지). Google 호출 수와 파일 크기 합을 출력.
- [ ] **Step 6: 데이터 받아 실행** — 세 원본을 스크래치 폴더에 받고(NE 는 `nvkelso/natural-earth-vector` master `geojson/`, hjd 는 `vuski/admdongkor` 의 `ver20261001`), `NODE_USE_ENV_PROXY=1 node scripts/region-geo/build.mjs …`. 기대: 한국 시·군 표 행 전부 경계 있음, 해외 검토 목록이 수십 줄 이하, `KR.ts` 300KB 안, 전체 수 MB 안. 넘으면 비율을 낮추고 다시.
- [ ] **Step 7: 확인** — `npm run lint`·`npm run typecheck` 통과(생성물이 Biome 형식에 맞지 않으면 생성기가 맞추거나 `biome.json` 을 바꾸지 말고 `npm run format -- src/lib/region-geo` 로 맞춘다). `env -u DATABASE_URL VERCEL_ENV=preview npx next build` 성공.
- [ ] **Step 8: 커밋** `feat: 다녀온 곳 지도 경계 표와 만드는 스크립트 (#126)` — 본문에 Google 호출 수, 경계 없는 표 ID 수, 파일 크기.

PR 1 끝: draft 해제·리뷰·머지(CLAUDE.md 작업 흐름). 머지 뒤 브랜치를 main 에서 다시 시작해 PR 2.

---

## PR 2: 집계와 화면

### Task 3: 다녀온 곳 집계(순수)

**Files:**
- Modify: `src/lib/regions.ts`(`tripRegionSummary` 의 해석·한국 빼기를 내부 함수로 꺼내 공유, `visitedPlaces` 추가)
- Modify: `src/lib/region-lookup.ts`(`visitedRegions` 래퍼, 표에 없는 ID 로그)
- Test: `src/lib/regions.test.mjs`

**Interfaces:**
- Consumes: `TripStop`, `RegionIndex`(기존).
- Produces:
  ```ts
  export type VisitedTripInput = { tripId: string; stops: readonly TripStop[] };
  export type VisitedSmall = { id: string | null; name: string; tripIds: string[] }; // id null = "지역 모름"
  export type VisitedBig = { id: string; name: string; countryCode: string; divisible: boolean; smalls: VisitedSmall[]; tripIds: string[] };
  export type VisitedSummary = {
    domestic: VisitedBig[]; abroad: VisitedBig[];
    domesticCount: number;   // 국내 작은 단위 수(시·군 + 광역시)
    abroadCount: number;     // 해외 나라 수
    tripCount: number;       // 큰 단위를 하나라도 센 여행 수
    noPlaceTripCount: number;
    unknownPlaceCount: number;
    unknownIds: string[];
  };
  export function visitedPlaces(index: RegionIndex, trips: readonly VisitedTripInput[]): VisitedSummary; // regions.ts
  export function visitedRegions(trips: readonly VisitedTripInput[]): VisitedSummary;               // region-lookup.ts
  ```
  규칙(설계 §5·§6.2): 여행마다 `tripRegionSummary` 와 같은 내부 함수로 해석 → 한국 빼기 → 같은 장소 한 번. 국내 큰 단위 = `region`/`metro` 행, 작은 단위 = 그 도의 `city`(광역시는 `divisible:false`, 군도 광역시로 접음). 해외 큰 단위 = 나라 행, 작은 단위 = `region` 행, 도가 없는 나라는 `divisible:false`. 큰 단위는 알고 작은 단위를 모르면 `{id:null,name:"지역 모름"}` 에 넣고 `unknownPlaceCount` 에 센다. 나라를 모르는 장소, 한국인데 도를 모르는 장소도 `unknownPlaceCount`(같은 placeId 는 한 번). 정렬: 큰·작은 단위 모두 `tripIds.length` 내림차순 → 이름(`localeCompare(…, "ko")`), "지역 모름" 맨 끝.

- [ ] **Step 1: 시험 쓰기**(`regions.test.mjs`, 기존 `tindex` 표에 강원·부산·일본·싱가포르 행이 모자라면 더함):
  - "visited: 국내 도 여러 시·군" — 강릉·속초 → `domestic[0].smalls` 이름 `["강릉","속초"]`, `domesticCount===2`.
  - "visited: 광역시는 하나" — 해운대(부산, 시 없음)·기장 → `domestic` 의 부산 `divisible===false`, `smalls.length===0`, `domesticCount===1`.
  - "visited: 두 여행이 같은 곳" — 강릉을 두 여행 → 강릉 `tripIds.length===2`, 정렬 맨 앞.
  - "visited: 출국 공항 빠짐" — `#134` 시험의 "1일차 인천공항, 다자이후" → `domestic.length===0`, `abroad[0].name==="일본"`.
  - "visited: 도가 없는 나라" — 싱가포르 → `divisible===false`, `abroadCount===1`.
  - "visited: 지역 모름" — 일본인데 region null → 일본 `smalls` 끝이 `{id:null,name:"지역 모름"}`, `unknownPlaceCount===1`; 나라 모름 장소 → 어디에도 없음, `unknownPlaceCount` 에 셈.
  - "visited: 장소 없는 여행" — `stops:[]` → `noPlaceTripCount===1`, `tripCount===0`.
  - "tripRegionSummary 그대로" — 기존 시험이 모두 PASS(꺼낸 내부 함수 회귀 확인).
- [ ] **Step 2:** `npm test` → `visitedPlaces` 없음으로 FAIL.
- [ ] **Step 3:** 구현. `region-lookup.ts` 의 `visitedRegions` 는 `tripRegions` 처럼 `logUnknown`.
- [ ] **Step 4:** `npm test` PASS.
- [ ] **Step 5:** 커밋 `feat: 다녀온 곳 집계 (#126)`.

### Task 4: 지도 그리기(순수)

**Files:**
- Create: `src/lib/geo-svg.ts`
- Test: `src/lib/geo-svg.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export type Tone = 0 | 1 | 2; // 0 안 감, 1 = 1번, 2 = 2번 넘게
  export type GeoRing = readonly number[]; // region-geo 의 Ring 과 같은 모양(타입만 다시 적음, import 금지)
  export type MapShape = { id: string; rings: readonly GeoRing[]; tone: Tone; label: string | null };
  export type MapInput = { outline: readonly GeoRing[]; outlineTone: Tone; shapes: readonly MapShape[]; keepFarIslands: boolean; width: number; height: number };
  export type MapLayer = { tone: Tone; d: string };
  export type MapFrame = { x: number; y: number; w: number; h: number; outline: MapLayer; layers: MapLayer[]; dots: { x: number; y: number; tone: Tone }[]; labels: { x: number; y: number; text: string }[] };
  export type MapDrawing = { main: MapFrame; inset: MapFrame | null };
  export function drawMap(input: MapInput): MapDrawing;
  export function toneOf(tripCount: number): Tone; // 0 → 0, 1 → 1, 2 이상 → 2
  ```
  알고리즘(시험이 정하지 않는 부분):
  - 투영: 등장방형, 가로에 cos(가운데 위도). 여백 14px. 소수 1자리 path.
  - 본토 덩어리: outline·shapes 의 모든 고리 중 가장 넓은 고리의 상자에서 시작해, 상자 가장자리에서 (본토 상자 긴 변 × 0.25) 안에 드는 고리를 더하며 상자를 넓히기를 더 늘지 않을 때까지. 나머지 = 먼 고리.
  - 먼 고리: `keepFarIslands` 이거나 그 고리의 shape 가 `tone>0` 이면 귀퉁이 상자(오른쪽 위, 폭·높이 각 34%, 따로 맞춤)로, 아니면 버림. 상자가 없으면 `inset:null`.
  - 작은 고리: 투영 뒤 가로·세로가 모두 3px 미만이면 그 자리(상자 가운데)에 `dots` 를 하나 더함(그 shape 의 tone, outline 고리면 0).
  - 이름: `tone>0` 이고 `label` 이 있는 shape 마다 본토 안 가장 넓은 고리의 상자 가운데. 글자 폭 = 글자 수 × 12px, 높이 14px 상자가 앞서 놓인 이름과 겹치면 뺀다.
- [ ] **Step 1: 시험 쓰기**
  - "맞춤" — 정사각 고리 하나, 358×300 → 모든 좌표가 [14, 344]×[14, 286] 안, 가운데 정렬.
  - "먼 섬: 한국은 상자로" — 큰 고리 + 멀리 작은 고리(`keepFarIslands:true`, tone 0) → `inset!==null`, main path 에 그 고리 없음.
  - "먼 섬: 해외 안 간 곳은 버림" — 같은 입력 `keepFarIslands:false` → `inset===null`.
  - "먼 섬: 해외 간 곳은 상자로" — 먼 고리의 shape tone 1 → `inset!==null`.
  - "아주 작은 섬은 점" — 0.001도 고리 → `dots.length===1`.
  - "겹치는 이름" — 붙어 있는 두 shape(tone 1, label 있음) → `labels.length===1`.
  - "toneOf" — `toneOf(0)===0`, `toneOf(1)===1`, `toneOf(5)===2`.
- [ ] **Step 2:** `npm test` FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** `npm test` PASS.
- [ ] **Step 5:** 커밋 `feat: 다녀온 곳 지도 그리기 (#126)`.

### Task 5: 데이터 묶기(서버)

**Files:**
- Modify: `src/app/(tabs)/trip-lists.ts`(`TripLists` 에 `visited: VisitedSummary` — 추억 여행 id 의 `places` 로 `visitedRegions`)
- Create: `src/lib/region-geo-lookup.ts`(`import "server-only"`)
- Create: `src/app/(tabs)/mine/places/visited-view.ts`(`import "server-only"`, 고르기·지도 입력 만들기)
- Test: `src/lib/visited-select.test.mjs` + `src/lib/visited-select.ts`(순수: 선택 해석)

**Interfaces:**
- Consumes: `visitedRegions`(Task 3), `drawMap`·`toneOf`(Task 4), `GEO_LOADERS`·`RegionGeo`(Task 2).
- Produces:
  ```ts
  // visited-select.ts (순수)
  export type Scope = "kr" | "abroad";
  export function pickSelection(input: { scope?: string; unit?: string }, domesticIds: readonly string[], abroadCodes: readonly string[]): { scope: Scope; unit: string | null };
  // 규칙: scope 가 "abroad" 면 해외, "kr" 면 국내, 그 밖은 국내가 있으면 국내 아니면 해외. unit 이 그쪽 목록에 있으면 그것, 아니면 목록 첫째, 목록이 비면 null.
  // 국내 unit = 큰 단위 Place ID, 해외 unit = 나라 코드.
  // region-geo-lookup.ts
  export async function loadCountryGeo(countryCode: string): Promise<RegionGeo | null>; // 로더 없으면 null
  export function logMissingGeo(id: string): void; // console.warn(`[region-geo] 경계 없음: ${id}`) 요청마다 한 번
  // visited-view.ts
  export async function unitMap(big: VisitedBig): Promise<MapDrawing | null>;
  // KR 이면 loadCountryGeo("KR"), 아니면 big.countryCode. outline = geo.units[big.id] (없으면 logMissingGeo, null 반환).
  // divisible 이면 shapes = 지역 표에서 big 의 자식 작은 단위 중 경계가 있는 것 전부(안 간 곳 tone 0), 간 곳 tone = toneOf(tripIds.length), label = 이름.
  // 간 작은 단위인데 경계 없으면 logMissingGeo. divisible 아니면 shapes 없음, outlineTone = toneOf(big.tripIds.length).
  // keepFarIslands = big.countryCode === "KR". width 358, height 300.
  ```
  자식 목록은 `region-lookup.ts` 에 `regionChildren(id): {id,name}[]` 를 더해 얻는다(색인의 `children`).
- [ ] **Step 1: `visited-select.test.mjs` 쓰기** — `({}, ["A"], ["JP"])` → `{scope:"kr",unit:"A"}`; `({}, [], ["JP"])` → `{scope:"abroad",unit:"JP"}`; `({scope:"abroad",unit:"TH"}, ["A"], ["JP","TH"])` → `TH`; `({scope:"abroad",unit:"XX"}, …)` → `JP`; `({scope:"zzz"}, ["A"], [])` → 국내; `({scope:"kr"}, [], ["JP"])` → `{scope:"kr",unit:null}`.
- [ ] **Step 2:** FAIL. **Step 3:** 구현(세 파일 + `trip-lists.ts`). **Step 4:** `npm test`·`npm run typecheck` PASS.
- [ ] **Step 5:** 커밋 `feat: 다녀온 곳 데이터 묶기 (#126)`.

### Task 6: 화면과 카드

**Files:**
- Create: `src/app/(tabs)/mine/places/page.tsx`(Server Component)
- Create: `src/app/(tabs)/mine/places/unit-picker.tsx`(`'use client'`, 고르기 상자)
- Create: `src/app/(tabs)/mine/places/unit-map.tsx`(Server, `MapDrawing` → `<svg>`)
- Modify: `src/app/(tabs)/mine/page.tsx`(`Placeholder title="다녀온 곳 지도"` → 카드 `Link href="/mine/places"`)
- Modify: `src/app/globals.css`(지도 색 변수 `--map-sea`, `--map-land`, `--map-visit-1`, `--map-visit-2`, `--map-edge` — 밝은 화면: `#eef3f8`, `#dfe5ec`, `rgb(42 111 214 / 0.42)`, `#2a6fd6`, `#ffffff`; 어두운 화면은 같은 관계로 `--line-3` 어두운 값 `#4b8ef0` 기준, 바다·땅·경계는 `--surface`·`--rule` 근처로 구현자가 정함)

**Interfaces:**
- Consumes: `loadTripLists`(`visited`, 여행 목록), `pickSelection`, `unitMap`, `getCurrentUser`.
- 화면(설계 §6.1 순서): 돌아가기 "‹ 내 여행"(`/mine`), 제목, 수 세 칸(`abroadCount`곳·`domesticCount`곳·`tripCount`번), 국내/해외 두 칸(`Link` `?scope=kr|abroad`, 글자 "국내 N곳"/"해외 N곳"), 고르기 상자(이름표 "도·광역시"/"나라", 항목 "이름 · N번", 바꾸면 `router.replace("?scope=…&unit=…")`), 요약 한 줄("시·군 N곳 · 여행 N번" / "광역 지역 N곳 · 여행 N번" / 못 나누면 "여행 N번"), 지도, 범례, 목록(`<details>`: 작은 단위 이름·"N번", 펼치면 여행 `Link /trips/<id>` 제목 · `YYYY. M.` · 함께한 사람 수 "N명" 또는 "혼자"; 못 나누는 큰 단위는 여행 목록을 바로), 바닥 문구("장소가 없는 여행 N개와 지역을 모르는 장소 N곳은 세지 않았어요." 해당 부분만), 출처.
  - 그쪽이 0곳: 고르기·지도 대신 "국내에서 다녀온 곳이 아직 없어요" / "해외에서 다녀온 곳이 아직 없어요".
  - 다녀온 여행 0개: `redirect("/mine")` 대신 추억 칸과 같은 빈 안내(구현자 판단 가능, 오류 아님).
  - 비로그인: `redirect("/")`.
- 카드: "다녀온 곳 ›" + "해외 N곳 · 국내 N곳", 둘 다 0 이면 "장소를 더하면 보여요".
- `unit-map.tsx`: `role="img"`, `aria-label` = "<큰 단위> 지도, <칠한 이름들>을 칠함"(없으면 "<큰 단위> 지도"). 귀퉁이 상자는 `--map-edge` 테두리 사각형 안에 그림. 점은 반지름 2.5.
- [ ] **Step 1:** `node_modules/next/dist/docs/` 에서 page `searchParams`(Promise)·`useRouter`·`Link` 문서 확인.
- [ ] **Step 2:** 구현.
- [ ] **Step 3: 브라우저 확인**(`browser-check` 스킬, `pg_ctlcluster 16 main start`, 로컬 개발 DB 에 시험 여행: 강원 강릉·속초(두 여행 중 하나 함께), 부산 해운대, 경북 울릉도 장소 하나, 인천 백령도 장소 하나, 일본 후쿠오카·오이타(인천공항 첫날), 싱가포르, 장소 없는 끝난 여행 하나, 다른 사람의 '나만' 일정에 오사카). 기대: 카드 "해외 2곳 · 국내 N곳"; 국내 강원 지도에 강릉 진하게·속초 옅게, 이름 표시; 경북 지도 귀퉁이 상자에 울릉도·독도; 인천 지도 상자에 백령도; 부산은 전체 칠함; 해외 일본에 오사카 없음, 인천공항 없음; 싱가포르 전체 칠함; 바닥 문구 "장소가 없는 여행 1개…"; `?scope=abroad&unit=XX` → 일본; 어두운 화면; 390px 폭에서 넘치지 않음. 같은 시험 여행의 여행 한 줄(#134)과 나라·지역이 같은지.
- [ ] **Step 4:** `npm run lint`·`npm run typecheck`·`npm test`·`env -u DATABASE_URL VERCEL_ENV=preview npx next build`.
- [ ] **Step 5:** 커밋 `feat: 다녀온 곳 화면과 카드 (#126)`.

### Task 7: 마무리

- [ ] `/code-review`, 필요하면 `/security-review`(새 화면이 `getCurrentUser()` 와 `listTrips` 범위만 쓰는지).
- [ ] PR 본문: `Closes #126`, 확인한 것·못 한 것, 사용자가 써 볼 것을 #117 에.
- [ ] 머지·배포 확인 뒤 `docs/status.md` '다음 할 일'(#126 끝 → #135) 고치기, `.claude/rules/maps.md` 에 "경계 표(#126): `scripts/region-geo/build.mjs`, 지역 표를 다시 만들면 함께 다시 만든다, 로그 `[region-geo] 경계 없음`" 을 더하는 문서 PR(`human-approved` 필요).

---
paths:
  - "src/lib/google-maps-server.ts"
  - "src/lib/day-route.ts"
  - "src/lib/route-time.ts"
  - "src/lib/travel-lines.ts"
  - "src/lib/leg-display.ts"
  - "src/lib/region*.ts"
  - "src/lib/place-*.ts"
  - "src/lib/holidays*.ts"
  - "src/lib/kakao-*.ts"
  - "src/lib/naver-*.ts"
  - "src/lib/external-call-*.ts"
  - "src/lib/polyline.ts"
  - "src/lib/trip-kind.ts"
  - "src/db/queries/places.ts"
  - "src/db/queries/trip-bases.ts"
  - "src/app/trips/place-actions.ts"
  - "src/app/trips/**/day-route/**"
  - "src/app/trips/**/day-route-store.tsx"
  - "src/app/trips/day-route-loader.ts"
  - "src/app/trips/**/schedule-section.tsx"
  - "src/app/trips/**/schedule-day-items.tsx"
  - "src/app/trips/**/*map*"
  - "src/app/trips/**/google-place-search.tsx"
  - "src/app/trips/**/kakao-place*"
  - "src/app/trips/**/kakao-places/**"
  - "src/app/trips/**/naver-places/**"
  - "src/app/trips/**/place-*.tsx"
  - "src/app/trips/**/region-field.tsx"
  - "scripts/region-table/**"
---

# 지도·장소·동선과 외부 API

`docs/status.md` '알아 둘 것' 에서 옮겼다.

## 외부 호출 횟수 제한(#332)

회원이 눌러서 Google·카카오·네이버를 부르는 새 길은 바로 앞에서 `allowExternalCall`(`src/lib/external-call-limit.ts`)로 회원별 횟수를 센다. 넘으면 부르지 않는다(Route Handler 는 429). 빠뜨리면 한 사람이 하루 무료량을 다 써 모두의 검색·이동 시간이 멈출 수 있다.

## Google 지도 플랫폼(#13)

- 키: 서버 키 `GOOGLE_MAPS_SERVER_KEY`(Routes·Places (New)·Geocoding, 서버에서만, 머리글 `X-Goog-Api-Key`), 브라우저 키 `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`(웹사이트 제한), 지도 ID `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`(Advanced Marker 에 필요). Google 하루 상한(네 API 3,000)과 회원별 횟수 제한은 `infra/README.md` '외부 호출 횟수 제한'. 지도 로드의 하루 상한은 2026-11-19 콘솔에서 300 이었고 그 뒤 다시 보지 않았다.
- 클라우드 세션은 서버 키를 네트워크 시크릿으로 프록시가 `routes`·`places`·`geocode.googleapis.com` 요청에 넣는다(브라우저 요청에도 넣어 운영 브라우저 키 제한은 여기서 드러나지 않는다). Node 의 fetch 가 프록시를 쓰려면 `NODE_USE_ENV_PROXY=1`(빠뜨리면 403/400 키 오류).
- **약관**: DB 에 저장하는 Google 값은 `google_place_id`·지역 Place ID 셋(무기한, #133)과 좌표(30일마다 갱신, 실패하면 비움)뿐. 경로 정보·이름·주소·나라·시간대는 저장하지 않는다(설계 §3.2). 장소 이름은 사용자가 확인한 이름표(`label`).
- Routes API: 한국은 대중교통만(도보·자동차 빈 응답), 일본은 대중교통이 오지 않는다. 약 100일 뒤부터 빈 응답이라 요청 시각 상한 90일. Places Details 는 풀 수 없는 id 에 400 `INVALID_ARGUMENT`.
- 하루 동선은 Server Action 이 아니라 Route Handler(`GET /trips/[id]/day-route?date=`). Next 는 Server Action 을 하나씩 돌려, 느린 Google 호출 동안 다른 저장이 기다렸다(#31).
- 장소 검색칸(#35): '가 볼 곳'과 일정 칸이 `google-place-search.tsx` 를 같이 쓴다. 일정 칸도 지도 칸과 같은 `apiKey`·`language` 의 `APIProvider` 로 감싼다(스크립트는 페이지에 한 번만 불러온다).

## 카카오(국내 여행, #287)

설계 `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md`. ① 이 여행 종류·검색·넣기·링크, ② 가 카카오 지도, ③ 이 대중교통 시간·지역·좌표 새로 받기다.

- 여행 종류: `trips.kind` 는 `'domestic'`·`'overseas'`·null(기존 여행). 만들 때만 정하고(`parseTripKind`) 여행 고치기는 읽지도 쓰지도 않는다. 공급자는 `src/lib/trip-kind.ts` 의 `placeProvider(kind)` 하나로 정한다(국내만 카카오, 해외·기존은 Google). 네이버 링크는 기존 여행에만 붙는다(`showsNaverLinks`, `loadNaverRule(..., kind)`).
- 켜짐: `kakaoMapsEnabled()`(`src/lib/kakao-enabled.ts`) 하나. 프로덕션(`VERCEL_ENV=production`)은 처리방침 판 표지 `kakaoMaps`(`kakaoMapsActive`)만 보고, 그 밖은 `KAKAO_MAPS_DEV=1` 일 때도 켠다. 2026-12-23 판이 시행되며 프로덕션에서 켜졌다. 뒤 판이 표지를 빼면 꺼진다: 종류 칸이 없고 `kind` 는 null 로 저장되고, 검색 Route Handler·장소 넣는 두 Action 은 404. 꺼졌을 때 이미 있는 국내 여행은 장소·일정·카카오맵 링크를 그대로 보이고 장소 검색만 없다('가 볼 곳' 넣기 칸을 그리지 않고 일정 칸은 장소 고르기·직접 적기만, `PlaceProviderScope` 의 `kakaoSearch` → `placeSearchAvailable`).
- 키: `KAKAO_REST_API_KEY`(서버 전용, Vercel Production 에만 Sensitive, 머리글 `Authorization: KakaoAK <키>`), `KAKAO_MAPS_DEV`(로컬만). 프리뷰는 키를 받지 않아 검색이 503 이다. JS 키 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`(공개 값, 카카오 앱의 JavaScript SDK 도메인에 등록한 곳에서만 쓰인다). 세션(Trip-Planner 환경)은 `dapi.kakao.com` 을 허용하고 시험용 REST 키를 네트워크 시크릿(머리글 `Authorization`, 앞말 없음, 값 `KakaoAK <키>` — 설정의 기본 앞말 `Bearer` 로는 카카오가 거절)으로 넣어 둔다(2026-12-18). 서버 코드는 `KAKAO_REST_API_KEY=dummy NODE_USE_ENV_PROXY=1` 로 돌리면 프록시가 키를 바꿔 넣는다. 무료량을 쓰니 시험 호출은 필요한 만큼만.
- 무료량·비용: 무료 쿼터는 개발자 계정에서 **첫 번째로 활성화한 앱**에만 있다(키워드 검색 하루 100,000, 대중교통 1,000, 지도 JS SDK 300,000). 카카오 앱을 새로 만들거나 키를 바꿀 때 그 계정에 이미 다른 앱이 있는지 먼저 본다. 비즈월렛을 연결하지 않으면 넘어도 요금 없이 실패(`-10`, HTTP 400)만 한다 — 검색은 502 로 실패 문구를 보인다.
- 검색: 브라우저는 카카오를 직접 부르지 않고 `POST /trips/[id]/kakao-places`(본문 JSON `{q, page}`, Route Handler, `searchKakaoKeyword` in `src/lib/kakao-local-server.ts`)로 찾는다. `getTrip` 이 돌려주는 사람이면 누구나(보기만 하는 사람·떼어 낸 기록 주인 포함, 잔뼈 장소를 붙일 수 있는 사람과 같게). 국내 여행이 아니면 404, 401/400/429(횟수 제한)/503(키 없음)/502(카카오 실패). 검색어는 회원이 친 글자라 주소·쿼리에 싣지 않는다(Vercel 요청 로그가 경로·쿼리를 적는다) — 그래서 읽기인데 POST 다. 응답에 좌표를 넣지 않는다. 로그는 `logServerError` 의 `[kakao] 장소 검색 실패 <HTTP 상태 또는 오류 이름>`(`kakao-local-server.ts`)과 Route Handler 의 예기치 못한 오류 `[kakao] 검색 요청 실패: <오류 이름>` 만 — 검색어·장소 이름은 넣지 않는다.
- 넣을 때 다시 확인: 카카오는 장소 id 로 한 곳을 다시 묻는 API 가 없다. 두 경로(`createPlaceAction`, 일정의 새 장소)는 폼의 `kakaoPlaceId`·검색어·쪽으로 서버가 같은 검색을 다시 불러, 결과에 그 id 가 있을 때만 그 결과의 좌표·이름을 쓴다(`pickFromResults`). 없으면 `장소를 찾지 못했어요. 다시 검색해 주세요.` — 다른 장소를 조용히 저장하지 않는다. 브라우저가 보낸 좌표·이름은 믿지 않는다.
- 저장: 카카오 값은 `places.kakao_place_id`·`kakao_name`·좌표·`coords_fetched_at`·`kr_sgg_code`(시군구), 잔뼈의 `schedule_items.place_kakao_id`·좌표뿐. 주소·전화번호·`place_url`·경로는 저장하지 않는다. 장소 행은 Google id 와 카카오 id 중 정확히 하나를 갖는다(검사 제약).
- 좌표 새로 받기(③, `src/app/trips/[id]/kakao-refresh.ts`, 규칙 `src/lib/kakao-refresh.ts`): 카카오 운영정책은 받은 자료를 "사용자 환경 개선 목적" 으로만 캐시하고 최신으로 유지하라고 한다. id 로 다시 묻는 API 가 없어 지도 칸 로더가 30일 지난 장소를(한 방문에 장소·잔뼈 각각 20곳) **저장한 좌표 반경 2km 에서 `kakao_name` 으로** 검색해(정렬은 정확도순. 거리순은 큰 장소가 이름이 들어간 근처 가게에 밀려 못 찾는다 — 2026-12-18 실제 응답) 같은 id 가 있을 때만 좌표·이름을 고친다. 못 찾으면 좌표를 두고(`kakao_misses`+1) 하루 뒤 다시, 7번 연속이면 그만 묻는다. 실패(한도·키 없음)는 하루 뒤 다시. 잔뼈는 같은 카카오 장소가 '가 볼 곳'에 있으면 그 좌표를 복사하고, 없으면 이름표로 찾는다(못 찾으면 30일 뒤). Google 과 달리 비우지 않는다(비우면 다시 받을 길이 없다).
- 섞지 않기: 국내 여행에는 카카오 장소만, 해외·기존 여행에는 Google 장소만(`placeSourceFit`, Action 이 먼저 막고 SQL 이 한 번 더 — `notDomesticTrip()`(`src/db/queries/trips.ts`)이 국내 여행의 Google 장소를, 카카오 넣기가 국내가 아닌 여행을 거절한다). 잔뼈와 장소를 잇는 곳(`scheduleDaysByPlace`, 숨은 잔뼈, 좌표, 떼어 낸 기록 다시 잇기)은 Google id 와 카카오 id 둘 다로 잇는다.
- **국내 여행에서 Google·네이버를 부르지 않는다**(Google 약관, 설계 '왜'). 지도 칸은 카카오 지도(아래 '카카오 지도'), 검색 칸은 Google `APIProvider` 밖, 하루 동선은 카카오 대중교통과 카카오맵 링크, 지역 확인 줄·지역 칸·`after()` 지역 채우기·Places Details 는 국내 여행에서 돌지 않는다. 국내 여행 화면을 고치면 Playwright 네트워크 기록에서 `googleapis.com`·`gstatic.com`·`maps.google`·`naver` 요청이 0건인지 본다.
- 카카오 지도(②): `kakao-map-canvas.tsx` 가 Google 칸(`trip-map-canvas.tsx`)과 같은 핀(`map-pin.tsx` 의 `PinBody` — 사용자 오버레이 안에 React 포털로)·선(폴리라인)·핀 맞추기(`setBounds` 여백 48)·지도에서 보기(`panTo`)를 그린다. SDK(`https://dapi.kakao.com/v2/maps/sdk.js?appkey=…&autoload=false` → `kakao.maps.load`)는 페이지에 한 번 넣는다. 띄울지는 서버(`map-section.tsx`)가 `kakaoMapConfig({enabled: kakaoMapsEnabled(), jsKey})` 로 정한다 — 꺼졌거나 키가 없으면 `지도를 쓸 수 없어요.` 이고 브라우저가 카카오를 부르지 않는다. 카카오 지도는 어둡게 보기가 없어 선 색은 밝게 값이다. 감춰졌다 다시 보이면(Activity) 크기가 바뀌므로 `ResizeObserver` 로 `relayout()`. 핀·선 모양은 `map-pin.tsx` 에 두고 지도 라이브러리를 import 하지 않는다(국내 여행이 Google 지도 모듈을 끌어오지 않게). JS 키가 없을 때는 Playwright `page.route` 로 가짜 SDK(`window.kakao.maps` 의 `Map`·`LatLng`·`LatLngBounds`·`CustomOverlay`·`Polyline`·`load`)를 끼워 호출을 기록해 본다. 키가 있으면 아래 '로컬에서 진짜 카카오 지도 확인' 으로 진짜 SDK 를 쓴다.
- 로컬에서 진짜 카카오 지도 확인(2026-12-18 해 봄, #292): 세션 허용 호스트에 `t1.kakaocdn.net`·`mts.kakaocdn.net`(지도 그림·SDK 가 더 받는 주소)이 있다. `localhost`(http)에서는 SDK 가 이 두 호스트를 `http://` 로 받으려 해 막히므로, Playwright 에서 `page.route("http://t1.kakaocdn.net/**")`·`page.route("http://mts.kakaocdn.net/**")` 를 잡아 같은 경로를 `https://` 로 `fetch` 한 뒤 `route.fulfill` 로 돌려준다. JS 키는 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 로 dev 서버를 띄우는 명령에만 넣는다(파일에 쓰지 않는다). 카카오 앱의 JavaScript SDK 도메인에 `http://localhost:3000` 이 등록돼 있어야 한다.
- 대중교통(③): `loadDayRoute` 가 국내 여행이면 `resolveKakaoLegs` 로 구간마다 `GET /v2/routing/publictraffic`(`fetchKakaoTransit`, 같은 좌표 쌍은 한 번, 동시 5)을 부르고 `parseKakaoTransit`(`src/lib/kakao-transit.ts`)이 `LegResult` 로 바꾼다: 첫 경로(카카오 추천 순, 가장 빠른 경로가 아닐 수 있다)의 `totalTime`·첫 탄 것의 이름·`transfers`, 탄 것이 없으면 도보 줄, `NO_RESULTS`·`EQUAL_POINTS`·`STARTNODES_NULL`·`ENDNODES_NULL` 은 직선, 그 밖·한도 초과(`-10`)는 실패 줄. 출발 시각 인자가 없어 안내 `kakao` 를 단다. 경로 좌표(`steps[].path.points`, `[경도, 위도]`)는 인코딩 폴리라인(`src/lib/polyline.ts`)으로 `transit.polyline` 에 싣고 카카오 지도 칸이 풀어 실선으로 그린다. 카카오 기능이 꺼져 있으면 부르지 않고 직선. 무료량은 하루 1,000건이다 — 넘으면 그날 남은 구간이 실패 줄이 된다(서버 캐시 없음, 브라우저 `day-route-store` 가 같은 날을 다시 묻지 않는다).
- 지역(③): 카카오 장소는 Google 지역 Place ID 를 두지 않는다. 지도 칸 로더의 `after()` 가 `coord2regioncode` 로 행정기관코드(행정동 H 먼저, 없으면 법정동 B)의 앞 5자리를 `kr_sgg_code` 에 채운다(한 방문 20곳, 바다·실패는 하루 뒤 다시, 물은 시각은 `region_checked_at`). 셀 때 `placeRegionIds`(`region-lookup.ts`)가 시군구 표(`src/lib/region-sgg.ts`, 생성물)로 지역 표의 도·시군 열쇠로 바꾼다 — 나라는 늘 한국, 코드가 없으면 "한국 · 지역 모름". 여행 한 줄·다녀온 곳(`toStop`)·통계(`stats.ts` 의 `ep`)가 같은 규칙이다. 표에 없는 코드는 Vercel 로그 `[regions] 표에 없는 시군구 코드: <코드>`.
- 링크: 장소 줄 `kakaoPlaceUrl` → `https://place.map.kakao.com/<id>`, 이동 줄 `https://map.kakao.com/link/by/traffic/<출발>/<도착>`(출발이 없으면 `link/to/`), 글자만 적은 장소 `https://map.kakao.com/link/search/<글자>`. 휴대폰 앱 열기(#117, 2026-12-18 안드로이드): `map.kakao.com/link/map/…` 링크는 Chrome 에서 카카오맵 앱이 떴다가 다른 브라우저의 카카오맵 웹으로 열리고, 거기서 '앱으로 보기' → '열기' 로 앱이 그 자리에 핀을 놓고 열렸다. 이 앱이 쓰는 장소 링크(`place.map.kakao.com/<번호>`)와 길찾기 링크(`link/by/traffic`)는 아직 확인하지 않았다.

## 네이버(기존 여행의 길찾기, #109)

- 키 `NAVER_SEARCH_CLIENT_ID`·`SECRET`(NAVER API HUB, Vercel Production Sensitive). 세션 네트워크는 `naverapihub.apigw.ntruss.com` 을 막고 키도 없어 실제 응답은 프로덕션에서만 본다. 공식 문서 `api.ncloud-docs.com` 은 열려 있다. 기능은 처리방침 판 표지 `naverLocalSearch` 가 켠다.
- 기존 여행(`kind` 가 null)의 한국 장소에만 붙는다. 출발지는 앞 장소이고 시트에서 출발지 → 도착지 차례로 고른다(#260). 좌표가 엉뚱하다는 말이 오면 `src/lib/naver-directions.ts` 의 `mapx`/`mapy` 단위 가정(10^7 배)부터 본다.
- 사람이 고른 지역(`region_source='user'`)만 검색어에 붙는다. 새 국내 장소는 넣기 전에 지역 칸을 보여 `user` 로 넣고(#247, `previewPlaceRegionAction`), 그 전에 넣은 자동 지역은 여행 화면 확인 줄(#246)이 맡는다.

## 동선

- 날짜별 동선 뼈대는 `src/lib/day-route.ts` 의 `routesByDate` 하나를 지도 칸·일정 칸·`loadDayRoute` 가 같이 쓴다. 구간 결과는 `day-route-store.tsx`(키 `날짜|daySignature`)에 두고 `useDayRoute` 로 읽는다. 이동 줄 자리는 응답 구간의 `fromItemId`·`toItemId` 로 정한다(`src/lib/travel-lines.ts`).
- 밤 숙소(#91): 규칙은 `basesForDay(rows, date, trip)` 하나. `routesByDate` 는 여행 시작·끝일을 받는다 — 하루 동선 Route Handler 는 날짜 하나만 넘기므로 여기서 전날을 계산해야 지도 칸과 서명이 맞는다. `setTripBaseAction` 은 마지막 날(밤 없음) 저장을 거절한다.

## 장소 지역(#133)

- 저장: `places` 의 `country_place_id`·`region_place_id`·`city_place_id`(Google 지역 Place ID), `region_source`('google'/'user'), `region_checked_at`. 이름은 저장하지 않고 `region-lookup.ts`(서버 전용)가 표 `region-table.ts` 로 만든다. 채우기는 넣을 때(두 경로)와 지도 칸 로더(`map-section.tsx`)의 `after()`(한 번 방문에 20곳). 사용자가 고른 행(`region_source='user'`)은 자동으로 쓰지 않는다.
- 받기: Geocoding API **v4** 역지오코딩(머리글 키, 필드 마스크 `results.placeId,results.types`). v3 는 키를 `key` 쿼리로만 받아 쓰지 않는다. 해안 끝 장소는 약 300m 주변 네 점을 묻는다. 한꺼번에 몰리면 429 라 자동 채우기는 동시 3건·429 한 번 다시.
- 표 다시 만들기: `scripts/region-table/build.mjs`(파일 머리에 실행법). 다시 만들면 시군구 표도 `scripts/region-table/sgg.mjs` 로 다시 만든다(카카오 장소용, Google 을 부르지 않고 이름으로 잇는다. 2026-07 개편 전후 두 판을 함께 읽어 카카오가 옛 코드를 줘도 센다. 군위군처럼 Google 구조가 행정구역과 다르면 표의 구조를 따른다). 표에 없는 ID 는 Vercel 로그 `[regions] 표에 없는 ID: <종류> <ID>`(행정구역 개편 신호). Google 단위는 ISO·행안부를 그대로 따르지 않는다 — 이름은 표가, 구조는 Google 이 정한다.

## 다녀온 곳 지도(#126)

- 경계 표 `src/lib/region-geo/<나라>.ts` 는 생성물이다. 만들기는 `scripts/region-geo/build.mjs`(파일 머리에 실행법). 지역 표(`region-table.ts`)를 다시 만들면 경계 표도 함께 다시 만든다 — 경계는 지역 표의 Place ID 에만 잇는다. 응답 캐시가 있으면 Google 호출 0건.
- 지도는 서버가 그린 SVG(`src/lib/geo-svg.ts`, 순수). 경계 표·지역 표는 브라우저로 보내지 않는다. 경계가 없으면 그 부분만 빠지고 Vercel 로그 `[region-geo] 경계 없음: <ID>`.
- 세는 장소는 여행 한 줄(#134)과 같은 `resolveCountedStops`(`src/lib/regions.ts`). `loadTripLists(..., { visited: true })` 일 때만 집계한다.

## 가 볼 곳(#210)

- 장소가 일정에 쓰였는지는 `src/lib/place-groups.ts` 의 `scheduleDaysByPlace` 하나로 센다. 모두의 일정(척추)은 `place_id`, 나만 일정(잔뼈)은 `place_id` 가 늘 비어 있어 같은 `place_google_id` 의 장소로 센다. 일정과 장소를 잇는 새 기능도 두 경로를 다 본다(잔뼈를 세지 않던 빠짐이 #251 배포 뒤 드러나 #252 로 고침). 국내 여행의 잔뼈는 `place_kakao_id` 로 같은 카카오 장소에 센다(#287).

## 공휴일

- Vercel 환경 변수 `DATA_GO_KR_SERVICE_KEY`(Production·Preview). 세션에서는 `apis.data.go.kr` 이 막혀 있다. 실패하면 Vercel 로그에 `[holidays]` 한 줄(키는 가림).

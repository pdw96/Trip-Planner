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
  - "src/app/trips/**/place-*.tsx"
  - "src/app/trips/**/region-field.tsx"
  - "scripts/region-table/**"
---

# 지도·장소·동선과 외부 API

`docs/status.md` '알아 둘 것' 에서 옮겼다.

## Google 지도 플랫폼(#13)

- 키: 서버 키 `GOOGLE_MAPS_SERVER_KEY`(Routes·Places (New)·Geocoding, 서버에서만, 머리글 `X-Goog-Api-Key`), 브라우저 키 `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`(웹사이트 제한), 지도 ID `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`(Advanced Marker 에 필요). 하루 할당량(2026-11-19 콘솔): 지도 로드 300, Places (New) 는 Google 기본값(자동완성 175,000, 장소 정보 125,000). 비용 상한을 원하면 사용자가 콘솔에서 낮춘다.
- 클라우드 세션은 서버 키를 네트워크 시크릿으로 프록시가 `routes`·`places`·`geocode.googleapis.com` 요청에 넣는다(브라우저 요청에도 넣어 운영 브라우저 키 제한은 여기서 드러나지 않는다). Node 의 fetch 가 프록시를 쓰려면 `NODE_USE_ENV_PROXY=1`(빠뜨리면 403/400 키 오류).
- **약관**: DB 에 저장하는 Google 값은 `google_place_id`·지역 Place ID 셋(무기한, #133)과 좌표(30일마다 갱신, 실패하면 비움)뿐. 경로 정보·이름·주소·나라·시간대는 저장하지 않는다(설계 §3.2). 장소 이름은 사용자가 확인한 이름표(`label`).
- Routes API: 한국은 대중교통만(도보·자동차 빈 응답), 일본은 대중교통이 오지 않는다. 약 100일 뒤부터 빈 응답이라 요청 시각 상한 90일. Places Details 는 풀 수 없는 id 에 400 `INVALID_ARGUMENT`.
- 하루 동선은 Server Action 이 아니라 Route Handler(`GET /trips/[id]/day-route?date=`). Next 는 Server Action 을 하나씩 돌려, 느린 Google 호출 동안 다른 저장이 기다렸다(#31).
- 장소 검색칸(#35): '가 볼 곳'과 일정 칸이 `google-place-search.tsx` 를 같이 쓴다. 일정 칸도 지도 칸과 같은 `apiKey`·`language` 의 `APIProvider` 로 감싼다(스크립트는 페이지에 한 번만 불러온다).

## 카카오(국내 여행, #287)

설계 `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md`. ① 이 여행 종류·검색·넣기·링크, ② 가 카카오 지도, ③ 이 대중교통 시간·지역·좌표 새로 받기다.

- 여행 종류: `trips.kind` 는 `'domestic'`·`'overseas'`·null(기존 여행). 만들 때만 정하고(`parseTripKind`) 여행 고치기는 읽지도 쓰지도 않는다. 공급자는 `src/lib/trip-kind.ts` 의 `placeProvider(kind)` 하나로 정한다(국내만 카카오, 해외·기존은 Google). 네이버 링크는 기존 여행에만 붙는다(`showsNaverLinks`, `loadNaverRule(..., kind)`).
- 켜짐: `kakaoMapsEnabled()`(`src/lib/kakao-enabled.ts`) 하나. 프로덕션(`VERCEL_ENV=production`)은 처리방침 판 표지 `kakaoMaps`(`kakaoMapsActive`)만 보고, 그 밖은 `KAKAO_MAPS_DEV=1` 일 때도 켠다. 표지를 단 판이 시행되기 전까지 프로덕션에서는 꺼져 있다 — 종류 칸이 없고 `kind` 는 null 로 저장된다. 검색 Route Handler·장소 넣는 두 Action 이 꺼졌으면 404. 꺼졌을 때 이미 있는 국내 여행은 장소·일정·카카오맵 링크를 그대로 보이고 장소 검색만 없다('가 볼 곳' 넣기 칸을 그리지 않고 일정 칸은 장소 고르기·직접 적기만, `PlaceProviderScope` 의 `kakaoSearch` → `placeSearchAvailable`).
- 키: `KAKAO_REST_API_KEY`(서버 전용, Vercel Production 에만 Sensitive, 머리글 `Authorization: KakaoAK <키>`), `KAKAO_MAPS_DEV`(로컬만). 프리뷰는 키를 받지 않아 검색이 503 이다. JS 키 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`(공개 값, 카카오 앱의 JavaScript SDK 도메인에 등록한 곳에서만 쓰인다). 세션에는 키가 없고 `dapi.kakao.com` 도 허용 호스트가 아니라 실제 응답은 확인되지 않는다 — 시험은 `fetch` 를 바꿔 끼운 단위 시험까지.
- 무료량·비용: `docs/status.md` '알아 둘 것' 의 '카카오 무료량'. 넘으면 오류 `-10`(HTTP 400) — 검색은 502 로 실패 문구를 보인다.
- 검색: 브라우저는 카카오를 직접 부르지 않고 `POST /trips/[id]/kakao-places`(본문 JSON `{q, page}`, Route Handler, `searchKakaoKeyword` in `src/lib/kakao-local-server.ts`)로 찾는다. `getTrip` 이 돌려주는 사람이면 누구나(보기만 하는 사람·떼어 낸 기록 주인 포함, 잔뼈 장소를 붙일 수 있는 사람과 같게). 국내 여행이 아니면 404, 401/400/503(키 없음)/502(카카오 실패). 검색어는 회원이 친 글자라 주소·쿼리에 싣지 않는다(Vercel 요청 로그가 경로·쿼리를 적는다) — 그래서 읽기인데 POST 다. 응답에 좌표를 넣지 않는다. 로그는 `logServerError` 의 `[kakao] 장소 검색 실패 <HTTP 상태 또는 오류 이름>`(`kakao-local-server.ts`)과 Route Handler 의 예기치 못한 오류 `[kakao] 검색 요청 실패: <오류 이름>` 만 — 검색어·장소 이름은 넣지 않는다.
- 넣을 때 다시 확인: 카카오는 장소 id 로 한 곳을 다시 묻는 API 가 없다. 두 경로(`createPlaceAction`, 일정의 새 장소)는 폼의 `kakaoPlaceId`·검색어·쪽으로 서버가 같은 검색을 다시 불러, 결과에 그 id 가 있을 때만 그 결과의 좌표·이름을 쓴다(`pickFromResults`). 없으면 `장소를 찾지 못했어요. 다시 검색해 주세요.` — 다른 장소를 조용히 저장하지 않는다. 브라우저가 보낸 좌표·이름은 믿지 않는다.
- 저장: 카카오 값은 `places.kakao_place_id`·`kakao_name`·좌표·`coords_fetched_at`, 잔뼈의 `schedule_items.place_kakao_id` 뿐. 주소·전화번호·`place_url` 은 저장하지 않는다. 카카오 운영정책은 받은 자료를 "사용자 환경 개선 목적" 으로만 캐시하고 최신으로 유지하라고 한다 — 좌표·`kakao_name` 새로 받기는 ③. 장소 행은 Google id 와 카카오 id 중 정확히 하나를 갖는다(검사 제약).
- 섞지 않기: 국내 여행에는 카카오 장소만, 해외·기존 여행에는 Google 장소만(`placeSourceFit`, Action 이 먼저 막고 SQL 이 한 번 더 — `notDomesticTrip()`(`src/db/queries/trips.ts`)이 국내 여행의 Google 장소를, 카카오 넣기가 국내가 아닌 여행을 거절한다). 잔뼈와 장소를 잇는 곳(`scheduleDaysByPlace`, 숨은 잔뼈, 좌표, 떼어 낸 기록 다시 잇기)은 Google id 와 카카오 id 둘 다로 잇는다.
- **국내 여행에서 Google·네이버를 부르지 않는다**(Google 약관, 설계 '왜'). 지도 칸은 카카오 지도(아래 '카카오 지도'), 검색 칸은 Google `APIProvider` 밖, 하루 동선은 직선거리 구간과 카카오맵 링크(③ 이 대중교통), 지역 확인 줄·지역 칸·`after()` 지역 채우기·Places Details 는 국내 여행에서 돌지 않는다. 국내 여행 화면을 고치면 Playwright 네트워크 기록에서 `googleapis.com`·`gstatic.com`·`maps.google`·`naver` 요청이 0건인지 본다.
- 카카오 지도(②): `kakao-map-canvas.tsx` 가 Google 칸(`trip-map-canvas.tsx`)과 같은 핀(`map-pin.tsx` 의 `PinBody` — 사용자 오버레이 안에 React 포털로)·선(폴리라인)·핀 맞추기(`setBounds` 여백 48)·지도에서 보기(`panTo`)를 그린다. SDK(`https://dapi.kakao.com/v2/maps/sdk.js?appkey=…&autoload=false` → `kakao.maps.load`)는 페이지에 한 번 넣는다. 띄울지는 서버(`map-section.tsx`)가 `kakaoMapConfig({enabled: kakaoMapsEnabled(), jsKey})` 로 정한다 — 꺼졌거나 키가 없으면 `지도를 쓸 수 없어요.` 이고 브라우저가 카카오를 부르지 않는다. 카카오 지도는 어둡게 보기가 없어 선 색은 밝게 값이다. 감춰졌다 다시 보이면(Activity) 크기가 바뀌므로 `ResizeObserver` 로 `relayout()`. 핀·선 모양은 `map-pin.tsx` 에 두고 지도 라이브러리를 import 하지 않는다(국내 여행이 Google 지도 모듈을 끌어오지 않게). 세션에서는 `dapi.kakao.com` 이 막혀 있어 Playwright `page.route` 로 가짜 SDK(`window.kakao.maps` 의 `Map`·`LatLng`·`LatLngBounds`·`CustomOverlay`·`Polyline`·`load`)를 끼워 호출을 기록해 본다.
- 링크: 장소 줄 `kakaoPlaceUrl` → `https://place.map.kakao.com/<id>`, 이동 줄 `https://map.kakao.com/link/by/traffic/<출발>/<도착>`(출발이 없으면 `link/to/`), 글자만 적은 장소 `https://map.kakao.com/link/search/<글자>`. 휴대폰에서 카카오맵 앱으로 열리는지는 아직 확인하지 않았다(#117 에서 표지를 켠 뒤).

## 동선

- 날짜별 동선 뼈대는 `src/lib/day-route.ts` 의 `routesByDate` 하나를 지도 칸·일정 칸·`loadDayRoute` 가 같이 쓴다. 구간 결과는 `day-route-store.tsx`(키 `날짜|daySignature`)에 두고 `useDayRoute` 로 읽는다. 이동 줄 자리는 응답 구간의 `fromItemId`·`toItemId` 로 정한다(`src/lib/travel-lines.ts`).
- 밤 숙소(#91): 규칙은 `basesForDay(rows, date, trip)` 하나. `routesByDate` 는 여행 시작·끝일을 받는다 — 하루 동선 Route Handler 는 날짜 하나만 넘기므로 여기서 전날을 계산해야 지도 칸과 서명이 맞는다. `setTripBaseAction` 은 마지막 날(밤 없음) 저장을 거절한다.

## 장소 지역(#133)

- 저장: `places` 의 `country_place_id`·`region_place_id`·`city_place_id`(Google 지역 Place ID), `region_source`('google'/'user'), `region_checked_at`. 이름은 저장하지 않고 `region-lookup.ts`(서버 전용)가 표 `region-table.ts` 로 만든다. 채우기는 넣을 때(두 경로)와 지도 칸 로더(`map-section.tsx`)의 `after()`(한 번 방문에 20곳). 사용자가 고른 행(`region_source='user'`)은 자동으로 쓰지 않는다.
- 받기: Geocoding API **v4** 역지오코딩(머리글 키, 필드 마스크 `results.placeId,results.types`). v3 는 키를 `key` 쿼리로만 받아 쓰지 않는다. 해안 끝 장소는 약 300m 주변 네 점을 묻는다. 한꺼번에 몰리면 429 라 자동 채우기는 동시 3건·429 한 번 다시.
- 표 다시 만들기: `scripts/region-table/build.mjs`(파일 머리에 실행법). 표에 없는 ID 는 Vercel 로그 `[regions] 표에 없는 ID: <종류> <ID>`(행정구역 개편 신호). Google 단위는 ISO·행안부를 그대로 따르지 않는다 — 이름은 표가, 구조는 Google 이 정한다.

## 다녀온 곳 지도(#126)

- 경계 표 `src/lib/region-geo/<나라>.ts` 는 생성물이다. 만들기는 `scripts/region-geo/build.mjs`(파일 머리에 실행법). 지역 표(`region-table.ts`)를 다시 만들면 경계 표도 함께 다시 만든다 — 경계는 지역 표의 Place ID 에만 잇는다. 응답 캐시가 있으면 Google 호출 0건.
- 지도는 서버가 그린 SVG(`src/lib/geo-svg.ts`, 순수). 경계 표·지역 표는 브라우저로 보내지 않는다. 경계가 없으면 그 부분만 빠지고 Vercel 로그 `[region-geo] 경계 없음: <ID>`.
- 세는 장소는 여행 한 줄(#134)과 같은 `resolveCountedStops`(`src/lib/regions.ts`). `loadTripLists(..., { visited: true })` 일 때만 집계한다.

## 가 볼 곳(#210)

- 장소가 일정에 쓰였는지는 `src/lib/place-groups.ts` 의 `scheduleDaysByPlace` 하나로 센다. 모두의 일정(척추)은 `place_id`, 나만 일정(잔뼈)은 `place_id` 가 늘 비어 있어 같은 `place_google_id` 의 장소로 센다. 일정과 장소를 잇는 새 기능도 두 경로를 다 본다(잔뼈를 세지 않던 빠짐이 #251 배포 뒤 드러나 #252 로 고침). 국내 여행의 잔뼈는 `place_kakao_id` 로 같은 카카오 장소에 센다(#287).

## 공휴일

- Vercel 환경 변수 `DATA_GO_KR_SERVICE_KEY`(Production·Preview). 세션에서는 `apis.data.go.kr` 이 막혀 있다. 실패하면 Vercel 로그에 `[holidays]` 한 줄(키는 가림).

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
  - "src/app/trips/**/kakao-*"
  - "src/app/trips/**/kakao-places/**"
  - "src/app/trips/**/naver-places/**"
  - "src/app/trips/**/place-*.tsx"
  - "src/app/trips/**/region-field.tsx"
  - "scripts/region-table/**"
---

# 지도·장소·동선과 외부 API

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

설계 `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md`. 동작과 까닭은 코드 주석에 있다(`src/lib/trip-kind.ts`, `src/lib/kakao-*.ts`, `src/app/trips/[id]/` 의 `kakao-places/route.ts`·`kakao-refresh.ts`·`kakao-map-canvas.tsx`, `day-route-loader.ts` 의 `resolveKakaoLegs`). 여기에는 어기면 사고가 나거나 코드만 봐서는 모르는 것만 둔다.

- **국내 여행에서 Google·네이버를 부르지 않는다**(Google 약관, 설계 '왜'). 국내 여행 화면을 고치면 Playwright 네트워크 기록에서 `googleapis.com`·`gstatic.com`·`maps.google`·`naver` 요청이 0건인지 본다. 공급자는 `placeProvider(kind)`, 켜짐은 `kakaoMapsEnabled()` 하나로만 정한다. 꺼져 있으면 서버도 브라우저도 카카오를 부르지 않는다.
- **검색어는 회원이 친 글자다.** 주소·쿼리에 싣지 않고(Vercel 요청 로그가 적는다) 로그에도 검색어·장소 이름·좌표를 남기지 않는다.
- **브라우저가 보낸 좌표·이름은 믿지 않는다.** 카카오에는 장소 id 로 한 곳을 다시 묻는 API 가 없어, 서버가 같은 검색을 다시 불러 그 id 가 있을 때만 쓴다. 못 찾으면 다른 장소를 저장하지 않고 다시 고르게 한다.
- **저장**: 카카오 값은 장소 id·이름·좌표(와 받은 시각)·시군구 코드뿐이고, 잔뼈(나만 일정)에는 id·좌표만 둔다. 주소·전화번호·`place_url`·경로는 저장하지 않는다. 운영정책이 "사용자 환경 개선 목적" 의 캐시와 최신 유지를 요구해 30일마다 새로 받는다. 못 찾아도 좌표를 비우지 않는다(Google 과 다르다. 비우면 다시 받을 길이 없다).
- **섞지 않기**: 국내 여행에는 카카오 장소만, 해외·기존 여행에는 Google 장소만(Action 이 먼저 막고 SQL 이 한 번 더). 일정과 장소를 잇는 코드는 Google id 와 카카오 id 둘 다로 잇는다.
- 키: `KAKAO_REST_API_KEY`(서버 전용, Vercel Production 에만 Sensitive, 머리글 `Authorization: KakaoAK <키>`), `KAKAO_MAPS_DEV`(로컬만). 프리뷰는 키를 받지 않아 검색이 503 이다. JS 키 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`(공개 값, 카카오 앱의 JavaScript SDK 도메인에 등록한 곳에서만 쓰인다). 세션(Trip-Planner 환경)은 `dapi.kakao.com` 을 허용하고 시험용 REST 키를 네트워크 시크릿(머리글 `Authorization`, 앞말 없음, 값 `KakaoAK <키>` — 설정의 기본 앞말 `Bearer` 로는 카카오가 거절)으로 넣어 둔다(2026-12-18). 서버 코드는 `KAKAO_REST_API_KEY=dummy NODE_USE_ENV_PROXY=1` 로 돌리면 프록시가 키를 바꿔 넣는다. 무료량을 쓰니 시험 호출은 필요한 만큼만.
- 무료량·비용: 무료 쿼터는 개발자 계정에서 **첫 번째로 활성화한 앱**에만 있다(하루 키워드 검색 100,000, 대중교통 1,000, 지도 JS SDK 300,000). 카카오 앱을 새로 만들거나 키를 바꿀 때 그 계정에 이미 다른 앱이 있는지 먼저 본다. 비즈월렛을 연결하지 않으면 넘어도 요금 없이 실패(`-10`, HTTP 400)만 한다.
- 대중교통 응답의 첫 경로는 카카오 추천 순이라 가장 빠른 경로가 아닐 수 있다.
- JS 키가 없을 때는 Playwright `page.route` 로 가짜 SDK(`window.kakao.maps` 의 `Map`·`LatLng`·`LatLngBounds`·`CustomOverlay`·`Polyline`·`load`)를 끼워 호출을 기록해 본다. 키가 있으면 아래처럼 진짜 SDK 를 쓴다.
- 로컬에서 진짜 카카오 지도 확인(2026-12-18 해 봄, #292): 세션 허용 호스트에 `t1.kakaocdn.net`·`mts.kakaocdn.net`(지도 그림·SDK 가 더 받는 주소)이 있다. `localhost`(http)에서는 SDK 가 이 두 호스트를 `http://` 로 받으려 해 막히므로, Playwright 에서 `page.route("http://t1.kakaocdn.net/**")`·`page.route("http://mts.kakaocdn.net/**")` 를 잡아 같은 경로를 `https://` 로 `fetch` 한 뒤 `route.fulfill` 로 돌려준다. JS 키는 `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 로 dev 서버를 띄우는 명령에만 넣는다(파일에 쓰지 않는다). 카카오 앱의 JavaScript SDK 도메인에 `http://localhost:3000` 이 등록돼 있어야 한다.
- 표에 없는 시군구 코드는 Vercel 로그 `[regions] 표에 없는 시군구 코드: <코드>`(표 다시 만들기는 아래 '장소 지역').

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

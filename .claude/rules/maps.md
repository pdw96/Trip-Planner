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

- 장소가 일정에 쓰였는지는 `src/lib/place-groups.ts` 의 `scheduleDaysByPlace` 하나로 센다. 모두의 일정(척추)은 `place_id`, 나만 일정(잔뼈)은 `place_id` 가 늘 비어 있어 같은 `place_google_id` 의 장소로 센다. 일정과 장소를 잇는 새 기능도 두 경로를 다 본다(잔뼈를 세지 않던 빠짐이 #251 배포 뒤 드러나 #252 로 고침).

## 공휴일

- Vercel 환경 변수 `DATA_GO_KR_SERVICE_KEY`(Production·Preview). 세션에서는 `apis.data.go.kr` 이 막혀 있다. 실패하면 Vercel 로그에 `[holidays]` 한 줄(키는 가림).

// 다녀온 곳 지도 경계 표(#126): 그레나다(GD). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
// 열쇠는 지역 표(src/lib/region-table.ts)의 Google 지역 Place ID. Google 의 경계·이름·좌표는 쓰지 않았다. 경계 출처:
// - 나라: Natural Earth admin-0 countries 한국 관점 판(ne_10m_admin_0_countries_kor, nvkelso/natural-earth-vector, 2026-12-09 받음), 퍼블릭 도메인.
// - 해외 광역 지역: Natural Earth admin-1 states/provinces(ne_10m, 같은 곳·같은 날 받음), 퍼블릭 도메인.
// - 한국 시도·시군: 통계청 SGIS 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor ver20261001(2026-12-09 받음), CC BY 4.0.
// 다시 만들기: NODE_USE_ENV_PROXY=1 node scripts/region-geo/build.mjs --ne0 <ne_10m_admin_0_countries_kor.geojson> \
//   --ne1 <ne_10m_admin_1_states_provinces.geojson> --hjd <HangJeongDong_ver20261001.geojson> --cache <캐시 폴더> \
//   --review <검토 목록 파일> --out src/lib/region-geo (자세한 것은 그 파일 머리 주석)
// 글자 형식은 index.ts 의 parseGeo 주석.
import { parseGeo, type RegionGeo } from "./index.ts";

export const GEO: RegionGeo = parseGeo(`
u	ChIJ0XuH9IkXOIwRjk8fWgHH2DY	-61603 12183 -2 14 -8 17 6 6 1 3 -22 14 -23 3 -20 -4 -11 -13 -33 -39 -15 -17 0 -18 -21 -39 -5 -22 2 -14 5 -11 3 -12 -4 -15 -6 -6 -35 -22 15 -4 19 -1 17 4 10 9 8 -5 9 -4 9 -2 9 -2 2 9 4 8 6 5 9 4 0 -7 42 22 6 9 0 8 1 8 3 6 6 2 2 3 -5 17 -1 8 7 15 4 7 3 7 3 43;-61428 12455 1 20 4 20 1 18 -6 17 -15 -13 -11 -24 -13 -17 -22 6 -6 -10 -1 -4 10 1 3 -1 -3 -6 -7 -16 -3 -6 17 7 16 8 17 5
p	ChIJ9We-BSsiOIwRY7yVhx88ed4	-61683 12025 -6 4 -7 12 0 17 6 22 13 5 -4 6 -5 20 -30 -1 -35 0 -5 -22 2 -14 5 -11 3 -12 -4 -15 -6 -6 -35 -22 15 -4 19 -1 17 4 10 9 8 -5 9 -4 9 -2 9 -2 2 9 4 8
p	ChIJmdMP6C0fOIwRRSCUu7Ns0s0	-61625 12069 -18 14 -15 7 -19 -5 -13 -5 -6 -22 0 -17 7 -12 6 -4 9 4 0 -7 42 22 6 9 0 8
p	ChIJsxQa5ugZOIwRuVRl9MhPM-c	-61603 12177 -28 2 -25 0 -7 -20 -14 -23 -11 -14 2 -11 5 -20 4 -6 19 5 15 -7 18 -14 3 6 6 2 2 3 -5 17 -1 8 7 15 4 7 3 7
p	ChIJk31bDLlsOIwRUssRIYbFT0A	-61603 12183 -2 14 -8 17 6 6 1 3 -22 14 -23 3 -20 -4 -11 -13 13 -9 10 -14 3 -21 25 0 28 -2
p	ChIJm8EVXCYWOIwRZwggKWDy3Ho	-61715 12184 19 -5 19 -9 14 -11 7 20 -3 21 -10 14 -13 9
p	ChIJl1XHbGs9OIwRRCcXO3HLmHk	-61751 12110 35 0 30 1 -2 11 11 14 14 23 -14 11 -19 9 -19 5 -15 -17 0 -18
p	ChIJ-zhRX81-OIwRi5VBJ2P6nNw	-61428 12455 1 20 4 20 1 18 -6 17 -15 -13 -11 -24 -13 -17 -22 6 -6 -10 -1 -4 10 1 3 -1 -3 -6 -7 -16 -3 -6 17 7 16 8 17 5
`);

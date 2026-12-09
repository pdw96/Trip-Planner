// 다녀온 곳 지도 경계 표(#126): 네덜란드령 카리브(BQ). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJt7kdj4sYIowRz7WDIdc1beE	-68212 12228 -9 3 -32 5 -62 29 -17 4 -8 6 -21 27 -16 8 -13 0 -10 -6 -6 -9 -5 -12 8 -6 -14 -20 6 -17 19 -12 22 -7 49 -7 18 -11 16 -23 5 -20 -1 -20 -4 -32 2 -18 4 -18 21 -44 6 -4 11 -2 6 5 5 11 4 13 2 9 -2 10 -10 26 -1 9 7 6 18 1 9 6 1 20 -7 52 9 11 12 4 -4 9 -11 9;-62997 17526 2 -34 14 -24 22 -3 10 7 4 13 -20 14 -12 5 -7 14;-63238 17647 -11 -7 -2 -16 13 -9 9 3 5 11 -6 13
p	ChIJ5z8miz4ag44R9TaEQM-4iUc	-68212 12228 -9 3 -32 5 -62 29 -17 4 -8 6 -21 27 -16 8 -13 0 -10 -6 -6 -9 -5 -12 8 -6 -14 -20 6 -17 19 -12 22 -7 49 -7 18 -11 16 -23 5 -20 -1 -20 -4 -32 2 -18 4 -18 21 -44 6 -4 11 -2 6 5 5 11 4 13 2 9 -2 10 -10 26 -1 9 7 6 18 1 9 6 1 20 -7 52 9 11 12 4 -4 9 -11 9
p	ChIJPVI3W4_8EYwRQTSZMHOlKbg	-62997 17526 2 -34 14 -24 22 -3 10 7 4 13 -20 14 -12 5 -7 14
p	ChIJJ8xh6UIgDowRvrW3lGIYA6o	-63238 17647 -11 -7 -2 -16 13 -9 9 3 5 11 -6 13
`);

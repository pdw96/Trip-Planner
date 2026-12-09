// 다녀온 곳 지도 경계 표(#126): 건지(GG). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ7bO_9OQgDUgRmZgNXYrVCpk	-2580 49494 -45 -28 -13 -2 -12 0 -7 -5 5 -14 -11 -1 -8 -5 -2 -6 4 -2 96 0 8 -1 6 -3 7 0 10 4 8 5 1 3 0 4 6 15 5 22 16 18 4 9 -16 9 -20 -6 -22 -11;-2364 49447 -2 -1 -4 -4 -3 -4 -2 -3 -1 -5 3 -6 -2 -5 -3 -6 4 -1 9 6 11 10 -2 12;-2174 49731 -5 0 -16 -6 -10 -1 -13 -5 -8 -11 9 -5 16 3 13 5 18 12 0 6;-2454 49482 -1 -7 1 -9 1 -4 8 13 -3 9
p	ChIJY_FBpi4PDUgR4qzS8ar0qH0	-2580 49494 -45 -28 -13 -2 -12 0 -7 -5 5 -14 -11 -1 -8 -5 -2 -6 4 -2 96 0 8 -1 6 -3 7 0 10 4 8 5 1 3 0 4 6 15 5 22 16 18 4 9 -16 9 -20 -6 -22 -11;-2364 49447 -2 -1 -4 -4 -3 -4 -2 -3 -1 -5 3 -6 -2 -5 -3 -6 4 -1 9 6 11 10 -2 12;-2174 49731 -5 0 -16 -6 -10 -1 -13 -5 -8 -11 9 -5 16 3 13 5 18 12 0 6
`);

// 다녀온 곳 지도 경계 표(#126): 니우에(NU). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJO7duNyolnXERGIvcezR4QpE	-169851 -18965 -13 1 -32 -1 -20 -38 -6 -4 -4 0 -4 -1 -4 -6 0 -7 2 -6 4 -5 2 -6 -22 -31 -2 -18 24 -8 2 -4 5 -17 -6 -3 -3 -4 -3 -3 -3 -4 13 2 11 -1 8 -4 3 -10 18 14 8 3 8 -4 41 28 18 20 9 8 14 5 -11 22 -29 74 -2 5
p	ChIJJ0M2qgE7nXERPnXk8sOzbMg	-169851 -18965 -13 1 -32 -1 -20 -38 -6 -4 -4 0 -4 -1 -4 -6 0 -7 2 -6 4 -5 2 -6 -22 -31 -2 -18 24 -8 2 -4 5 -17 -6 -3 -3 -4 -3 -3 -3 -4 13 2 11 -1 8 -4 3 -10 18 14 8 3 8 -4 41 28 18 20 9 8 14 5 -11 22 -29 74 -2 5
`);

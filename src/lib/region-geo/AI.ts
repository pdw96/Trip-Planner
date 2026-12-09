// 다녀온 곳 지도 경계 표(#126): 앵귈라(AI). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ5QHvjnRjDowRgdTghNNqnTs	-63007 18273 -31 -5 -17 -14 -13 -18 -18 -18 -11 -6 -26 -4 -11 -4 -8 -6 -26 -29 17 0 14 4 23 17 5 -5 7 -5 2 -4 62 37 26 7 11 7 8 10 20 32 0 7 -11 0;-63428 18593 4 7 -5 1;-62958 18289 2 -7 -4 -4 3 -4 10 6 2 4 13 3 6 3 -8 5 -14 2 -3 -5;-63252 18273 16 10 -10 0 -8 4 -9 -5 2 -6;-63185 18268 -5 1 -2 0 2 -2 3 -2 3 0 5 2;-63174 18265 0 -3 3 -1 3 1 -1 3 -2 1 -1 -1
`);

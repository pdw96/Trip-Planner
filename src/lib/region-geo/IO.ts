// 다녀온 곳 지도 경계 표(#126): 영국령 인도양 지역(IO). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJh6OdhOBzkiQR4WsfEHBkT6k	72468 -7384 -25 -32 -10 -9 6 85 -6 24 -13 12 -49 34 -13 2 21 -29 9 -6 9 -2 22 -12 7 -6 7 -24 -6 -57 6 -28 11 7 29 25 8 9 3 8 1 7 -2 6 -3 5 -2 -8 -3 -4 -3 -2;72484 -7278 -34 44 -10 7 17 -28 20 -23 10 -24 -16 -31 -3 -8 2 -8 5 -8 4 -5 -4 9 -1 6 0 7 5 17 11 13 5 14;71350 -6653 2 -3 3 0 7 3;71261 -6389 4 3 3 3 1 5 -2 8 -5 -4 -1 -4;71338 -6196 7 -9 6 5 6 11 4 12 -8 -1 -6 -4 -5 -6;71773 -5440 1 2 1 2 -3 3 -10 1 3 -2;72221 -5328 2 0 2 1 3 2 3 6;71737 -5285 2 0 3 2 3 4 2 9;71760 -5237 3 -1 1 -2 2 1 3 5;71966 -5235 0 3 1 3 -1 2 -3 0 -1 -3 1 -1 2 -1
`);

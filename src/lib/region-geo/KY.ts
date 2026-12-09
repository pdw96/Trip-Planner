// 다녀온 곳 지도 경계 표(#126): 케이맨 제도(KY). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJKaq4Lz6GJY8RXnFwh9PERXA	-81136 19355 -22 0 -54 -7 -20 4 -36 14 -18 2 5 -12 3 -4 5 -4 -5 -4 0 -3 3 -2 2 -5 -7 8 5 -7 2 -3 0 -4 -15 3 -6 3 -7 -13 -2 -12 -19 -7 -28 0 -14 18 3 20 -8 19 -10 17 3 13 -18 6 -14 -5 -6 -8 -3 -12 11 -7 16 -11 4 -13 1 -15 -4 -16 -3 -12 -4 -6 -2 -16 11 -10 11 8 18 2 17 -1 65 -8 10 1 17 13 16 10 18 4 22 3 23 4 35 -9 28 4 20 15 -3 25 -10 12 -18 6;-80038 19704 -24 -3 -20 -15 -17 -9 -14 -18 35 -5 74 36 26 7 10 6 4 2 -17 9 -28 -10;-79872 19705 -22 -25 39 11 81 22 47 24 -5 15 -14 6 -23 -6 -34 -19
p	ChIJA9Q__TaJJY8RmBqiSjPmIzU	-81136 19355 -22 0 -54 -7 -20 4 -36 14 -18 2 5 -12 3 -4 5 -4 -5 -4 0 -3 3 -2 2 -5 -7 8 5 -7 2 -3 0 -4 -15 3 -6 3 -7 -13 -2 -12 -19 -7 -28 0 -14 18 3 20 -8 19 -10 17 3 13 -18 6 -14 -5 -6 -8 -3 -12 11 -7 16 -11 4 -13 1 -15 -4 -16 -3 -12 -4 -6 -2 -16 11 -10 11 8 18 2 17 -1 65 -8 10 1 17 13 16 10 18 4 22 3 23 4 35 -9 28 4 20 15 -3 25 -10 12 -18 6;-80038 19704 -24 -3 -20 -15 -17 -9 -14 -18 35 -5 74 36 26 7 10 6 4 2 -17 9 -28 -10;-79872 19705 -22 -25 39 11 81 22 47 24 -5 15 -14 6 -23 -6 -34 -19
`);

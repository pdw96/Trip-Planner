// 다녀온 곳 지도 경계 표(#126): 상투메 프린시페(ST). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJidiaC_nscBAR6jB2VQwjUWI	6681 407 -39 4 -32 -21 -32 -25 -37 -13 -8 -4 -35 -35 -3 -7 -1 -6 -4 -9 -19 -23 -2 -8 -1 -20 -2 -9 -4 -9 5 -10 36 -113 3 -4 4 -2 4 -5 3 -10 0 -8 -5 -17 -2 -2 6 -17 11 -10 10 2 7 18 13 -16 11 14 10 36 5 -1 33 1 2 3 16 18 7 2 12 2 7 4 -7 18 6 4 9 2 7 2 28 47 13 15 24 24 9 12 8 19 4 18 0 16 -4 27 -11 27 -19 29 -23 25;7463 1675 -3 13 -11 5 -28 3 -18 4 -18 -8 -13 -15 -5 -19 -1 -16 -2 -13 -8 -9 -17 -7 -9 2 -1 -19 4 -31 11 -5 14 -1 14 -5 9 -16 6 4 7 3 2 -3 3 -7 2 -4 2 11 -1 9 4 5 12 2 8 5 5 10 5 20 -2 22 4 9 15 3 9 4 -5 7 -13 7 -15 3 6 11 11 6 11 5
p	ChIJW84-18sadhARREBNRG1IzgI	6681 407 -39 4 -32 -21 -32 -25 -37 -13 -8 -4 -35 -35 -3 -7 -1 -6 -4 -9 -19 -23 -2 -8 -1 -20 -2 -9 -4 -9 5 -10 36 -113 3 -4 4 -2 4 -5 3 -10 0 -8 -5 -17 -2 -2 6 -17 11 -10 10 2 7 18 13 -16 11 14 10 36 5 -1 33 1 2 3 16 18 7 2 12 2 7 4 -7 18 6 4 9 2 7 2 28 47 13 15 24 24 9 12 8 19 4 18 0 16 -4 27 -11 27 -19 29 -23 25
p	ChIJ41QBLEfqcBAR3-egpr_wIYQ	7463 1675 -3 13 -11 5 -28 3 -18 4 -18 -8 -13 -15 -5 -19 -1 -16 -2 -13 -8 -9 -17 -7 -9 2 -1 -19 4 -31 11 -5 14 -1 14 -5 9 -16 6 4 7 3 2 -3 3 -7 2 -4 2 11 -1 9 4 5 12 2 8 5 5 10 5 20 -2 22 4 9 15 3 9 4 -5 7 -13 7 -15 3 6 11 11 6 11 5
`);

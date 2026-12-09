// 다녀온 곳 지도 경계 표(#126): 미국령 버진아일랜드(VI). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJuaza8mUQBYwRBRzFGx2JHfk	-64559 17752 0 6 -33 10 -39 2 -36 -7 -23 -18 -9 8 -11 5 -21 7 -38 25 -3 3 -23 -5 -22 -14 -22 -9 -37 11 -9 -8 -3 -13 1 -41 -1 -14 -7 -17 19 6 205 28 22 7 42 18 22 7;-64701 18343 27 -9 14 3 -5 10 -17 9 -15 6 -17 3 -33 9 -9 -5 4 -7 -18 -5 -16 -7 -15 -22 15 -13 50 5 32 -17 7 24 -11 13;-64872 18315 12 4 9 -3 11 1 -15 23 -36 20 -38 20 -21 7 8 -9 16 -12 -9 -3 -15 11 -37 1 -25 -6 -29 -15 16 -15 31 9 12 -12 16 -3 21 4 10 -7 4 10 9 -17 12 -7 31 -12
p	ChIJ8Z9MDR7KGowRGaGJrQxBsZ8	-64559 17752 0 6 -33 10 -39 2 -36 -7 -23 -18 -9 8 -11 5 -21 7 -38 25 -3 3 -23 -5 -22 -14 -22 -9 -37 11 -9 -8 -3 -13 1 -41 -1 -14 -7 -17 19 6 205 28 22 7 42 18 22 7
p	ChIJk6rTwDgSBYwR2qH2OlAVwVM	-64701 18343 27 -9 14 3 -5 10 -17 9 -15 6 -17 3 -33 9 -9 -5 4 -7 -18 -5 -16 -7 -15 -22 15 -13 50 5 32 -17 7 24 -11 13
p	ChIJkT9y1mQaBYwRS1oz68RNXSs	-64872 18315 12 4 9 -3 11 1 -15 23 -36 20 -38 20 -21 7 8 -9 16 -12 -9 -3 -15 11 -37 1 -25 -6 -29 -15 16 -15 31 9 12 -12 16 -3 21 4 10 -7 4 10 9 -17 12 -7 31 -12
`);

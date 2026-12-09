// 다녀온 곳 지도 경계 표(#126): 맨섬(IM). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ1YEuRDCFY0gRDeDw8bxbAuo	-4612 54057 13 27 8 7 11 3 16 3 14 4 6 7 15 11 54 22 0 12 28 16 34 11 22 15 -8 27 27 9 6 4 6 7 6 10 6 8 7 3 14 17 6 4 9 3 -1 9 -6 9 -6 5 -7 3 -18 2 -8 3 -6 6 -6 17 -6 7 -2 14 21 37 6 15 -17 5 -18 -3 -18 -6 -38 -6 -53 -18 -36 -20 -24 -27 -43 -62 -14 -12 -31 -16 -21 -15 -24 -10 -22 -3 -2 -4 1 -7 -3 -10 -10 -15 -4 -12 0 -30 -9 -18 -34 -28 1 -20 -7 -1 -4 -1 -4 -2 -5 -2 0 -7 24 -5 20 8 20 12 22 6 14 -3 19 -15 15 -3 13 3 12 4 10 -1
p	ChIJLT7_qlOFY0gRdsMW-EdKL_4	-4612 54057 13 27 8 7 11 3 16 3 14 4 6 7 15 11 54 22 0 12 28 16 34 11 22 15 -8 27 27 9 6 4 6 7 6 10 6 8 7 3 14 17 6 4 9 3 -1 9 -6 9 -6 5 -7 3 -18 2 -8 3 -6 6 -6 17 -6 7 -2 14 21 37 6 15 -17 5 -18 -3 -18 -6 -38 -6 -53 -18 -36 -20 -24 -27 -43 -62 -14 -12 -31 -16 -21 -15 -24 -10 -22 -3 -2 -4 1 -7 -3 -10 -10 -15 -4 -12 0 -30 -9 -18 -34 -28 1 -20 -7 -1 -4 -1 -4 -2 -5 -2 0 -7 24 -5 20 8 20 12 22 6 14 -3 19 -15 15 -3 13 3 12 4 10 -1
`);

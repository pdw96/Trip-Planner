// 다녀온 곳 지도 경계 표(#126): 생피에르 미클롱(PM). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ0VcO-0tLbEsREVxs6jdncZw	-56151 46794 3 14 -13 4 -19 -2 -12 -3 -16 -9 -11 -10 -21 -22 18 -11 26 -2 28 4 23 9 -5 1 -15 6 1 6 3 5 5 5;-56274 46895 -27 1 -11 4 -4 13 0 41 2 3 4 3 3 5 -2 7 -5 4 -6 0 -6 0 -8 4 -6 -1 -6 1 -4 5 0 10 6 1 14 -4 18 6 7 1 3 -2 2 -5 2 -4 6 -3 12 5 6 9 5 9 13 10 4 12 0 14 -1 10 -52 29 -35 6 -17 6 -14 11 -1 10 11 10 18 10 -12 5 -11 -1 -11 -6 -11 -9 -8 -11 -1 -10 6 -16 3 -36 3 -16 48 -82 9 -39 -15 -39 -37 -24 -16 -16 5 -12 16 -10 0 -7 -3 -8 7 -13 12 -5 13 3 57 30 40 28 13 30
`);

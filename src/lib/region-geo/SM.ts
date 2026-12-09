// 다녀온 곳 지도 경계 표(#126): 산마리노(SM). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJeT_m9V_rLBMRECA0gpnzAAA	12386 43925 14 -22 29 -11 12 1 19 2 18 22 -1 3 1 3 2 3 2 2 8 11 2 10 0 7 -1 9 -2 8 -7 10 -29 -4 -26 -10 -6 -2 -4 -3 -21 -16
p	ChIJrQ_GywDrLBMRoCA0gpnzAAQ	12427 43969 7 -2 8 2 2 -1 0 -7 4 -6 9 5 8 -8 8 8 9 2 9 3 -2 8 -7 10 -29 -4
p	ChIJc30z55zrLBMRYCA0gpnzAAQ	12491 43965 -9 -3 -9 -2 -8 -8 -8 8 -9 -5 -2 -8 -1 -7 4 -4 8 -3 9 4 5 5 8 0 3 2 6 2 4 3 0 7
p	ChIJ69OQYV_rLBMRMCA0gpnzAAQ	12492 43949 -4 -3 -6 -2 -3 -2 -8 0 -5 -5 -9 -4 4 -2 5 0 1 -3 -2 -4 3 -1 4 1 6 -1 2 3 2 2 8 11
p	ChIJUYXn6djsLBMRgCA0gpnzAAQ	12478 43923 -6 1 -4 -1 -3 1 -7 -7 -8 -3 -9 0 -2 -6 -4 -4 4 -4 2 -7 19 2 18 22 -1 3
p	ChIJOQvp-SSTLBMRUCA0gpnzAAQ	12441 43914 0 7 -4 7 -6 5 -7 3 -6 5 0 -6 -4 -4 -6 -3 -10 -2 -12 -1 4 -7 9 0 10 -1 12 -4 1 -3 0 -4 4 -2 9 0 4 4
p	ChIJn_wVUEqTLBMRQCA0gpnzAAQ	12417 43964 4 -3 5 -4 0 -6 -4 -3 -4 2 0 -3 0 -6 6 -5 7 -3 6 -5 4 -7 0 -7 9 0 8 3 7 7 2 4 -1 3 -5 0 -4 2 -8 3 -4 4 1 7 2 8 -4 6 0 7 -2 1 -8 -2 -7 2 -6 -2
`);

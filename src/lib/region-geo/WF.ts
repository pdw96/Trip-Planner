// 다녀온 곳 지도 경계 표(#126): 왈리스-푸투나 제도(WF). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJPUsabgaxyHERGwrSj-wYyRY	-178142 -14244 -36 11 -8 -15 11 -29 18 -28 10 -5 20 -3 18 -6 9 3 53 -3 0 6 -45 24 -13 4 -3 6;-176155 -13209 -15 -12 -14 -17 -6 -19 7 -21 -17 -13 5 -16 11 -17 1 -15 10 -7 14 -4 12 2 5 12 -6 26 4 9 16 3 -8 13 10 21 -5 16 -12 17
p	ChIJP__XXPv_2nER3PhmfM3DrEQ	-178127 -14313 -3 11 -7 13 6 33 -11 12 -36 11 -8 -15 11 -29 18 -28 10 -5
p	ChIJi34FvSf-2nERpSfMTHXZTHM	-178108 -14279 -23 23 -6 -33 7 -13 3 -11 18 -6 9 3 53 -3 0 6 -45 24 -13 4
p	ChIJicjjCkyyyHERvbgh5-MEZSY	-176155 -13209 -15 -12 -14 -17 -6 -19 7 -21 -17 -13 5 -16 11 -17 1 -15 10 -7 14 -4 12 2 5 12 -6 26 4 9 16 3 -8 13 10 21 -5 16 -12 17
`);

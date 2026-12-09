// 다녀온 곳 지도 경계 표(#126): 아메리칸 사모아(AS). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJyf1IkreEpnER3UuuLZ5z7vM	-170684 -14303 25 18 17 4 58 3 16 7 1 12 -9 6 -15 -12 -29 10 -41 3 -37 -9 -24 -28 -16 -3 -35 1 -16 -4 -42 -24 8 -8 27 -13 41 -27 6 -8 27 22 29 38;-169464 -14223 -42 1 -22 -4 -15 -11 8 -4 6 -8 3 -10 3 -12 10 -1 9 1 6 5 3 9 10 -5 9 0 8 3 8 9 13 -6 7 11 -4 14;-168162 -14533 2 12 -4 1 -9 -4;-169676 -14175 6 -13 10 -1 24 12 -11 5 -11 3 -10 0;-171073 -11053 -13 2 -1 -9 5 -6 9 4
p	ChIJqwNnTASdpnERYs53qhJn3eI	-170693 -14315 -8 3 -13 -2 -1 13 -7 12 -16 -3 -35 1 -16 -4 -42 -24 8 -8 27 -13 41 -27 6 -8 27 22
p	ChIJDRBuX1eFpnER0uOcM-bDOx4	-170684 -14303 25 18 17 4 58 3 16 7 1 12 -9 6 -15 -12 -29 10 -41 3 -37 -9 -24 -28 7 -12 1 -13 13 2 8 -3
p	ChIJ7Wop47x6p3ERVQQ8duY8pBU	-169464 -14223 -42 1 -22 -4 -15 -11 8 -4 6 -8 3 -10 3 -12 10 -1 9 1 6 5 3 9 10 -5 9 0 8 3 8 9 13 -6 7 11 -4 14;-169676 -14175 6 -13 10 -1 24 12 -11 5 -11 3 -10 0
p	ChIJh-KMm_4epnER87XRKgoEFLU	-168162 -14533 2 12 -4 1 -9 -4
p	ChIJ9fQ7jP4epnEREnYeHTRffe4	-171073 -11053 -13 2 -1 -9 5 -6 9 4
`);

// 다녀온 곳 지도 경계 표(#126): 안도라(AD). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJlfCemC71pRIRkn_qeNc-yQc	1657 42498 3 -1 2 -3 12 -3 12 0 11 3 10 9 4 25 11 21 18 13 25 1 -12 14 -24 5 -16 8 9 20 -114 8 -11 4 -54 27 -15 0 -30 -9 -31 1 -16 -39 -22 -7 -4 -6 -6 -10 -1 -9 8 -4 0 -4 -16 -21 -4 -12 23 2 18 -11 3 -16 -20 -10 -5 -2 -17 -5 28 -34 0 -12 12 -6 60 -6 9 1 11 4 7 6 4 6 5 4 29 3 34 3 33 10 10 27 4 4
p	ChIJMQoHTz5grxIRCdOGHvriZNY	1451 42602 9 -5 11 0 10 -2 5 -5 6 -12 9 -7 14 -3 18 -3 13 -2 10 0 2 12 7 9 10 8 13 3 11 3 0 9 -2 15 -54 27 -15 0 -30 -9 -31 1
p	ChIJTe6gnypirxIRz3zz-P1hYFk	1597 42622 2 -15 0 -9 -11 -3 -13 -3 -10 -8 -7 -9 -2 -12 15 1 34 0 23 4 21 2 20 0 14 5 3 -9 4 -13 11 -4 9 -4 7 -5 5 9 18 13 25 1 -12 14 -24 5 -16 8 9 20 -114 8
p	ChIJjxoc-DOIpRIRALGBPm6UAAQ	1711 42528 6 12 -7 5 -9 4 -11 4 -4 13 -3 9 -14 -5 -20 0 -21 -2 -23 -4 -34 0 -15 -1 0 -11 0 -14 13 1 7 -3 3 -9 14 -5 15 2 21 -2 12 -4 13 -8 3 -12 3 -1 2 -3 12 -3 12 0 11 3 10 9
p	ChIJvQhK7lX1pRIRc0IytKfQQ8s	1450 42504 10 6 13 5 14 3 16 7 15 7 14 2 12 4 12 0 0 14 0 11 -10 0 -13 2 -18 3 -14 3 -9 7 -6 12 -5 5 -10 2 -11 0 -9 5 -22 -7 -4 -6 -6 -10 -1 -9 8 -4 0 -4 -16 -21 -4 -12 23 2 18 -11
p	ChIJMx4tb17zpRIR3SfXBr8BPNg	1573 42453 -3 12 -2 11 7 9 -10 1 -17 -1 -18 -3 -14 4 -17 3 -6 4 -4 10 0 6 -2 9 -14 -3 -13 -5 -10 -6 -20 -10 -5 -2 -17 -5 28 -34 0 -12 12 -6 60 -6 9 1 11 4 7 6 4 6 5 4
p	ChIJb3Ux2dCLpRIRELGBPm6UAAQ	1657 42498 -3 12 -13 8 -12 4 -21 2 -15 -2 -14 5 -3 9 -7 3 -13 -1 -6 -8 -11 -8 -6 -5 -6 -9 -8 -10 -12 -5 -8 -4 17 -3 14 -4 18 3 17 1 10 -1 -7 -9 2 -11 3 -12 34 3 33 10 10 27 4 4
p	ChIJsVUTOTeLpRIRILCBPm6UAAQ	1487 42518 2 -9 0 -6 4 -10 6 -4 8 4 12 5 8 10 6 9 6 5 11 8 6 8 -12 0 -12 -4 -14 -2 -15 -7
`);

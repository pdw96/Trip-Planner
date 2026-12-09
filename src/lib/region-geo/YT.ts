// 다녀온 곳 지도 경계 표(#126): 마요트(YT). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJu43y3DMOCiIRSyr-lWcXMv8	45262 -12763 14 -42 7 0 5 17 3 14 -2 14 -6 17 -6 -4;45201 -12723 -17 5 -31 0 -14 3 -10 8 -18 21 -14 12 -2 2 -1 3 -3 2 -7 -1 6 5 3 1 4 1 -1 4 -1 3 -4 7 -49 -51 1 -16 2 -11 4 -9 8 -9 10 -7 11 -4 9 -6 4 -14 3 -29 5 -14 6 -9 0 -7 -7 0 -14 -6 29 -24 11 -12 8 -12 4 -17 -2 -13 -9 -4 -17 9 -18 21 -6 4 -11 -1 -8 -5 -2 -6 18 -9 9 -16 -2 -16 -18 -9 0 -6 15 1 9 -4 4 -10 -1 -14 10 4 6 -3 8 -5 11 -3 12 3 9 6 7 1 6 -10 7 4 5 4 4 5 4 7 -18 25 7 20 17 19 9 21 3 5 7 14 2 13 -18 11 -6 12 -1 12 9 5 24 34 4 18 0 14 -7 12
p	ChIJr8iv5RMVCiIRnTRTQj4n3i0	45262 -12763 14 -42 7 0 5 17 3 14 -2 14 -6 17 -6 -4;45201 -12723 -17 5 -31 0 -14 3 -10 8 -18 21 -14 12 -2 2 -1 3 -3 2 -7 -1 6 5 3 1 4 1 -1 4 -1 3 -4 7 -49 -51 1 -16 2 -11 4 -9 8 -9 10 -7 11 -4 9 -6 4 -14 3 -29 5 -14 6 -9 0 -7 -7 0 -14 -6 29 -24 11 -12 8 -12 4 -17 -2 -13 -9 -4 -17 9 -18 21 -6 4 -11 -1 -8 -5 -2 -6 18 -9 9 -16 -2 -16 -18 -9 0 -6 15 1 9 -4 4 -10 -1 -14 10 4 6 -3 8 -5 11 -3 12 3 9 6 7 1 6 -10 7 4 5 4 4 5 4 7 -18 25 7 20 17 19 9 21 3 5 7 14 2 13 -18 11 -6 12 -1 12 9 5 24 34 4 18 0 14 -7 12
`);

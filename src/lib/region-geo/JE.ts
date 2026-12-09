// 다녀온 곳 지도 경계 표(#126): 저지(JE). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJM3WSjKRSDEgRw2waCqMjnFE	-2083 49260 -15 0 -6 -2 -7 -5 -11 5 -22 4 -8 5 -11 -7 -9 -4 -11 -2 -13 -1 -19 7 -14 3 -12 -3 -1 -12 9 -19 7 -23 -8 -21 11 0 20 5 3 2 10 -3 13 -9 8 -2 8 13 8 9 8 6 7 0 9 -3 9 -4 23 -15 17 -5 31 -1 9 -2 9 -5 6 0 3 10 0 11 1 9 4 6 9 5 -4 3 -5 6 -5 4 1 10 -47 16
p	ChIJJwLwmSStDUgRvtXplznKlFw	-2083 49260 -15 0 -6 -2 -7 -5 -11 5 -22 4 -8 5 -11 -7 -9 -4 -11 -2 -13 -1 -19 7 -14 3 -12 -3 -1 -12 9 -19 7 -23 -8 -21 11 0 20 5 3 2 10 -3 13 -9 8 -2 8 13 8 9 8 6 7 0 9 -3 9 -4 23 -15 17 -5 31 -1 9 -2 9 -5 6 0 3 10 0 11 1 9 4 6 9 5 -4 3 -5 6 -5 4 1 10 -47 16
`);

// 다녀온 곳 지도 경계 표(#126): 투발루(TV). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJTaCxWbmcwW8RLhIHB2hUZ48	179191 -8542 19 12 8 9 -2 10 -9 13 -1 24 -7 13 -1 -21 0 -16 4 -12 2 -9 -4 -11;178381 -8070 10 43 -8 -12 -8 -17 -2 -13;177153 -7197 0 2 -3 7 0 -2 2 -5;176314 -6302 8 7 1 6 -4 0;177344 -6121 12 2 1 4 -8 4 -12 3 3 -7;176135 -5693 13 -14 -8 20 -10 9 -5 -1;179907 -9399 -6 11 -2 1 5 -13 2 -19;179868 -9343 -1 -1 5 -6 5 -13 1 2 -5 14;178683 -7491 8 -8 3 5 -1 10 -2 9 -3 1 -23 20 3 -10
`);

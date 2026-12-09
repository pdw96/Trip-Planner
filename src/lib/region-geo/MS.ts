// 다녀온 곳 지도 경계 표(#126): 몬트세라트(MS). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJnTbH4VOrE4wRorEFiIPqDx4	-62151 16720 -1 5 4 12 1 7 -9 16 -14 17 -9 18 4 18 -8 0 -6 1 -13 5 -17 -43 -6 -28 -5 -20 11 -39 51 -14 10 2 8 5 6 6 3 8 0 6 -3 7 -4 7
p	ChIJSULxKDBTEowRe7ssNku4DDU	-62225 16748 23 -3 13 -6 5 16 7 13 7 9 -9 18 4 18 -8 0 -6 1 -13 5 -17 -43
p	ChIJQdTiW0KsE4wRt1lzH3gMCF4	-62151 16720 -18 3 -10 6 -10 10 -13 6 -23 3 -5 -20 11 -39 51 -14 10 2 8 5 6 6 3 8 0 6 -3 7 -4 7
p	ChIJfQ9ifKOsE4wRSOcaNg-gAHY	-62170 16777 -7 -9 -7 -13 -5 -16 10 -10 10 -6 18 -3 -1 5 4 12 1 7 -9 16
`);

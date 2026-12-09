// 다녀온 곳 지도 경계 표(#126): 쿡 제도(CK). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ3d57ue-KVHER2LQIiA6lTAI	-157935 -21878 -9 -2 -11 -9 -9 -11 -5 -12 16 -20 11 -5 14 -2 29 5 12 8 -3 11 -20 23 -11 10;-157708 -19767 -8 -6 -22 -24 -4 -8 2 -13 13 -14 5 -10 0 -14 14 15 1 25 -3 28;-157941 -8981 0 6 -62 28 -5 -6 11 -12 18 -11 17 -5;-159798 -21186 -25 -3 -8 -7 -2 -12 -6 -18 -7 -8 13 -11 40 3 19 -9 31 -3 5 8 2 9 0 20 -7 15 -15 10 -20 5;-157313 -20155 -11 13 -15 5 -10 -6 0 -18 9 -15 11 -3 11 7;-158078 -19994 -19 12 -23 9 -15 -3 5 -25 15 -15 18 -4 15 7;-158268 -19833 -8 10 -5 1;-158288 -19811 -8 -4 2 -2;-158925 -19269 -13 12 -3 10 -5 5 -10 -3 6 -9 13 -10;-165825 -10882 3 -7 8 0 2 9;-160986 -10382 48 -41 -42 42;-161088 -10035 1 -10 11 9;-159785 -18831 -13 -16 -4 -19 1 -12 7 -9 11 -1 7 10 -3 25 9 19 -3 5
`);

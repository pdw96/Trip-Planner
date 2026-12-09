// 다녀온 곳 지도 경계 표(#126): 리히텐슈타인(LI). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJ_S9HHUQxm0cRibFa3Ta16mA	9547 47243 -13 8 -4 3 -9 9 -16 -19 -18 -34 -2 -34 8 -16 10 -15 9 -16 0 -21 -9 -13 -15 -11 -12 -11 1 -9 23 -5 61 -7 20 5 15 13 9 8 4 3 7 26 -10 25 -24 23 -30 12 0 9 10 15 1 7 -9 14 -9 8 -5 9 3 6
p	ChIJ9ZI-YGk0m0cR1__Yjvi0OdY	9581 47057 7 6 -4 12 -1 12 -15 1 4 -5 -1 -7 -10 0 -7 7 7 6 -4 7 -9 1 -11 6 -3 12 -1 10 -6 6 -15 -2 0 -21 -9 -13 9 -7 10 -1 1 -9 6 -7 3 -9 1 -6 28 -4
p	ChIJ0wXIFB00m0cReEKXX8l4-ks	9552 47176 -11 1 -11 9 1 9 -14 -4 -17 1 -14 5 -1 -21 8 -16 3 -4 12 -3 -3 16 8 -2 5 -6 7 4 13 -3 10 -1 4 6;9605 47078 -4 4 -3 9 -15 -4 1 -12 4 -12 8 7;9610 47122 -11 -1 -9 10 -9 8 -8 5 -10 4 -2 -11 9 -4 4 -9 2 -16 10 2 6 1 8 0 14 0
p	ChIJnUiXNI41m0cRb6pohi5WbVw	9616 47107 -2 4 -14 0 -8 0 6 -12 0 -8 3 -9 4 -4 4 3;9561 47089 7 -1 1 10 -1 9 8 1 -2 16 -4 9 -9 4 2 11 -7 6 -8 7 -2 -9 -4 -6 -10 0 -4 -3 -1 -12 6 -6 1 -10 3 -12 11 -6 9 -1
p	ChIJf_DnX2k0m0cRo6ElVKkD1sk	9582 47155 -15 6 -4 -13 10 -4 8 -5 9 -8 9 -10 11 1 -4 10;9500 47059 33 -3 -1 6 -3 9 -6 7 -1 9 -10 1 -9 7 -15 -11 -12 -11 1 -9;9568 47088 -7 1 -7 -6 7 -7 10 0 1 7
p	ChIJC1D0OtMwm0cRBgwxN6LMHOc	9562 47191 -10 6 -12 3 -9 -5 -1 -9 11 -9 11 -1;9548 47161 8 -7 7 -6 4 13 -15 6
p	ChIJg4BjppAwm0cRZxeKxXN91mc	9554 47212 -12 -1 -17 6 -5 8 -7 0 -5 -10 1 -10 10 -5 12 -5 9 5 12 -3 10 -6 1 7
p	ChIJqZDc5AU6m0cRjJTsW2oq7eg	9543 47235 -13 -3 -10 -7 5 -8 17 -6 12 1 -9 8 -5 9
p	ChIJlecIV1Q6m0cRM2Lszix6Lkk	9547 47243 -13 8 -5 -6 -3 -7 -7 -7 1 -6 10 7 13 3
p	ChIJ4Q6dbB00m0cRlZepN2MsT8I	9512 47129 15 2 1 12 4 3 10 0 4 6 2 9 -10 1 -13 3 -7 -4 -5 6 -8 2 3 -16 -12 3 7 -11;9583 47087 15 4 0 8 -6 12 -6 -1 -10 -2 -8 -1 1 -9 -1 -10
p	ChIJIz4gG4I6m0cRxCryqjJ7Sgc	9531 47195 -12 5 -10 5 -1 10 5 10 -9 2 -7 2 -10 -19 -1 -13 14 -5 17 -1
`);

// 다녀온 곳 지도 경계 표(#126): 세인트루시아(LC). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJHaMt8WVgQIwR9Z056MSGdG4	-60883 13981 -4 29 -3 42 -3 13 -8 8 -11 6 -7 9 5 18 -19 6 -15 -10 -24 -34 -4 -7 -4 -17 -2 -7 -5 -4 -10 -6 -5 -4 -25 -36 -9 -22 -23 -34 -6 -14 -2 -8 -9 -19 -3 -10 1 -10 2 -7 3 -5 2 -6 1 -20 -1 -10 -7 -16 4 -7 6 -7 3 -5 17 -20 29 -11 46 -17 18 -24 5 0 3 1 6 6 9 38 5 10 4 3 13 3 3 1 2 7 13 49 -3 44 5 31 7 46
p	ChIJITxCH4VCQIwRbC1mPp2O7-s	-60980 14044 14 -10 8 -12 22 -4 3 19 5 16 13 11 14 9 -11 6 -7 9 5 18 -19 6 -15 -10 -24 -34 -4 -7
p	ChIJUVHQeA5nQIwR349JF7wN4ZI	-61027 13987 18 -5 17 -4 8 -13 2 -20 1 -21 0 -31 9 -10 11 -4 0 21 4 28 10 26 6 25 4 30 1 9 -22 4 -8 12 -14 10 -2 -7 -5 -4 -10 -6 -5 -4
p	ChIJF5G9S79hQIwRW6GoHBYM4iE	-61067 13909 11 0 15 -4 17 -11 13 -23 20 -5 8 8 2 19 0 31 -1 21 -2 20 -8 13 -17 4 -18 5 -9 -22 -23 -34 -6 -14
p	ChIJs4DJb4GJQIwR1MULc7CAVys	-61068 13792 18 14 24 12 34 12 10 6 7 3 11 6 3 24 0 10 -11 4 -9 10 -2 -19 -8 -8 -20 5 -13 23 -17 11 -15 4 -11 0 -9 -19 -3 -10 1 -10 2 -7 3 -5 2 -6 1 -20 -1 -10 -7 -16 4 -7
p	ChIJTd4HCRCMQIwR-e4McpRpseU	-61019 13756 7 15 11 21 12 27 3 9 5 3 -1 5 -10 -6 -34 -12 -24 -12 -18 -14 3 -5 17 -20
p	ChIJS55N11iMQIwRBUaMvEvNaS8	-60973 13739 6 -8 5 11 -1 13 -1 21 -6 15 -7 22 -3 13 -1 5 -5 -3 -3 -9 -12 -27 -11 -21 -7 -15
p	ChIJSwQTbrbyQIwReq7s0bQ1uss	-60923 13773 5 1 -11 15 -13 14 -20 21 -13 15 -7 -3 1 -5 1 -5 3 -13 7 -22 6 -15 1 -21 1 -13 -5 -11 12 -16 5 0 3 1 6 6 9 38 5 10
p	ChIJDVajKfL0QIwR4Wrrse1-Qms	-60892 13833 -23 0 -28 7 -21 5 -11 -6 13 -15 20 -21 13 -14 11 -15 8 2 3 1 2 7
p	ChIJMZI-_231QIwRztVkUXNCygc	-60890 13908 -17 -3 -15 -7 -17 6 -22 -4 0 -21 0 -10 -3 -24 21 -5 28 -7 23 0 -3 44
p	ChIJn6N4tONeQIwRW7qTezA2UCA	-60883 13981 -19 2 -18 -1 -21 -3 -6 -25 -10 -26 -4 -28 22 4 17 -6 15 7 17 3 7 46
p	ChIJhykkpQJdQIwR-HQ9ReSxn1Q	-60901 14073 -14 -9 -13 -11 -5 -16 -3 -19 -1 -9 -4 -30 21 3 18 1 19 -2 -4 29 -3 42 -3 13
`);

// 다녀온 곳 지도 경계 표(#126): 세인트키츠 네비스(KN). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJDXKKxm4ZEowR6IYdmsaa6d4	-62599 17203 -14 -14 -6 -6 -7 -42 14 -37 46 -3 18 4 4 4 6 12 1 9 0 8 0 15 -1 9 -8 22 -14 13 -18 6;-62713 17292 10 -3 13 -14 20 -12 10 -38 13 -8 22 8 0 17 -12 16 -13 8 -17 8 -11 18 -3 7 -14 34 -9 9 -16 17 -31 17 -18 11 -51 29 -2 -6 -5 -3 -12 -5 -5 -1 -3 -1 -2 -2 -4 -3 -8 -33 29 -32 43 -25 17 -7 15 -6 13 -1
p	ChIJ_XbZ-Rg9EowR7qrAnTRthOI	-62622 17128 14 1 16 4 13 12 -18 -7 -29 3
p	ChIJNec5RPo8EowR18Yz686CHfc	-62566 17101 -13 44 -13 -12 -16 -4 -14 -1 10 -24
p	ChIJ6znZCcw9EowRuJsFiiGC3t4	-62537 17138 -12 7 -13 5 -17 -5 13 -44 18 4 4 4 6 12 1 9
p	ChIJgYjsWiMWEowRFuf6nh6e82c	-62599 17203 -14 -14 18 -12 16 -32 17 5 13 -5 12 -7 0 15 -1 9 -8 22 -14 13 -18 6
p	ChIJmTpPAWY9EowRW4bXc7mMf_w	-62626 17141 29 -3 18 7 -16 32 -18 12 -6 -6
p	ChIJf4pl_gv4EYwR7rJSKiCQa1w	-62853 17395 -4 -15 12 -3 4 5 6 -2 -1 -7 28 -6 0 6 -7 1 -3 6 -1 12 0 10 -3 8 -5 -3 -12 -5 -5 -1 -3 -1 -2 -2
p	ChIJrwm-5u_3EYwRmQ21jyqdTAU	-62832 17330 8 11 5 12 4 0 7 14 -28 6 1 7 -6 2 -4 -5 -12 3 -4 -18
p	ChIJ7chU1QwdEowRmJUNc2fI7F8	-62772 17298 3 7 3 9 8 3 4 14 -25 5 -1 6 -8 8 -20 17 -7 -14 -4 0 -5 -12 -8 -11 43 -25
p	ChIJwYyxFYcZEowReEZ5ah9n3LI	-62713 17292 10 -3 13 -14 20 -12 10 -38 13 -8 22 8 0 17 -12 16 -13 8 -17 8 -11 18 -3 7 -9 0 -9 7 -11 5 -13 3 -5 7 -6 -2 -4 11 -7 1 -9 0 -4 -14 -8 -3 -3 -9 -3 -7 15 -6 13 -1
p	ChIJ2astHJ4bEowRjjQwGzSqdJU	-62704 17342 -8 -4 -10 0 -10 1 -6 -9 4 -11 6 2 5 -7 13 -3 11 -5 9 -7 9 0 -14 34
p	ChIJbZjiN6ccEowRdo-i10LjOUM	-62720 17359 -11 6 -7 -4 -3 -7 -5 -10 1 -13 7 -1 6 9 10 -1 10 0 8 4
p	ChIJwRsFjzIDEowRwQL3uhGtrH4	-62769 17387 -7 -13 1 -7 -13 -17 8 -8 1 -6 25 -5 9 0 -1 13 5 10 3 7 7 4 -20 11
p	ChIJoZPS8MQCEowRBZ1VlzSSprQ	-62822 17410 3 -8 0 -10 1 -12 3 -6 7 -1 0 -6 20 -17 13 17 -1 7 7 13 -51 29
`);

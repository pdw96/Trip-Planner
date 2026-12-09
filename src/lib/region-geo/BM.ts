// 다녀온 곳 지도 경계 표(#126): 버뮤다(BM). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJpbBohp4TLYoRvLiZLMf93zw	-64708 32352 17 12 6 -7 4 5 14 -3 7 -6 4 -3 1 9 7 9 -28 21 -21 -15 -16 -10 -9 -11 -14 -9 -6 -11 3 -4 4 -1 2 6 8 5 12 4 8 -7 -9 -7 -5 -5 -12 -1 -5 0 -4 1 -7 -6 -1 -1 -3 -3 -11 -3 -18 -8 -31 5 -3 -4 9 -11 10 -3 16 1 -2 -3 -16 -9 -6 -3 -17 -9 -9 0 -4 -7 -14 -5 -11 0 -6 7 1 7 14 -1 0 3 -18 2 -5 3 2 4 3 11 9 7 -6 5 -5 6 -3 -6 -8 2 5 -9 -3 -10 1 -7 -9 4 3 -11 3 -6 4 -8 15 -9 12 -1 15 0 19 6 6 2 21 9 5 2 19 16 9 10 14 7 3 2 21 14 10 5 9 5 20 9 -17 5 -10 3;-64808 32286 -4 4 -3 -1 -6 -2 -8 2 -4 -2 3 -5 10 -1 9 1 8 -1 3 2
p	ChIJ03bv3NUSLYoR9Yu5SyNYAnU	-64708 32352 -14 1 -14 -9 -6 -11 3 -4 4 -1 2 6 8 5 12 4 8 -7 10 4 -10 3;-64698 32326 -7 10 -9 -7 7 -8;-64740 32324 -3 -2 3 -5 9 6 -5 0
p	ChIJ-fK49EcTLYoRmOW8tIZribM	-64707 32321 -7 8 -5 -5 -12 -1 -9 -6 -3 5 -4 -4 -1 -1 10 -15 21 14
p	ChIJm8Gqjn4TLYoRv9phzlvzY7w	-64738 32302 -10 15 -3 -3 -11 -3 -18 -8 1 -12 12 5 6 -10 6 7 14 7
p	ChIJH1lPtg8ULYoRqF2OkGTZfRc	-64779 32291 -1 12 -31 5 -3 -4 9 -11 10 -3
p	ChIJ2zDDAWgULYoRWmTSeMhkaO0	-64764 32283 3 3 -6 10 -12 -5 -2 -3 -16 -9 9 -14 5 2;-64808 32286 -3 -4 8 -1 3 2
p	ChIJKZ7UHNUVLYoRR1w9amti0oA	-64788 32265 -9 14 -6 -3 -17 -9 -9 0 -4 -7 12 2 6 -8 6 2;-64811 32282 3 4 -4 4 -3 -1 -6 -2 -8 2 -4 -2 3 -5 10 -1
p	ChIJZfCn-kgWLYoRYuJyveI95LM	-64815 32254 -6 8 -12 -2 -14 -5 -11 0 -6 7 1 7 -17 -3 4 -8 15 -9 12 -1 15 0
p	ChIJ0yn6vB8XLYoRxrXT3BGNmsg	-64880 32266 17 3 14 -1 0 3 -18 2 -5 3 2 4 3 11 9 7 -6 5 -5 6 -3 -6 -8 2 5 -9 -3 -10 1 -7 -9 4 3 -11
p	ChIJkwJhFWVtLYoRoaAYd0J2n0Q	-64695 32340 -10 -4 7 -10 20 9;-64722 32353 14 -1 17 12 6 -7 4 5 14 -3 7 -6 4 -3 1 9 7 9 -28 21 -21 -15 -16 -10;-64677 32370 -4 6 9 5 4 -7
`);

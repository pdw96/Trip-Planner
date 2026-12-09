// 다녀온 곳 지도 경계 표(#126): 바베이도스(BB). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJoxoyrvvxQ4wRKzb0jLNR7A4	-59476 13086 20 14 26 26 3 34 -12 15 -18 8 -20 6 -15 9 -26 20 -19 13 -9 13 -4 5 -19 41 -4 8 -3 6 -5 11 -13 20 -19 10 -18 -7 -14 -14 -7 -13 -2 -16 3 -50 0 -6 5 -79 13 -44 11 -22 14 -9 8 -1 13 -1 23 -5 18 -10 10 -17 7 4 6 1 6 0 8 1 21 22
p	ChIJYwBXM4TtQ4wR1IuKkNf_ExE	-59546 13244 -2 -1 -13 -6 -3 0 -1 0 -1 1 -1 0 -1 0 -3 -5 -10 -23 14 -9 2 -1 2 -3 9 -17 13 2 1 1 1 15 0 3 2 1 17 15 2 1 -19 13
p	ChIJiyAABojuQ4wRPtO8oSRuIOI	-59569 13290 -2 -1 -5 0 -2 0 -2 -1 -1 0 -2 1 -1 -1 -2 -1 -5 -4 -2 -1 -1 0 -1 0 -2 0 -2 0 -1 0 -2 1 -1 0 -1 -5 -1 -2 -1 -34 5 -26 12 1 3 -1 5 -6 10 23 3 5 1 0 1 0 1 -1 1 0 3 0 13 6 2 1 -4 5
p	ChIJfRSVWJDvQ4wRvh06q3XxpTc	-59651 13239 7 -2 16 8 22 -3 1 34 1 2 1 5 1 0 2 -1 1 0 2 0 2 0 1 0 1 0 2 1 5 4 2 1 1 1 2 -1 1 0 2 1 2 0 5 0 2 1 -4 8 -3 6 -1 0 -53 -17 -19 -12 -4 -1 2 -29
p	ChIJixBvftzoQ4wRJ7hcgAz1WpU	-59654 13295 1 -21 4 1 19 12 53 17 1 0 -5 11 -13 20 -19 10 -18 -7 -14 -14 -7 -13
p	ChIJ1WdXeDnwQ4wRyEkl3wq7hq0	-59646 13160 5 -18 3 0 5 -5 2 0 2 1 5 2 1 1 1 1 11 8 -6 25 -7 7 -1 1 0 1 1 1 0 1 1 0 1 2 2 3 2 12 1 1 4 2 1 1 2 1 1 0 1 0 2 1 5 7 -5 26 -22 3 -16 -8 -7 2
p	ChIJ-b7LpwL3Q4wRkoPpRyia_pY	-59600 13084 31 16 0 2 -1 6 -17 53 -7 -7 -1 -1 -16 -3 -11 -8 -1 -1 -1 -1 -5 -2 -2 -1 -2 0 -5 5 -3 0 8 -26 11 -22 14 -9
p	ChIJ2cyW6Qz1Q4wR-uU29mLap2U	-59476 13086 -5 7 -2 1 -6 3 -2 0 -1 1 -1 3 -6 10 0 1 -2 10 -1 3 -2 2 -9 2 -57 -21 1 -6 0 -2 -31 -16 13 -1 23 -5 18 -10 10 -17 7 4 6 1 6 0 8 1 21 22
p	ChIJHZnLvc6MQ4wR3Q9u_mIQt6o	-59457 13183 -11 4 -1 -3 -11 -13 -1 -1 -7 -4 -7 -3 -14 -17 -4 -17 9 -2 2 -2 1 -3 2 -10 0 -1 6 -10 1 -3 1 -1 2 0 6 -3 2 -1 5 -7 20 14 26 26 3 34 -12 15
p	ChIJ1arzx5PyQ4wRLGuIEAVTOME	-59518 13218 -2 -1 -17 -15 -2 -1 0 -3 -1 -15 21 -19 2 -3 8 -15 14 17 7 3 7 4 1 1 11 13 1 3 -9 2 -15 9
p	ChIJr4g6f8HzQ4wRdXFEYOrwlDY	-59554 13180 -8 -8 -2 -2 -23 -9 17 -53 57 21 4 17 -8 15 -2 3 -21 19 -1 -1
p	ChIJ8c8BRr7xQ4wRpQEY7KnHj88	-59581 13210 -5 6 -3 1 -12 -1 -5 -7 -2 -1 -1 0 -1 0 -2 -1 -1 -1 -4 -2 -1 -1 -2 -12 -2 -3 -1 -2 -1 0 0 -1 -1 -1 0 -1 1 -1 7 -7 6 -25 16 3 1 1 7 7 23 9 2 2 8 8 -9 17 -2 3 -2 1
`);

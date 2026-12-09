// 다녀온 곳 지도 경계 표(#126): 나우루(NR). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJTVvkHR8cfW8RgQrUxfSd2Vk	166958 -518 -2 20 -17 8 -26 -10 -6 -25 9 -23 17 -3 6 -1 12 13 2 6
p	ChIJL9I4GKIefW8RNRclmqLYhyo	166912 -537 4 -11 2 8 2 1 -2 4 -2 6 1 5 -10 -1
p	ChIJJaqNuyocfW8RdiJ3qsF5qls	166933 -551 -8 17 -5 -5 -2 -1 -2 -8
p	ChIJNQ_bxDQcfW8RNcVeUmWm9RA	166953 -533 -8 1 -10 2 -10 -4 8 -17 6 -1 12 13
p	ChIJtfVZEnAcfW8Rvei5c-qP-lI	166958 -518 -1 7 -10 2 -8 5 -1 -10 -1 -8 -1 -3 -1 -5 10 -2 8 -1
p	ChIJfxc2TCIcfW8R1xotKc-cwB8	166920 -539 5 5 10 4 1 5 -8 2 -8 2 -3 -3 -1 -5 2 -6
`);

// 다녀온 곳 지도 경계 표(#126): 세이셸(SC). 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다. 만든 날짜: 2026-12-09.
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
u	ChIJO62-cP0hXCIR99pJ06DQ0zI	46510 -9720 -31 -20 22 -7;47507 -9713 9 13 -9 2;53334 -5420 7 -16 1 6;55660 -3791 -8 -10 7 -11 7 0;46495 -9358 -42 -4 -57 -36 -76 -26 -46 -2 -44 12 4 -38 66 3 81 24 74 -1 70 45;46284 -9351 95 -6 48 19 -112 12;56247 -7193 36 61 -24 -8;55375 -4633 74 -45 29 -28 14 -30 1 -41 33 7 2 33 -6 29 7 28 -15 14 -16 11 -22 15 -12 15 -7 -1 2 8 5 47 -30 -9 -2 -12 -14 -19 -11 -5 -19 -4;55260 -4500 0 37 -35 18 3 -42;55677 -4296 15 -30 41 -26 35 2 -14 29 -50 31 -21 -4;52742 -6994 0 -8 5 -3;55383 -5854 -3 -11 2 0;55363 -4659 2 -7 9 0;55399 -4669 -1 -4 6 -7 3 5;55502 -4629 -8 1 -2 -6 7 -4;55504 -4621 1 -5 6 -4 1 5;55498 -4601 1 -13 10 5;55712 -4280 9 -8 11 5 -17 6;55663 -4328 -3 -7 6 1;55647 -4347 -3 -2 4 -4 3 0;55667 -4210 -7 0 -1 -3 13 -2;55832 -4337 -9 -23 11 -21 23 16;55869 -4317 -2 -6 12 -15 4 9;55866 -4283 0 -6 5 -1 -1 6;55920 -4334 -2 -6 5 -10 2 13;55940 -4579 -1 -13 11 1
p	ChIJ2UbTZZyZ3yIRTI10zPcRfak	55660 -3791 -8 -10 7 -11 7 0;55260 -4500 0 37 -35 18 3 -42;55832 -4337 -9 -23 11 -21 23 16;55869 -4317 -2 -6 12 -15 4 9;55866 -4283 0 -6 5 -1 -1 6;55920 -4334 -2 -6 5 -10 2 13;55940 -4579 -1 -13 11 1
p	ChIJK8Y-CqAq4CIRGGhF6MEVyw4	55492 -4736 13 -3 3 19 -8 40 -5 2 -17 -28
p	ChIJfftPCWPV4SIRdeGv6j5iWH8	55493 -4777 17 6 -5 32 -13 3
p	ChIJazdGFBUqHiMRH7jRZTpLtjc	55526 -4770 -16 -1 -17 -6
p	ChIJB1EfJr8qHiMRNNO8r43v-_M	55528 -4737 -20 17 -3 -19 5 -32 16 1
p	ChIJL_2HwWrVHyMRmjIgIS0dDv0	55522 -4708 4 19 -22 8 -4 1 8 -40 20 -17
p	ChIJVdUz377VHyMRaQTzX3rsVb4	55514 -4666 -10 -15 22 -8 3 9
p	ChIJF9b-ivXVHyMRYqqV95MvhZ8	55498 -4655 -23 7 2 -17 18 -13 5 -2 4 -1 10 15
p	ChIJL974r_Qp4CIR6d5TZTt5ss4	55475 -4648 1 8 -4 5 -8 -12 -5 -11 18 -7
p	ChIJ8VUj1Y4p4CIR5H8lKE8c0pE	55502 -4629 -8 1 -2 -6 7 -4;55504 -4621 1 -5 6 -4 1 5;55498 -4601 1 -13 10 5;55472 -4635 -8 10 -3 -1 3 -21
p	ChIJ3XcyhufXHyMRWxOhgtwLgx8	55459 -4618 -12 -3 -12 -9 24 -28 5 11 -3 21 -4 0
p	ChIJ032_BWMo4CIRzDnyz495lnQ	55464 -4571 -23 -16 0 -18 6 -16 12 3
p	ChIJqYh5sy0m4CIRStCjqAl_8nA	55434 -4580 -1 -7 8 0 23 16
p	ChIJD_W9h-8o4CIREyl_m3CozII	55418 -4611 -4 -2 18 -11 3 -6 12 9 -8 6 2 10 0 18 -8 0 -1 -5
p	ChIJsRR4GDIp4CIRGaEvbTKS-JE	55388 -4620 -8 -7 52 3 -18 11 -7 -3
p	ChIJWSzgNTEs4CIRte6CT2C2ILI	55449 -4678 10 20 -24 28 -3 6 -52 -3 -5 -6;55363 -4659 2 -7 9 0;55399 -4669 -1 -4 6 -7 3 5
p	ChIJG9P6UxDxHyMRyACC92CM4n8	55683 -4294 85 -56 -14 29 -50 31;55712 -4280 9 -8 11 5 -17 6
p	ChIJATt9Wf8o4CIRJeESNueoijM	55441 -4605 -2 -10 8 -6
p	ChIJQZADYVDlHyMRmKGdHd1Nj_s	55478 -4706 17 28 -18 13 -18 7 -10 -20
p	ChIJB9SDuzruHyMRrmKGn4RWOW4	55677 -4296 15 -30 41 -26 35 2 -85 56;55663 -4328 -3 -7 6 1;55647 -4347 -3 -2 4 -4 3 0;55667 -4210 -7 0 -1 -3 13 -2
`);

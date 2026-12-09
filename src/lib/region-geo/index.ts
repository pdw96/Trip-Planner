// 다녀온 곳 지도 경계 표(#126): 나라 코드 → 그 나라 경계 파일. 생성물이니 손으로 고치지 말고 아래 명령으로 다시 만든다.
// 만든 날짜: 2026-12-09.
// 열쇠는 지역 표(src/lib/region-table.ts)의 Google 지역 Place ID. Google 의 경계·이름·좌표는 쓰지 않았다. 경계 출처:
// - 나라: Natural Earth admin-0 countries 한국 관점 판(ne_10m_admin_0_countries_kor, nvkelso/natural-earth-vector, 2026-12-09 받음), 퍼블릭 도메인.
// - 해외 광역 지역: Natural Earth admin-1 states/provinces(ne_10m, 같은 곳·같은 날 받음), 퍼블릭 도메인.
// - 한국 시도·시군: 통계청 SGIS 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor ver20261001(2026-12-09 받음), CC BY 4.0.
// 다시 만들기: NODE_USE_ENV_PROXY=1 node scripts/region-geo/build.mjs --ne0 <ne_10m_admin_0_countries_kor.geojson> \
//   --ne1 <ne_10m_admin_1_states_provinces.geojson> --hjd <HangJeongDong_ver20261001.geojson> --cache <캐시 폴더> \
//   --review <검토 목록 파일> --out src/lib/region-geo (자세한 것은 그 파일 머리 주석)

/**
 * 고리 하나: [경도, 위도, 경도, 위도, …], 소수 3자리. 닫는 점(첫 점 반복)은 없다.
 * 한 지역의 고리 목록에는 바깥 고리와 구멍 고리가 섞여 있다: fill-rule="evenodd" 로 그린다.
 * 날짜변경선에서 나뉜 나라(러시아·피지·미국 등)는 작은 쪽 고리를 ±360 옮겨 두었다(경도가 ±180 을 넘을 수 있다).
 */
export type Ring = readonly number[];
/**
 * units: 큰 단위(해외는 나라, 한국은 도·광역시) ID → 고리들.
 * parts: 작은 단위(해외는 광역 지역, 한국은 도 아래 시·군. 광역시 아래 군은 없다) ID → 고리들.
 */
export type RegionGeo = {
  units: Readonly<Record<string, readonly Ring[]>>;
  parts: Readonly<Record<string, readonly Ring[]>>;
};

/**
 * 나라 파일의 글자를 읽는다. 한 줄 = 종류(u·p), 지역 ID, 고리들(";" 로 나눔)을 탭으로 나눈 것.
 * 고리 = 천분의 1도 정수를 " " 로 나눈 것. 첫 점은 그대로, 둘째 점부터는 앞 점과의 차.
 * 같은 ID 가 다시 나오면 고리를 이어 붙인다.
 */
export function parseGeo(text: string): RegionGeo {
  const units: Record<string, Ring[]> = {};
  const parts: Record<string, Ring[]> = {};
  for (const line of text.trim().split("\n")) {
    const [kind, id, body] = line.split("\t");
    if ((kind !== "u" && kind !== "p") || !id || !body) {
      throw new Error(`경계 표 줄이 틀림: ${line.slice(0, 40)}`);
    }
    const rings = body.split(";").map((s) => {
      const nums = s.split(" ");
      const ring: number[] = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i < nums.length; i += 2) {
        x += Number(nums[i]);
        y += Number(nums[i + 1]);
        ring.push(x / 1000, y / 1000);
      }
      return ring;
    });
    const target = kind === "u" ? units : parts;
    target[id] = [...(target[id] ?? []), ...rings];
  }
  return { units, parts };
}

export const GEO_LOADERS: Readonly<
  Record<string, () => Promise<{ GEO: RegionGeo }>>
> = {
  AD: () => import("./AD.ts"),
  AE: () => import("./AE.ts"),
  AF: () => import("./AF.ts"),
  AG: () => import("./AG.ts"),
  AI: () => import("./AI.ts"),
  AL: () => import("./AL.ts"),
  AM: () => import("./AM.ts"),
  AO: () => import("./AO.ts"),
  AQ: () => import("./AQ.ts"),
  AR: () => import("./AR.ts"),
  AS: () => import("./AS.ts"),
  AT: () => import("./AT.ts"),
  AU: () => import("./AU.ts"),
  AW: () => import("./AW.ts"),
  AX: () => import("./AX.ts"),
  AZ: () => import("./AZ.ts"),
  BA: () => import("./BA.ts"),
  BB: () => import("./BB.ts"),
  BD: () => import("./BD.ts"),
  BE: () => import("./BE.ts"),
  BF: () => import("./BF.ts"),
  BG: () => import("./BG.ts"),
  BH: () => import("./BH.ts"),
  BI: () => import("./BI.ts"),
  BJ: () => import("./BJ.ts"),
  BL: () => import("./BL.ts"),
  BM: () => import("./BM.ts"),
  BN: () => import("./BN.ts"),
  BO: () => import("./BO.ts"),
  BQ: () => import("./BQ.ts"),
  BR: () => import("./BR.ts"),
  BS: () => import("./BS.ts"),
  BT: () => import("./BT.ts"),
  BW: () => import("./BW.ts"),
  BY: () => import("./BY.ts"),
  BZ: () => import("./BZ.ts"),
  CA: () => import("./CA.ts"),
  CD: () => import("./CD.ts"),
  CF: () => import("./CF.ts"),
  CG: () => import("./CG.ts"),
  CH: () => import("./CH.ts"),
  CI: () => import("./CI.ts"),
  CK: () => import("./CK.ts"),
  CL: () => import("./CL.ts"),
  CM: () => import("./CM.ts"),
  CN: () => import("./CN.ts"),
  CO: () => import("./CO.ts"),
  CR: () => import("./CR.ts"),
  CU: () => import("./CU.ts"),
  CV: () => import("./CV.ts"),
  CW: () => import("./CW.ts"),
  CY: () => import("./CY.ts"),
  CZ: () => import("./CZ.ts"),
  DE: () => import("./DE.ts"),
  DJ: () => import("./DJ.ts"),
  DK: () => import("./DK.ts"),
  DM: () => import("./DM.ts"),
  DO: () => import("./DO.ts"),
  DZ: () => import("./DZ.ts"),
  EC: () => import("./EC.ts"),
  EE: () => import("./EE.ts"),
  EG: () => import("./EG.ts"),
  EH: () => import("./EH.ts"),
  ER: () => import("./ER.ts"),
  ES: () => import("./ES.ts"),
  ET: () => import("./ET.ts"),
  FI: () => import("./FI.ts"),
  FJ: () => import("./FJ.ts"),
  FK: () => import("./FK.ts"),
  FM: () => import("./FM.ts"),
  FO: () => import("./FO.ts"),
  FR: () => import("./FR.ts"),
  GA: () => import("./GA.ts"),
  GB: () => import("./GB.ts"),
  GD: () => import("./GD.ts"),
  GE: () => import("./GE.ts"),
  GF: () => import("./GF.ts"),
  GG: () => import("./GG.ts"),
  GH: () => import("./GH.ts"),
  GI: () => import("./GI.ts"),
  GL: () => import("./GL.ts"),
  GM: () => import("./GM.ts"),
  GN: () => import("./GN.ts"),
  GP: () => import("./GP.ts"),
  GQ: () => import("./GQ.ts"),
  GR: () => import("./GR.ts"),
  GS: () => import("./GS.ts"),
  GT: () => import("./GT.ts"),
  GU: () => import("./GU.ts"),
  GW: () => import("./GW.ts"),
  GY: () => import("./GY.ts"),
  HK: () => import("./HK.ts"),
  HM: () => import("./HM.ts"),
  HN: () => import("./HN.ts"),
  HR: () => import("./HR.ts"),
  HT: () => import("./HT.ts"),
  HU: () => import("./HU.ts"),
  ID: () => import("./ID.ts"),
  IE: () => import("./IE.ts"),
  IL: () => import("./IL.ts"),
  IM: () => import("./IM.ts"),
  IN: () => import("./IN.ts"),
  IO: () => import("./IO.ts"),
  IQ: () => import("./IQ.ts"),
  IR: () => import("./IR.ts"),
  IS: () => import("./IS.ts"),
  IT: () => import("./IT.ts"),
  JE: () => import("./JE.ts"),
  JM: () => import("./JM.ts"),
  JO: () => import("./JO.ts"),
  JP: () => import("./JP.ts"),
  KE: () => import("./KE.ts"),
  KG: () => import("./KG.ts"),
  KH: () => import("./KH.ts"),
  KI: () => import("./KI.ts"),
  KM: () => import("./KM.ts"),
  KN: () => import("./KN.ts"),
  KP: () => import("./KP.ts"),
  KR: () => import("./KR.ts"),
  KW: () => import("./KW.ts"),
  KY: () => import("./KY.ts"),
  KZ: () => import("./KZ.ts"),
  LA: () => import("./LA.ts"),
  LB: () => import("./LB.ts"),
  LC: () => import("./LC.ts"),
  LI: () => import("./LI.ts"),
  LK: () => import("./LK.ts"),
  LR: () => import("./LR.ts"),
  LS: () => import("./LS.ts"),
  LT: () => import("./LT.ts"),
  LU: () => import("./LU.ts"),
  LV: () => import("./LV.ts"),
  LY: () => import("./LY.ts"),
  MA: () => import("./MA.ts"),
  MC: () => import("./MC.ts"),
  MD: () => import("./MD.ts"),
  ME: () => import("./ME.ts"),
  MG: () => import("./MG.ts"),
  MH: () => import("./MH.ts"),
  MK: () => import("./MK.ts"),
  ML: () => import("./ML.ts"),
  MM: () => import("./MM.ts"),
  MN: () => import("./MN.ts"),
  MO: () => import("./MO.ts"),
  MP: () => import("./MP.ts"),
  MQ: () => import("./MQ.ts"),
  MR: () => import("./MR.ts"),
  MS: () => import("./MS.ts"),
  MT: () => import("./MT.ts"),
  MU: () => import("./MU.ts"),
  MV: () => import("./MV.ts"),
  MW: () => import("./MW.ts"),
  MX: () => import("./MX.ts"),
  MY: () => import("./MY.ts"),
  MZ: () => import("./MZ.ts"),
  NA: () => import("./NA.ts"),
  NC: () => import("./NC.ts"),
  NE: () => import("./NE.ts"),
  NF: () => import("./NF.ts"),
  NG: () => import("./NG.ts"),
  NI: () => import("./NI.ts"),
  NL: () => import("./NL.ts"),
  NO: () => import("./NO.ts"),
  NP: () => import("./NP.ts"),
  NR: () => import("./NR.ts"),
  NU: () => import("./NU.ts"),
  NZ: () => import("./NZ.ts"),
  OM: () => import("./OM.ts"),
  PA: () => import("./PA.ts"),
  PE: () => import("./PE.ts"),
  PF: () => import("./PF.ts"),
  PG: () => import("./PG.ts"),
  PH: () => import("./PH.ts"),
  PK: () => import("./PK.ts"),
  PL: () => import("./PL.ts"),
  PM: () => import("./PM.ts"),
  PN: () => import("./PN.ts"),
  PR: () => import("./PR.ts"),
  PS: () => import("./PS.ts"),
  PT: () => import("./PT.ts"),
  PW: () => import("./PW.ts"),
  PY: () => import("./PY.ts"),
  QA: () => import("./QA.ts"),
  RE: () => import("./RE.ts"),
  RO: () => import("./RO.ts"),
  RS: () => import("./RS.ts"),
  RU: () => import("./RU.ts"),
  RW: () => import("./RW.ts"),
  SA: () => import("./SA.ts"),
  SB: () => import("./SB.ts"),
  SC: () => import("./SC.ts"),
  SD: () => import("./SD.ts"),
  SE: () => import("./SE.ts"),
  SG: () => import("./SG.ts"),
  SI: () => import("./SI.ts"),
  SJ: () => import("./SJ.ts"),
  SK: () => import("./SK.ts"),
  SL: () => import("./SL.ts"),
  SM: () => import("./SM.ts"),
  SN: () => import("./SN.ts"),
  SO: () => import("./SO.ts"),
  SR: () => import("./SR.ts"),
  SS: () => import("./SS.ts"),
  ST: () => import("./ST.ts"),
  SV: () => import("./SV.ts"),
  SX: () => import("./SX.ts"),
  SY: () => import("./SY.ts"),
  SZ: () => import("./SZ.ts"),
  TC: () => import("./TC.ts"),
  TD: () => import("./TD.ts"),
  TF: () => import("./TF.ts"),
  TG: () => import("./TG.ts"),
  TH: () => import("./TH.ts"),
  TJ: () => import("./TJ.ts"),
  TL: () => import("./TL.ts"),
  TM: () => import("./TM.ts"),
  TN: () => import("./TN.ts"),
  TO: () => import("./TO.ts"),
  TR: () => import("./TR.ts"),
  TT: () => import("./TT.ts"),
  TV: () => import("./TV.ts"),
  TW: () => import("./TW.ts"),
  TZ: () => import("./TZ.ts"),
  UA: () => import("./UA.ts"),
  UG: () => import("./UG.ts"),
  UM: () => import("./UM.ts"),
  US: () => import("./US.ts"),
  UY: () => import("./UY.ts"),
  UZ: () => import("./UZ.ts"),
  VA: () => import("./VA.ts"),
  VC: () => import("./VC.ts"),
  VE: () => import("./VE.ts"),
  VG: () => import("./VG.ts"),
  VI: () => import("./VI.ts"),
  VN: () => import("./VN.ts"),
  VU: () => import("./VU.ts"),
  WF: () => import("./WF.ts"),
  WS: () => import("./WS.ts"),
  YE: () => import("./YE.ts"),
  YT: () => import("./YT.ts"),
  ZA: () => import("./ZA.ts"),
  ZM: () => import("./ZM.ts"),
  ZW: () => import("./ZW.ts"),
};

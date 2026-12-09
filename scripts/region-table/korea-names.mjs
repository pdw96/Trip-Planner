// 행안부 시도 코드 → 표의 이름(사용자 결정: 광역시급은 짧게, 도는 지금 공식 이름). 12(전남광주통합특별시)는
// Google 이 아직 광주·전남을 따로 두므로 시군구로 나눈다(광주 자치구 12210~12330 → 광주, 나머지 → 전라남도).
const SIDO = {
  11: "서울",
  26: "부산",
  27: "대구",
  28: "인천",
  30: "대전",
  31: "울산",
  36: "세종",
  41: "경기도",
  43: "충청북도",
  44: "충청남도",
  47: "경상북도",
  48: "경상남도",
  50: "제주특별자치도",
  51: "강원특별자치도",
  52: "전북특별자치도",
};
export const METRO = new Set([
  "서울",
  "부산",
  "대구",
  "인천",
  "광주",
  "대전",
  "울산",
  "세종",
]);

export function sidoName(sido, sgg) {
  if (sido === "12") {
    const n = Number(sgg);
    return n >= 12210 && n <= 12330 ? "광주" : "전라남도";
  }
  return SIDO[sido];
}

// "수원시장안구" → "수원", "강릉시" → "강릉", "기장군" → "기장". 자치구는 null.
export function cityName(sggnm, metro) {
  if (metro) return sggnm.endsWith("군") ? sggnm.slice(0, -1) : null;
  const m = sggnm.match(/^(.+?)(시|군)/);
  return m ? m[1] : null;
}

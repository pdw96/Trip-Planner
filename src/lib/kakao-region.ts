// 카카오 "좌표로 행정구역정보 변환"(coord2regioncode) 응답에서 시군구 코드(5자리)를 꺼낸다(#287 ③).
// 공식 문서: https://developers.kakao.com/docs/latest/ko/local/dev-guide (좌표로 행정구역정보 변환).
// code 는 행정안전부 행정기관코드 10자리이고 앞 5자리가 시군구다(문서 예: 행정동 4113565500 = 성남시 분당구 41135).
// 행정동(H)을 먼저 쓰고, 없으면 법정동(B). 바다처럼 문서가 없으면 null.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export function parseKakaoRegionCode(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const documents = (body as { documents?: unknown }).documents;
  if (!Array.isArray(documents)) return null;
  const codeOf = (type: "H" | "B"): string | null => {
    for (const d of documents) {
      if (typeof d !== "object" || d === null) continue;
      const { region_type: t, code } = d as Record<string, unknown>;
      if (t === type && typeof code === "string" && /^\d{10}$/.test(code)) {
        return code.slice(0, 5);
      }
    }
    return null;
  };
  return codeOf("H") ?? codeOf("B");
}

// 다녀온 곳 화면의 선택 해석(#126). 순수 함수: 검색 매개변수 → (국내/해외, 큰 단위).
export type Scope = "kr" | "abroad";

export function pickSelection(
  input: { scope?: string; unit?: string },
  domesticIds: readonly string[],
  abroadCodes: readonly string[],
): { scope: Scope; unit: string | null } {
  const scope: Scope =
    input.scope === "abroad"
      ? "abroad"
      : input.scope === "kr"
        ? "kr"
        : domesticIds.length > 0
          ? "kr"
          : "abroad";
  const list = scope === "kr" ? domesticIds : abroadCodes;
  const unit =
    input.unit !== undefined && list.includes(input.unit)
      ? input.unit
      : (list[0] ?? null);
  return { scope, unit };
}

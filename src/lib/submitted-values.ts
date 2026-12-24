// 양식이 보낸 글자를 양식 상태의 values 모양으로 되돌린다(#337). 저장이 서버에 닿지 못해 결과가 없을 때, 서버가 검증 오류와
// 함께 돌려주는 values 를 브라우저에서 같은 규칙으로 만든다: 보내지 않은 칸은 빈 글자.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.
export function submittedValues<V extends object>(
  shape: V,
  formData: FormData,
): V {
  return Object.fromEntries(
    Object.keys(shape).map((name) => {
      const value = formData.get(name);
      return [name, typeof value === "string" ? value : ""];
    }),
  ) as V;
}

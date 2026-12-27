import { useState } from "react";
import { baseName, type FormBase, remainingBase } from "@/lib/form-base";

// 고치기 양식이 열 때의 값을 숨은 칸으로 함께 보낸다(#347). 서버는 그 값에서 바뀌지 않은 칸을 쓰지 않는다.
// base 는 처음 그릴 때 값으로 고정한다: 양식이 열린 사이 화면이 새로 그려져도 칸에 적힌 것은 열 때의 값이다.
// 결과마다 다시 만드는 칸(key) 밖에 두어야 고쳐 보낸 칸을 기억한다.
export function FormBaseFields({
  initial,
  values,
}: {
  initial: FormBase;
  // 양식 상태의 values(지난번에 보낸 값).
  values: Partial<Record<string, string>>;
}) {
  const [base, setBase] = useState(initial);
  const [seen, setSeen] = useState(values);
  if (seen !== values) {
    setSeen(values);
    setBase(remainingBase(base, values));
  }
  return Object.entries(base).map(([name, value]) => (
    <input key={name} type="hidden" name={baseName(name)} value={value} />
  ));
}

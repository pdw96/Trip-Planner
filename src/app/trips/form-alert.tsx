"use client";

import { useEffect, useRef } from "react";

// 양식 전체의 실패 문구(#337). 휴대폰에서는 긴 양식의 맨 위가 화면 밖이라, 저장 단추 바로 위에 두고 가려져 있으면 보이게 옮긴다.
// result: 저장 결과(action 상태). 같은 문구가 다시 와도 다시 보이게 한다.
export function FormAlert({
  message,
  result,
}: {
  message: string | null;
  result?: object;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    void result;
    if (message) ref.current?.scrollIntoView({ block: "nearest" });
  }, [message, result]);
  if (!message) return null;
  return (
    // 위 날짜 줄·아래 예산 줄(sticky)에 가리지 않게 여백을 둔다.
    <p
      ref={ref}
      role="alert"
      className="scroll-mt-28 scroll-mb-44 rounded-[10px] bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {message}
    </p>
  );
}

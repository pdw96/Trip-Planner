"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { fieldClass } from "@/app/ui/styles";
import type { HeirCandidate } from "@/db/queries/user-deletion";

export const DELETE_ACCOUNT_FORM_ID = "delete-account-form";

const ROLE_LABEL = { viewer: "보기만", editor: "고치기" } as const;

// 탈퇴 화면의 "넘어가는 여행"마다 넘겨받을 사람 고르기(#104 설계 §5.6). 기본 = 규칙의 사람(defaultHeirId).
// 양식(DeleteAccountForm) 밖 목록에 그리므로 form 속성으로 탈퇴 양식에 붙는다. 값은 서버가 다시 확인한다(heirChoicesValid).
export function HeirSelect({
  tripId,
  tripTitle,
  defaultHeirId,
  candidates,
}: {
  tripId: string;
  tripTitle: string;
  defaultHeirId: string;
  candidates: HeirCandidate[];
}) {
  const [value, setValue] = useState(defaultHeirId);
  const id = useId();

  // React 는 action 이 끝난 뒤 양식을 reset 해 select 가 기본값으로 돌아간다. 오류 뒤 다시 누르면 고른 사람이 아닌
  // 사람에게 넘어가지 않게 reset 직후 고른 값을 되돌린다(country-field.tsx 와 같은 방법).
  const selectRef = useRef<HTMLSelectElement>(null);
  const valueRef = useRef(value);
  useLayoutEffect(() => {
    valueRef.current = value;
  });
  useEffect(() => {
    const form = selectRef.current?.form;
    if (!form) return;
    function restore() {
      queueMicrotask(() => {
        if (selectRef.current) selectRef.current.value = valueRef.current;
      });
    }
    form.addEventListener("reset", restore);
    return () => form.removeEventListener("reset", restore);
  }, []);

  return (
    <span className="flex flex-wrap items-center gap-2 pl-3">
      <label htmlFor={id} className="text-sm text-sub">
        넘겨받을 사람
      </label>
      <select
        ref={selectRef}
        id={id}
        name={`heir:${tripId}`}
        form={DELETE_ACCOUNT_FORM_ID}
        aria-label={`${tripTitle} — 넘겨받을 사람`}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className={`${fieldClass} min-w-0 max-w-full`}
      >
        {candidates.map((candidate) => (
          <option key={candidate.userId} value={candidate.userId}>
            {candidate.name} · {ROLE_LABEL[candidate.role]}
          </option>
        ))}
      </select>
    </span>
  );
}

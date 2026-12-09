"use client";

import { useRouter } from "next/navigation";
import { useId } from "react";
import { fieldClass } from "@/app/ui/styles";

// 다녀온 곳 화면의 큰 단위 고르기(#126 설계 §6.5). 바꾸면 주소만 바꾸고 서버가 다시 그린다.
// 받는 것은 고르기 상자에 보일 글자뿐이다(지역 표·여행 id 는 넘기지 않는다).
// 비제어 상자 + key: 서버가 새 값을 그려 보낼 때까지 고른 항목이 그대로 보이고, 새 값이 오면 다시 맞춘다.
export function UnitPicker({
  value,
  label,
  options,
  scope,
}: {
  value: string;
  label: string;
  options: { value: string; text: string }[];
  scope: "kr" | "abroad";
}) {
  const router = useRouter();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-sub">
        {label}
      </label>
      <select
        key={value}
        id={id}
        defaultValue={value}
        className={`w-full min-w-0 ${fieldClass}`}
        onChange={(e) =>
          router.replace(
            `?${new URLSearchParams({ scope, unit: e.target.value })}`,
            { scroll: false },
          )
        }
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.text}
          </option>
        ))}
      </select>
    </div>
  );
}

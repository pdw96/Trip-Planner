"use client";
import { useId } from "react";
import { errorTextClass } from "@/app/ui/styles";
import type { Side } from "@/lib/budget-wallets";
import { LockIcon } from "./budget-meter";
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className={errorTextClass}>
      {message}
    </p>
  );
}

export const SIDE_LABELS: Record<Side, string> = {
  shared: "모임",
  mine: "내 돈",
};

export type DateChoice = { value: string; label: string };

// 일정 밖 지출의 날짜 고르기: "여행 전체" + 여행의 날들. 예산 카드와 아래 예산 줄 시트가 같이 쓴다.
export function tripDateChoices(
  days: { date: string; label: string }[],
): DateChoice[] {
  return [
    { value: "", label: "여행 전체" },
    ...days.map((d) => ({ value: d.date, label: d.label })),
  ];
}

// 누구 돈 고르기 [모임] [내 돈](#89). 라디오 그룹이라 화살표 키로 움직인다.
// value·onChange 를 주면 제어한다(일정 양식: 어느 쪽 칸을 보일지 고르기만 하고 값은 서버가 읽지 않음).
export function SideSwitch({
  name,
  sides,
  defaultValue,
  value,
  onChange,
  error,
}: {
  name: string;
  sides: Side[];
  defaultValue?: Side;
  value?: Side;
  onChange?: (side: Side) => void;
  error?: string;
}) {
  const id = useId();
  const controlled = value !== undefined;
  return (
    <fieldset
      className="flex flex-col gap-1"
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <legend className="mb-1 text-sm font-medium">누구 돈</legend>
      <div className="inline-flex self-start rounded-[10px] border border-field-line bg-field p-0.5">
        {sides.map((side) => (
          <label
            key={side}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[8px] px-3 text-[13px] font-semibold text-sub transition-colors has-checked:bg-foreground has-checked:text-on-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
          >
            <input
              type="radio"
              name={name}
              value={side}
              {...(controlled
                ? { checked: side === value, onChange: () => onChange?.(side) }
                : { defaultChecked: side === defaultValue })}
              className="sr-only"
            />
            {SIDE_LABELS[side]}
            {side === "mine" && <LockIcon />}
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

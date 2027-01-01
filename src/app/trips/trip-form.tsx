"use client";

import Link from "next/link";
import { useActionState, useId, useLayoutEffect, useState } from "react";
import {
  errorTextClass,
  fieldAreaClass,
  fieldClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/ui/styles";
import type { CalendarRange } from "@/lib/calendar";
import type { TripFields, TripFormState } from "@/lib/trip-input";
import { keepOnFailure } from "./action-failure";
import { DateRangePicker } from "./date-range-picker";
import { FormAlert } from "./form-alert";
import { FormBaseFields } from "./form-base-fields";

type TripFormProps = {
  action: (prev: TripFormState, formData: FormData) => Promise<TripFormState>;
  initialValues: TripFields;
  submitLabel: string;
  cancelHref: string;
  today: string;
  range: CalendarRange;
  holidays: Promise<string[]>;
  // 참이면 국내/해외 라디오를 그린다(새 여행 + 카카오 기능이 켜졌을 때만).
  kindChoice: boolean;
  // 고치기 화면이 글자로만 보이는 종류(바꿀 수 없다). 없으면 그리지 않는다.
  kindLabel?: string;
  // 저장 요청이 결과 없이 끊겼을 때의 문구(#337). 없으면 SAVE_FAILED.
  failedMessage?: string;
};

// 만들기·고치기가 같이 쓰는 양식. 검증은 서버에서 하고, 오류와 입력값을 action 상태로 돌려받는다.
// Next 는 지나온 화면을 숨겨 보관(Activity)하므로, 화면을 떠날 때 key 를 바꿔 다시 열면 새 양식이 되게 한다.
// (그대로 두면 취소한 초안이나 지난 오류 문구가 다음 방문에 남는다.)
export function TripForm(props: TripFormProps) {
  const [version, setVersion] = useState(0);
  useLayoutEffect(() => () => setVersion((v) => v + 1), []);
  return <TripFormFields key={version} {...props} />;
}

function TripFormFields({
  action,
  initialValues,
  submitLabel,
  cancelHref,
  today,
  range,
  holidays,
  kindChoice,
  kindLabel,
  failedMessage,
}: TripFormProps) {
  // 고른 종류는 values 밖이라, 끊겼을 때도 남도록 보낸 값을 먼저 상태에 얹는다.
  const save: typeof action = (prev, formData) => {
    const kind = formData.get("kind");
    return keepOnFailure(action, failedMessage)(
      { ...prev, kind: typeof kind === "string" ? kind : undefined },
      formData,
    );
  };
  const [state, formAction, pending] = useActionState(save, {
    values: initialValues,
    errors: {},
    formError: null,
  });
  const { values, errors } = state;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-3.5">
      <Field
        label="여행 이름"
        name="title"
        error={errors.title}
        hint="어느 나라·지역인지는 일정에 장소를 넣으면 저절로 정해져요"
      >
        {(props) => (
          <input
            {...props}
            type="text"
            defaultValue={values.title}
            className={`w-full ${fieldClass}`}
          />
        )}
      </Field>
      <DateRangePicker
        startDate={values.startDate}
        endDate={values.endDate}
        today={today}
        range={range}
        holidays={holidays}
        error={errors.startDate ?? errors.endDate}
      />
      {kindChoice && <KindChoice value={state.kind} error={errors.kind} />}
      {!kindChoice && kindLabel && (
        <p className="text-[13px] text-sub">
          {kindLabel} · 만든 뒤에는 바꿀 수 없어요.
        </p>
      )}
      <Field label="메모 (선택)" name="notes" error={errors.notes}>
        {(props) => (
          <textarea
            {...props}
            rows={5}
            defaultValue={values.notes}
            className={`w-full ${fieldAreaClass}`}
          />
        )}
      </Field>
      {/* 고치기에서만 쓴다(만들기 Action 은 읽지 않는다). */}
      <FormBaseFields initial={{ ...initialValues }} values={values} />
      <FormAlert message={state.formError} result={state} />
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "저장하는 중…" : submitLabel}
        </button>
        <Link href={cancelHref} className={secondaryButtonClass}>
          취소
        </Link>
      </div>
    </form>
  );
}

type ControlProps = {
  id: string;
  name: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
};

function Field({
  label,
  name,
  error,
  hint,
  children,
}: {
  label: string;
  name: keyof TripFields;
  error: string | undefined;
  hint?: string;
  children: (props: ControlProps) => React.ReactNode;
}) {
  // 이전 화면의 양식이 숨은 채 남아도 각 라벨은 자기 입력만 가리킨다.
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy =
    [hint ? hintId : undefined, error ? errorId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      {children({
        id,
        name,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
      })}
      {hint && (
        <p id={hintId} className="text-[13px] text-sub">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </div>
  );
}

function KindChoice({
  value,
  error,
}: {
  value: string | undefined;
  error: string | undefined;
}) {
  const hintId = useId();
  const errorId = useId();
  return (
    <fieldset
      className="flex flex-col gap-1.5"
      aria-invalid={Boolean(error)}
      aria-describedby={`${hintId}${error ? ` ${errorId}` : ""}`}
    >
      <legend className="mb-1.5 text-[13px] font-semibold">여행 종류</legend>
      <div className="flex gap-4">
        {(
          [
            ["domestic", "국내"],
            ["overseas", "해외"],
          ] as const
        ).map(([kind, label]) => (
          <label key={kind} className="flex items-center gap-1.5 text-sm">
            <input
              type="radio"
              name="kind"
              value={kind}
              defaultChecked={value === kind}
            />
            {label}
          </label>
        ))}
      </div>
      <p id={hintId} className="text-[13px] text-sub">
        국내 여행은 카카오맵, 해외 여행은 Google 지도로 장소를 찾고 길을
        안내해요.
        <br />
        만든 뒤에는 바꿀 수 없어요.
      </p>
      {error && (
        <p id={errorId} role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

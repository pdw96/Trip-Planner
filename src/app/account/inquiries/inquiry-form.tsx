"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  buttonClass,
  errorTextClass,
  fieldAreaClass,
  fieldClass,
  quietButtonClass,
} from "@/app/ui/styles";
import { INQUIRY_BODY_MAX } from "@/lib/inquiry-input";
import {
  deleteInquiryAction,
  type InquiryDeleteState,
  type InquiryFormState,
  sendInquiryAction,
} from "./actions";

// 문의 보내기(#144). 보내면 칸을 비우고 "보냈어요"를 보인다(목록은 액션의 refresh 로 다시 그려진다).
export function InquiryForm({
  trips,
}: {
  trips: { id: string; title: string }[];
}) {
  const [state, formAction, pending] = useActionState<
    InquiryFormState,
    FormData
  >(sendInquiryAction, null);
  const [length, setLength] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const error = state !== null && "error" in state ? state.error : null;
  const sent = state !== null && "sent" in state;

  useEffect(() => {
    if (sent) {
      formRef.current?.reset();
      setLength(0);
    }
  }, [sent]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">어느 여행 일인가요?</span>
        <select
          name="tripId"
          defaultValue=""
          className={`${fieldClass} w-full`}
        >
          <option value="">여행과 상관없음</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">내용</span>
        <textarea
          name="body"
          required
          rows={5}
          maxLength={INQUIRY_BODY_MAX}
          onChange={(event) => setLength(event.target.value.length)}
          aria-invalid={error !== null && length === 0 ? true : undefined}
          className={`${fieldAreaClass} w-full`}
        />
        <span className="self-end text-[12.5px] text-sub">
          {length}/{INQUIRY_BODY_MAX}
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          className={buttonClass("primary")}
          disabled={pending}
        >
          {pending ? "보내는 중…" : "보내기"}
        </button>
        {sent && !pending && (
          <p role="status" className="text-[13px] text-ok">
            보냈어요. 답이 오면 아래에 보여요.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </form>
  );
}

export function DeleteInquiryButton({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<
    InquiryDeleteState,
    FormData
  >(deleteInquiryAction, null);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("이 문의를 지울까요? 받은 답도 함께 지워져요.")) {
          event.preventDefault();
        }
      }}
      className="flex shrink-0 flex-col items-end"
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className={`${quietButtonClass} text-[13px]`}
      >
        {pending ? "지우는 중…" : "지우기"}
      </button>
      {state?.error && (
        <p role="alert" className={errorTextClass}>
          {state.error}
        </p>
      )}
    </form>
  );
}

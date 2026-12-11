"use client";

import { useActionState, useState } from "react";
import {
  answerInquiryAction,
  type InquiryAnswerState,
} from "@/app/account/inquiries/actions";
import { buttonClass, errorTextClass, fieldAreaClass } from "@/app/ui/styles";
import { INQUIRY_ANSWER_MAX } from "@/lib/inquiry-input";

// 운영자의 답 쓰기(#144). 보내면 회원의 문의 화면에 바로 보이고, 이 문의는 '최근에 답한 문의'로 옮겨 간다.
export function AnswerForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<
    InquiryAnswerState,
    FormData
  >(answerInquiryAction, null);
  const [length, setLength] = useState(0);
  const error = state !== null && "error" in state ? state.error : null;
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">답</span>
        <textarea
          name="answer"
          required
          rows={4}
          maxLength={INQUIRY_ANSWER_MAX}
          onChange={(event) => setLength(event.target.value.length)}
          className={`${fieldAreaClass} w-full`}
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <button
          type="submit"
          className={buttonClass("primary")}
          disabled={pending || length === 0}
        >
          {pending ? "보내는 중…" : "답 보내기"}
        </button>
        <span className="text-[12.5px] text-sub">
          {length}/{INQUIRY_ANSWER_MAX}
        </span>
      </div>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </form>
  );
}

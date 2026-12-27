"use client";

import { useActionState, useState } from "react";
import {
  answerInquiryAction,
  type InquiryAnswerState,
} from "@/app/account/inquiries/actions";
import { INQUIRY_ANSWER_FAILED } from "@/app/account/inquiries/messages";
import { failureText } from "@/app/trips/action-failure";
import { buttonClass, errorTextClass, fieldAreaClass } from "@/app/ui/styles";
import { INQUIRY_ANSWER_MAX } from "@/lib/inquiry-input";

// 요청이 결과 없이 끊기면 오류 화면 대신 적은 글을 두고 문구만 보인다(#339). 답은 한 번만 써져 다시 보내도 된다.
async function sendAnswer(
  prev: InquiryAnswerState,
  formData: FormData,
): Promise<InquiryAnswerState> {
  try {
    return await answerInquiryAction(prev, formData);
  } catch (thrown) {
    const typed = formData.get("answer");
    return {
      error: failureText(thrown, INQUIRY_ANSWER_FAILED),
      answer: typeof typed === "string" ? typed : "",
    };
  }
}

// 운영자의 답 쓰기(#144). 보내면 회원의 문의 화면에 바로 보이고, 이 문의는 '최근에 답한 문의'로 옮겨 간다.
// 실패하면 액션이 돌려준 글로 칸을 다시 채운다(React 가 액션 뒤 양식을 비우므로 state 마다 key 를 바꿔 다시 만든다).
export function AnswerForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<
    InquiryAnswerState,
    FormData
  >(sendAnswer, null);
  const [round, setRound] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    setRound((n) => n + 1);
  }
  const error = state !== null && "error" in state ? state.error : null;
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <AnswerFields
        key={round}
        answer={state !== null && "answer" in state ? state.answer : ""}
        pending={pending}
      />
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </form>
  );
}

function AnswerFields({
  answer,
  pending,
}: {
  answer: string;
  pending: boolean;
}) {
  const [length, setLength] = useState(answer.length);
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">답</span>
        <textarea
          name="answer"
          required
          rows={4}
          maxLength={INQUIRY_ANSWER_MAX}
          defaultValue={answer}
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
    </>
  );
}

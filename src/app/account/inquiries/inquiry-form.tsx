"use client";

import { useActionState, useState } from "react";
import { failureText } from "@/app/trips/action-failure";
import {
  buttonClass,
  errorTextClass,
  fieldAreaClass,
  fieldClass,
  quietButtonClass,
} from "@/app/ui/styles";
import { INQUIRY_BODY_MAX } from "@/lib/inquiry-input";
import { submittedValues } from "@/lib/submitted-values";
import {
  deleteInquiryAction,
  type InquiryDeleteState,
  type InquiryFormState,
  sendInquiryAction,
} from "./actions";
import { INQUIRY_DELETE_FAILED, INQUIRY_SEND_UNSURE } from "./messages";

const EMPTY_VALUES = { body: "", tripId: "" };

// 요청이 결과 없이 끊기면 오류 화면 대신 적은 글을 두고 문구만 보인다(#339).
async function send(
  prev: InquiryFormState,
  formData: FormData,
): Promise<InquiryFormState> {
  try {
    return await sendInquiryAction(prev, formData);
  } catch (thrown) {
    return {
      error: failureText(thrown, INQUIRY_SEND_UNSURE),
      values: submittedValues(EMPTY_VALUES, formData),
    };
  }
}

// 다시 지워도 되는 일이라(이미 없으면 목록만 새로 그림) 다시 하라고 알린다.
async function remove(
  prev: InquiryDeleteState,
  formData: FormData,
): Promise<InquiryDeleteState> {
  try {
    return await deleteInquiryAction(prev, formData);
  } catch (thrown) {
    return { error: failureText(thrown, INQUIRY_DELETE_FAILED) };
  }
}

// 문의 보내기(#144). React 는 액션이 끝나면 양식을 비운다. 실패하면 액션이 돌려준 값으로, 성공하면 빈 칸으로
// 칸들을 새로 그린다(state 가 바뀔 때마다 key 를 바꿔 다시 만든다 — 글자 수도 함께 맞춰진다).
export function InquiryForm({
  trips,
}: {
  trips: { id: string; title: string }[];
}) {
  const [state, formAction, pending] = useActionState<
    InquiryFormState,
    FormData
  >(send, null);
  const [round, setRound] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    setRound((n) => n + 1);
  }
  const error = state !== null && "error" in state ? state.error : null;
  const values =
    state !== null && "values" in state ? state.values : EMPTY_VALUES;
  const sent = state !== null && "sent" in state;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <InquiryFields
        key={round}
        trips={trips}
        body={values.body}
        tripId={trips.some((t) => t.id === values.tripId) ? values.tripId : ""}
        invalid={error !== null}
      />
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

function InquiryFields({
  trips,
  body,
  tripId,
  invalid,
}: {
  trips: { id: string; title: string }[];
  body: string;
  tripId: string;
  invalid: boolean;
}) {
  const [length, setLength] = useState(body.length);
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">어느 여행 일인가요?</span>
        <select
          name="tripId"
          defaultValue={tripId}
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
          defaultValue={body}
          onChange={(event) => setLength(event.target.value.length)}
          aria-invalid={invalid ? true : undefined}
          className={`${fieldAreaClass} w-full`}
        />
        <span className="self-end text-[12.5px] text-sub">
          {length}/{INQUIRY_BODY_MAX}
        </span>
      </label>
    </>
  );
}

// 양식은 contents 라 단추와 실패 문구가 부르는 쪽의 줄(flex-wrap)에 바로 놓인다. 문구는 한 줄을 다 써서 날짜 칸을 좁히지 않는다.
export function DeleteInquiryButton({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<
    InquiryDeleteState,
    FormData
  >(remove, null);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("이 문의를 지울까요? 받은 답도 함께 지워져요.")) {
          event.preventDefault();
        }
      }}
      className="contents"
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className={`${quietButtonClass} shrink-0 text-[13px]`}
      >
        {pending ? "지우는 중…" : "지우기"}
      </button>
      {state?.error && (
        <p role="alert" className={`${errorTextClass} basis-full`}>
          {state.error}
        </p>
      )}
    </form>
  );
}

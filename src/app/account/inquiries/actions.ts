"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  answerInquiryAsOperator,
  countMyOpenInquiries,
  createInquiry,
  deleteMyInquiry,
} from "@/db/queries/inquiries";
import {
  INQUIRY_ANSWER_MAX,
  INQUIRY_BODY_MAX,
  INQUIRY_OPEN_LIMIT,
  parseText,
  parseTripChoice,
} from "@/lib/inquiry-input";
import { getOperator } from "@/lib/operator";
import { appInquiryActive } from "@/lib/privacy-versions";
import { getCurrentUser } from "@/lib/session";
import {
  INQUIRY_ALREADY_ANSWERED,
  INQUIRY_ANSWER_FAILED,
  INQUIRY_ANSWER_INVALID,
  INQUIRY_BODY_INVALID,
  INQUIRY_DELETE_FAILED,
  INQUIRY_OPEN_LIMIT_REACHED,
  INQUIRY_SEND_FAILED,
  INQUIRY_TRIP_NOT_FOUND,
} from "./messages";

export type InquiryFormState = { error: string } | { sent: true } | null;

// 문의 보내기(#144). 순서: 현재 사용자 → 기능이 켜졌는지(처리방침 판) → 필드별 검증 → 답을 기다리는 수 → 저장.
// 문의 내용·이름은 로그에 남기지 않는다(#149).
export async function sendInquiryAction(
  _prev: InquiryFormState,
  formData: FormData,
): Promise<InquiryFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!appInquiryActive(new Date())) notFound();
  const body = parseText(formData.get("body"), INQUIRY_BODY_MAX);
  if (body === null) return { error: INQUIRY_BODY_INVALID };
  const tripId = parseTripChoice(formData.get("tripId"));
  if (tripId === false) return { error: INQUIRY_TRIP_NOT_FOUND };
  try {
    // 넣기 전에 센다. 동시에 보내면 한두 개 넘을 수 있지만 막으려는 것은 실수로 쌓이는 것이라 괜찮다.
    if ((await countMyOpenInquiries(user.id)) >= INQUIRY_OPEN_LIMIT) {
      return { error: INQUIRY_OPEN_LIMIT_REACHED };
    }
    if (!(await createInquiry(user.id, { tripId, body }))) {
      return { error: INQUIRY_TRIP_NOT_FOUND };
    }
  } catch {
    console.error("inquiry: 문의를 저장하지 못함");
    return { error: INQUIRY_SEND_FAILED };
  }
  refresh();
  return { sent: true };
}

export type InquiryDeleteState = { error: string } | null;

// 내 문의 지우기. 남의 것·이미 지운 것은 화면을 새로 그리기만 한다(목록에서 사라진다).
export async function deleteInquiryAction(
  _prev: InquiryDeleteState,
  formData: FormData,
): Promise<InquiryDeleteState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const id = formData.get("id");
  if (typeof id !== "string") return { error: INQUIRY_DELETE_FAILED };
  try {
    await deleteMyInquiry(user.id, id);
  } catch {
    console.error("inquiry: 문의를 지우지 못함");
    return { error: INQUIRY_DELETE_FAILED };
  }
  refresh();
  return null;
}

export type InquiryAnswerState = { error: string } | { done: true } | null;

// 운영자의 답(#144). 운영자가 아니면 없는 주소처럼 notFound. 답은 한 번만 쓴다.
export async function answerInquiryAction(
  _prev: InquiryAnswerState,
  formData: FormData,
): Promise<InquiryAnswerState> {
  const operator = await getOperator();
  if (!operator) notFound();
  const id = formData.get("id");
  if (typeof id !== "string") return { error: INQUIRY_ANSWER_FAILED };
  const answer = parseText(formData.get("answer"), INQUIRY_ANSWER_MAX);
  if (answer === null) return { error: INQUIRY_ANSWER_INVALID };
  try {
    if (!(await answerInquiryAsOperator(id, answer))) {
      refresh();
      return { error: INQUIRY_ALREADY_ANSWERED };
    }
  } catch {
    console.error("inquiry: 답을 저장하지 못함");
    return { error: INQUIRY_ANSWER_FAILED };
  }
  refresh();
  return { done: true };
}

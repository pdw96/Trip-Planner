import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { inquiryDate } from "@/app/account/inquiries/format";
import { cardClass, emptyStateClass, subTitleClass } from "@/app/ui/styles";
import {
  listInquiriesForOperator,
  type OperatorInquiry,
} from "@/db/queries/inquiries";
import { getOperator } from "@/lib/operator";
import { AnswerForm } from "./answer-form";

// 운영자 화면(#144): 앱 안 문의를 읽고 답한다. 운영자(OPERATOR_EMAIL)가 아니면 없는 주소처럼 404.
// 문의·답, 보낸 사람 이름, 고른 여행 이름만 보인다(여행 내용은 보이지 않는다).
export default function OperatorPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <Link href="/account" className="w-fit text-sm text-sub">
          ← 내 정보
        </Link>
        <h1 className="text-2xl font-bold">문의 답하기</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <OperatorContent />
      </Suspense>
    </main>
  );
}

async function OperatorContent() {
  if (!(await getOperator())) notFound();
  const { open, answered } = await listInquiriesForOperator();
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className={subTitleClass}>답을 기다리는 문의 {open.length}건</h2>
        {open.length === 0 ? (
          <p className={`${emptyStateClass} text-sub`}>
            기다리는 문의가 없어요.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {open.map((q) => (
              <li key={q.id} className={`${cardClass} flex flex-col gap-3`}>
                <InquiryHead q={q} />
                <p className="whitespace-pre-wrap break-words">{q.body}</p>
                <AnswerForm id={q.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {answered.length > 0 && (
        <section className="flex flex-col gap-3 border-t border-rule pt-6">
          <h2 className={subTitleClass}>최근에 답한 문의</h2>
          <ul className="flex flex-col gap-3">
            {answered.map((q) => (
              <li key={q.id} className={`${cardClass} flex flex-col gap-2`}>
                <InquiryHead q={q} />
                <p className="whitespace-pre-wrap break-words">{q.body}</p>
                <div className="flex flex-col gap-1 border-l-2 border-rule pl-3">
                  <p className="text-[13px] text-sub">
                    답 · {q.answeredAt && inquiryDate(q.answeredAt)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{q.answer}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function InquiryHead({ q }: { q: OperatorInquiry }) {
  return (
    <p className="text-[13px] text-sub break-words">
      {inquiryDate(q.createdAt)} · {q.askerName}
      {q.tripTitle && <> · {q.tripTitle}</>}
    </p>
  );
}

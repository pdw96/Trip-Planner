import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { cardClass, emptyStateClass, subTitleClass } from "@/app/ui/styles";
import { listMyInquiries } from "@/db/queries/inquiries";
import { listTrips } from "@/db/queries/trips";
import { appInquiryActive } from "@/lib/privacy-versions";
import { getCurrentUser } from "@/lib/session";
import { inquiryDate } from "./format";
import { DeleteInquiryButton, InquiryForm } from "./inquiry-form";

// 앱 안 문의(#144). 보내기와 내 문의·답 보기. 보내기는 처리방침에 문의 항목이 적힌 판(appInquiry)이 시행되는 동안만.
// 뒤 판이 표지를 빼도 이미 보낸 문의는 보고 지울 수 있다(처리방침 2026-12-13 판 9번).
export default function InquiriesPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <Link href="/account" className="w-fit text-sm text-sub">
          ← 내 정보
        </Link>
        <h1 className="text-2xl font-bold">문의</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <InquiriesContent />
      </Suspense>
    </main>
  );
}

async function InquiriesContent() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const sendOn = appInquiryActive(new Date());
  const [trips, mine] = await Promise.all([
    sendOn ? listTrips(user.id) : [],
    listMyInquiries(user.id),
  ]);
  if (!sendOn && mine.length === 0) notFound();
  const tripChoices = trips
    .toSorted((a, b) => b.startDate.localeCompare(a.startDate))
    .map((t) => ({ id: t.id, title: t.title }));

  return (
    <div className="flex flex-col gap-8">
      {sendOn && (
        <section className="flex flex-col gap-3 border-b border-rule pb-6">
          <h2 className={subTitleClass}>문의 보내기</h2>
          <p className="text-[13px] text-sub">
            보내면 운영자가 확인하고 이 화면에 답을 남겨요.
          </p>
          <InquiryForm trips={tripChoices} />
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className={subTitleClass}>내 문의</h2>
        {mine.length === 0 ? (
          <p className={`${emptyStateClass} text-sub`}>
            아직 보낸 문의가 없어요.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {mine.map((q) => (
              <li key={q.id} className={`${cardClass} flex flex-col gap-2`}>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 flex-1 break-words text-[13px] text-sub">
                    {inquiryDate(q.createdAt)} ·{" "}
                    {q.answeredAt ? (
                      <span className="font-semibold text-ok">답했어요</span>
                    ) : (
                      "답을 기다려요"
                    )}
                    {q.tripTitle && <> · {q.tripTitle}</>}
                  </p>
                  <DeleteInquiryButton id={q.id} />
                </div>
                <p className="whitespace-pre-wrap break-words">{q.body}</p>
                {q.answer && q.answeredAt && (
                  <div className="mt-1 flex flex-col gap-1 border-l-2 border-rule pl-3">
                    <p className="text-[13px] text-sub">
                      운영자의 답 · {inquiryDate(q.answeredAt)}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      {q.answer}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

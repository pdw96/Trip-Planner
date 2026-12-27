import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignInButton, SignOutButton } from "@/app/auth-buttons";
import { InAppBrowserNotice } from "@/app/in-app-browser-notice";
import { AppName } from "@/app/ui/app-name";
import { PrivacyLink } from "@/app/ui/privacy-link";
import { cardClass, subTitleClass } from "@/app/ui/styles";
import {
  countMyInquiries,
  countOpenInquiriesForOperator,
} from "@/db/queries/inquiries";
import { getOperator } from "@/lib/operator";
import { appInquiryActive } from "@/lib/privacy-versions";
import { getCurrentAccount, getCurrentUser } from "@/lib/session";

// 내 정보(#141). 회원 탈퇴로 가는 곳이고, Google Play 의 "웹 주소 탈퇴"로도 이 주소를 적는다.
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-4">
        <Link href="/" className="w-fit">
          <AppName />
        </Link>
        <h1 className="text-2xl font-bold">내 정보</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <AccountContent />
      </Suspense>
    </main>
  );
}

async function AccountContent() {
  const [user, account] = await Promise.all([
    getCurrentUser(),
    getCurrentAccount(),
  ]);
  // CLAUDE.md 의 "비로그인은 redirect('/')" 규칙의 예외: 앱 없이 웹 주소로 탈퇴하러 온 사람(Google Play 요건)이
  // 홈을 거치지 않고 로그인한 뒤 이 화면으로 돌아오게 한다.
  if (!user || !account) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-sub">
          내 정보를 보거나 회원 탈퇴를 하려면 로그인하세요.
        </p>
        <InAppBrowserNotice />
        <GoogleSignInButton callbackURL="/account" />
      </div>
    );
  }

  // 앱 안 문의(#144): 처리방침에 문의 항목이 적힌 판이 시행되는 동안, 또는 이미 보낸 문의가 있으면 보인다.
  // 운영자에게는 답할 곳도 보인다.
  const [myCount, operator] = await Promise.all([
    countMyInquiries(user.id),
    getOperator(),
  ]);
  const inquiryOn = appInquiryActive(new Date()) || myCount > 0;
  const isOperator = operator !== null;
  const openCount = isOperator ? await countOpenInquiriesForOperator() : 0;

  return (
    <div className="flex flex-col gap-8">
      <section className={`${cardClass} flex flex-col gap-1`}>
        <p className="font-semibold break-words">{user.name}</p>
        <p className="text-sm text-sub break-all">{account.email}</p>
        <p className="mt-2 text-[12.5px] text-sub">
          Google 계정으로 로그인했어요.
        </p>
      </section>
      <div className="flex justify-start">
        <SignOutButton align="start" />
      </div>
      <section className="flex flex-col gap-2 border-t border-rule pt-6">
        <h2 className={subTitleClass}>계정</h2>
        {inquiryOn && (
          <Link
            href="/account/inquiries"
            className="w-fit text-sm text-sub underline underline-offset-4"
          >
            문의하기
          </Link>
        )}
        {isOperator && (
          <Link
            href="/operator"
            className="w-fit text-sm font-semibold underline underline-offset-4"
          >
            문의 답하기 ({openCount}건 기다림)
          </Link>
        )}
        <div className="w-fit">
          <PrivacyLink />
        </div>
        <Link
          href="/account/delete"
          className="w-fit text-sm text-sub underline underline-offset-4"
        >
          회원 탈퇴
        </Link>
      </section>
    </div>
  );
}

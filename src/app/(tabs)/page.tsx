import { Suspense } from "react";
import { MiniLine } from "@/app/ui/mini-line";
import { PrivacyLink } from "@/app/ui/privacy-link";
import { getCurrentUser } from "@/lib/session";
import { isStaging } from "@/lib/staging";
import { ACCOUNT_DELETED_NOTICE } from "../account/messages";
import { GoogleSignInButton } from "../auth-buttons";
import { InAppBrowserNotice } from "../in-app-browser-notice";
import { StagingSignIn } from "../staging-sign-in";
import { HomeScreen } from "./home-screen";
import { NextTripSection } from "./next-trip-section";

// `/`: 로그인하지 않았으면 로그인 화면, 로그인했으면 홈(#122). 어느 쪽인지 요청마다 달라 화면 전체를 Suspense 안에서 고른다.
export default function Home({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string | string[] }>;
}) {
  // 처리방침 링크는 Suspense 밖: 불러오는 중이나 DB 가 멎었을 때, 로그인 여부와 상관없이 보여야 한다.
  // 레이아웃이 감싸는 요소 없이 받으므로 fragment 로 돌려준다.
  return (
    <>
      <Suspense
        fallback={
          <main className="flex flex-1 items-center justify-center px-6 py-24">
            <p className="text-sub">불러오는 중…</p>
          </main>
        }
      >
        <HomeOrSignIn searchParams={searchParams} />
      </Suspense>
      <footer className="flex justify-center px-4 pb-6">
        <PrivacyLink />
      </footer>
    </>
  );
}

async function HomeOrSignIn({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  // 탈퇴 직후(#141)에만 안내 한 줄. 로그인한 사람에게는 보이지 않는다.
  if (!user) return <SignIn deleted={(await searchParams).deleted === "1"} />;
  return (
    <HomeScreen userName={user.name}>
      <NextTripSection userId={user.id} />
    </HomeScreen>
  );
}

function SignIn({ deleted }: { deleted: boolean }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-24 text-center">
      <div className="flex flex-col items-center gap-5">
        <MiniLine dayCount={3} size="lg" />
        <h1 className="text-3xl font-bold">Trip Planner</h1>
      </div>
      {deleted && <p role="status">{ACCOUNT_DELETED_NOTICE}</p>}
      <p className="text-sub">여행 계획을 만들려면 로그인하세요.</p>
      <InAppBrowserNotice />
      {/* 시험 서버(#292)에는 Google 로그인 대신 시험 계정 로그인. */}
      {isStaging(process.env) ? <StagingSignIn /> : <GoogleSignInButton />}
    </main>
  );
}

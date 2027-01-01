import Link from "next/link";
import { Suspense } from "react";
import { AccountAvatarLink } from "@/app/ui/account-avatar-link";
import { AppName } from "@/app/ui/app-name";
import { primaryButtonClass } from "@/app/ui/styles";
// 홈은 칸을 쌓는다. 지금은 "다음 여행" 하나이고, 홈만의 기능(피드 등)은 칸 하나로 더한다(#122).
export function HomeScreen({
  children,
  userName,
}: {
  children: React.ReactNode;
  userName: string;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="sr-only">홈</h1>
      {/* 휴대폰 머리는 좁아 로그아웃은 내 정보 화면에 두고(#141), 내 정보는 이름 첫 글자 동그라미다(#241). 넓은 화면은 tab-bar 위쪽 머리에 글자 버튼으로 둘 다 있다. */}
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:hidden">
        <AppName />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Link href="/trips/new" className={primaryButtonClass}>
            + 새 여행
          </Link>
          <AccountAvatarLink name={userName} />
        </div>
      </header>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        {children}
      </Suspense>
    </main>
  );
}

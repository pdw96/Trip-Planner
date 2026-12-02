import type { Metadata } from "next";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/session";
import { InviteFromHash } from "./invite-from-hash";

// 초대 화면(#15 설계 §5.3 의 3, #149 §5.2). 비밀값은 주소의 # 뒤에만 있어 서버로 오지 않는다.
// 서버는 로그인 여부만 정하고, 비밀값은 브라우저가 읽어 Server Action 본문으로 보낸다.
// 그리기만 해서는 아무것도 쓰지 않는다(미리 불러오기로 참여되지 않게).
// Referer 로 주소를 내보내지 않고, 외부 스크립트를 불러오지 않는다.
export const metadata: Metadata = {
  title: "여행 초대",
  referrer: "no-referrer",
};

export default function InvitePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-24 text-center">
      <h1 className="text-3xl font-bold">Trip Planner</h1>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <Invite />
      </Suspense>
    </main>
  );
}

async function Invite() {
  const user = await getCurrentUser();
  return <InviteFromHash signedIn={user !== null} />;
}

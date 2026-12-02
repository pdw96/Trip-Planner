import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { inviteLinkPath, isInviteToken } from "@/lib/invite-token-format";

// 옛 모양 초대 링크(`/invite/<비밀값>`, #15). 이미 나간 링크가 계속 열리도록 새 화면 `/invite#<비밀값>` 으로 보내기만 한다(#149 §5.2).
// 이 요청의 경로는 기록에 남는다. 주인이 링크를 새로 만들면 옛 링크는 꺼진다.
// 비밀값이 주소에 있으므로 옮기기 전에 불러오는 것들에 Referer 로 내보내지 않는다.
export const metadata: Metadata = {
  title: "여행 초대",
  referrer: "no-referrer",
};

export default function OldInvitePage({
  params,
}: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-24 text-center">
      <h1 className="text-3xl font-bold">Trip Planner</h1>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <MoveToHash params={params} />
      </Suspense>
    </main>
  );
}

async function MoveToHash({
  params,
}: {
  params: PageProps<"/invite/[token]">["params"];
}): Promise<never> {
  const { token } = await params;
  redirect(isInviteToken(token) ? inviteLinkPath(token) : "/invite");
}

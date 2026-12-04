import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { auth } from "@/lib/auth";
import { scheduleAccessRecord } from "@/lib/member-access";
import { pickClientIp } from "@/lib/member-access-record";

export type CurrentUser = {
  id: string;
  name: string;
  image: string | null;
};

// 요청당 한 번만 세션을 읽습니다. 요청 데이터를 읽으므로 호출하는 컴포넌트는 <Suspense> 안에 있어야 합니다.
// connection(): 링크 미리 불러오기(prefetch)의 미리 그리기에서는 여기서 멈추고 실제 요청에서만 DB 를 조회합니다.
// 미리 그리기가 끝나며 진행 중인 쿼리를 끊으면 Better Auth 가 세션 토큰이 담긴 오류 로그를 남기기 때문입니다 (#21).
const readSession = cache(async () => {
  await connection();
  return auth.api.getSession({ headers: await headers() });
});

// 현재 사용자. 클라이언트로 넘길 수 있도록 필요한 필드만 돌려줍니다.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const { id, name, image } = session.user;
  // 개인정보 처리방침의 접속 기록(#164, 설계 §5.2). 시행일 전·프로덕션 밖에서는 아무것도 하지 않고, 쓰기는 응답 뒤(after)라
  // 화면을 기다리게 하지 않는다. IP 는 after 안에서 headers() 를 못 부르므로(Server Component) 여기서 읽어 넘긴다.
  const h = await headers();
  scheduleAccessRecord(
    id,
    pickClientIp((n) => h.get(n)),
    new Date(),
  );
  return { id, name, image: image ?? null };
});

// 내 정보 화면과 회원 탈퇴(#141)만 쓰는 지금 세션의 정보. 신원은 계속 getCurrentUser() 로 읽고, 이것은 같은 세션의
// 이메일(본인 화면에만 보임)과 세션을 만든 시각(= 마지막 Google 로그인, 세션 갱신은 expiresAt 만 늘림)을 더할 뿐입니다.
// 주의: Better Auth session.cookieCache 를 켜면 지운 세션이 캐시 기간 동안 유효해 보일 수 있으니 탈퇴 흐름을 다시 봅니다.
export const getCurrentAccount = cache(
  async (): Promise<{ email: string; signedInAt: Date } | null> => {
    const session = await readSession();
    if (!session) return null;
    return {
      email: session.user.email,
      signedInAt: new Date(session.session.createdAt),
    };
  },
);

import "server-only";
import { isOperatorEmail } from "@/lib/inquiry-input";
import { getCurrentAccount, getCurrentUser } from "@/lib/session";

// 운영자(#144): OPERATOR_EMAIL 과 같은 Google 계정으로 로그인한 사람. 앱 안 문의를 읽고 답한다.
// 이 값은 프로덕션 회원 문의에 닿는 권한이라 바꾸면 docs/access-rights.md 에 한 줄을 더한다.
export async function getOperator(): Promise<{ id: string } | null> {
  const [user, account] = await Promise.all([
    getCurrentUser(),
    getCurrentAccount(),
  ]);
  if (!user || !account) return null;
  if (!isOperatorEmail(account.email, process.env.OPERATOR_EMAIL)) return null;
  return { id: user.id };
}

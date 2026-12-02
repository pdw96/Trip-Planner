"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteUserAccount } from "@/db/queries/user-deletion";
import { isFreshSignIn } from "@/lib/account-deletion";
import { auth } from "@/lib/auth";
import { getCurrentAccount, getCurrentUser } from "@/lib/session";
import {
  ACCOUNT_CONFIRM_REQUIRED,
  ACCOUNT_DELETE_FAILED,
  ACCOUNT_REAUTH_REQUIRED,
} from "./messages";

export type DeleteAccountState = { error: string } | { done: true } | null;

// 회원 탈퇴(#141 설계 §5.5). 순서: 현재 사용자 → 확인 체크 → 하루 안 로그인(화면 검사는 편의라 여기서 다시) → 한 문 탈퇴
// → 세션 쿠키 지우기. 끝나면 화면이 전체 새로 불러오기로 홈에 간다(클라이언트 이동은 숨겨 보관된 화면에 옛 데이터를 남긴다).
// 이름·이메일·user id 를 로그에 남기지 않는다(#149).
export async function deleteAccountAction(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (formData.get("confirm") !== "yes") {
    return { error: ACCOUNT_CONFIRM_REQUIRED };
  }
  const account = await getCurrentAccount();
  if (!account || !isFreshSignIn(account.signedInAt, new Date())) {
    return { error: ACCOUNT_REAUTH_REQUIRED };
  }
  try {
    // false(이미 지워짐, 두 번 누름)도 끝난 것으로 본다.
    await deleteUserAccount(user.id);
  } catch {
    return { error: ACCOUNT_DELETE_FAILED };
  }
  // 세션 행은 cascade 로 이미 지워졌다. signOut 은 세션이 없어도 쿠키를 지운다(nextCookies 가 Set-Cookie 를 붙임).
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // 쿠키가 남아도 세션 행이 없어 로그인으로 쳐지지 않는다.
  }
  return { done: true };
}

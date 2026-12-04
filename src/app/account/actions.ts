"use server";

import { redirect } from "next/navigation";
import { deleteUserAccount } from "@/db/queries/user-deletion";
import { isFreshSignIn } from "@/lib/account-deletion";
import { recordWithdrawal } from "@/lib/member-access";
import { withdrawThenDelete } from "@/lib/member-access-gate";
import { getCurrentAccount, getCurrentUser } from "@/lib/session";
import {
  ACCOUNT_CONFIRM_REQUIRED,
  ACCOUNT_DELETE_FAILED,
  ACCOUNT_REAUTH_REQUIRED,
} from "./messages";

export type DeleteAccountState = { error: string } | { done: true } | null;

// 회원 탈퇴(#141 설계 §5.5). 순서: 현재 사용자 → 확인 체크 → 하루 안 로그인(화면 검사는 편의라 여기서 다시)
// → 탈퇴 기록(#164 설계 §5.4) → 한 문 탈퇴
// 세션 행은 cascade 로 지워지고, 브라우저의 쿠키는 화면(DeleteAccountForm)이 authClient.signOut 으로 지운 뒤 전체 새로
// 불러오기로 홈에 간다. 여기서 쿠키를 바꾸면 Next 가 지금 화면을 다시 그려 로그인이 풀린 탈퇴 화면이 먼저 /account 로 보낸다.
// 무효화(revalidatePath)는 하지 않는다: 화면이 전체 새로 불러오기로 떠나고, 모든 화면이 요청마다 그려진다.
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
  // 개인정보 처리방침의 접속 기록(#164 설계 §5.4): 회원 행을 지우기 전에 탈퇴 파일(회원 번호·이메일)을 쓰고 끝나기를
  // 기다린다. 못 쓰면 지우지 않고 다시 시도하게 한다. 시행일 전·프로덕션 밖이면 바로 넘어간다.
  // 순서는 withdrawThenDelete 가 지킨다(시험: member-access-gate.test.mjs). deleteUserAccount 의 false(이미 지워짐, 두 번
  // 누름)도 끝난 것으로 본다.
  try {
    await withdrawThenDelete({
      record: () => recordWithdrawal(user.id, account.email, new Date()),
      remove: () => deleteUserAccount(user.id),
    });
  } catch {
    return { error: ACCOUNT_DELETE_FAILED };
  }
  return { done: true };
}

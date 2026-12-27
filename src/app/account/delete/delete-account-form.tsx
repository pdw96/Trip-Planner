"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { GoogleSignInButton } from "@/app/auth-buttons";
import { failureText } from "@/app/trips/action-failure";
import { buttonClass, errorTextClass, quietButtonClass } from "@/app/ui/styles";
import { authClient } from "@/lib/auth-client";
import { type DeleteAccountState, deleteAccountAction } from "../actions";
import { ACCOUNT_DELETE_UNSURE, ACCOUNT_REAUTH_REQUIRED } from "../messages";
import { DELETE_ACCOUNT_FORM_ID } from "./heir-select";

// 요청이 결과 없이 끊기면 오류 화면 대신 문구를 보인다(#339). 서버가 이미 탈퇴를 끝냈을 수 있어 새로 고쳐 확인하게 한다.
async function withdraw(
  prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  try {
    return await deleteAccountAction(prev, formData);
  } catch (thrown) {
    return { error: failureText(thrown, ACCOUNT_DELETE_UNSURE) };
  }
}

// 회원 탈퇴 확인(#141). 체크해야 버튼이 켜진다. 끝나면 쿠키를 지우고(세션 행은 이미 없어 signOut 은 쿠키만 지움)
// 전체 새로 불러오기로 홈에 간다(클라이언트 이동은 숨겨 보관된 화면에 지운 계정의 데이터를 남긴다, SignOutButton 과 같은 까닭).
export function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState<
    DeleteAccountState,
    FormData
  >(withdraw, null);
  const [checked, setChecked] = useState(false);
  const done = state !== null && "done" in state;
  const error = state !== null && "error" in state ? state.error : null;

  useEffect(() => {
    if (!done) return;
    // 실패해도 쿠키는 이제 어떤 세션도 가리키지 않아 로그인으로 쳐지지 않는다.
    authClient
      .signOut()
      .catch(() => null)
      .finally(() => window.location.assign("/?deleted=1"));
  }, [done]);

  return (
    // 넘겨받을 사람 고르기(HeirSelect)는 위 목록에 있고 form 속성으로 이 양식에 붙는다.
    <form
      id={DELETE_ACCOUNT_FORM_ID}
      action={formAction}
      // 오류가 나면 React 가 양식을 reset 해 확인 칸 DOM 이 꺼진다. 상태도 맞춰 버튼을 다시 끈다(다시 체크해야 함).
      onReset={() => setChecked(false)}
      className="flex flex-col gap-4"
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="confirm"
          value="yes"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
          className="size-5"
        />
        위 내용을 확인했어요
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          className={buttonClass("danger")}
          disabled={!checked || pending || done}
        >
          {pending || done ? "탈퇴하는 중…" : "탈퇴하기"}
        </button>
        <Link href="/account" className={quietButtonClass}>
          취소
        </Link>
      </div>
      {error && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className={errorTextClass}>
            {error}
          </p>
          {error === ACCOUNT_REAUTH_REQUIRED && (
            <GoogleSignInButton callbackURL="/account/delete" />
          )}
        </div>
      )}
    </form>
  );
}

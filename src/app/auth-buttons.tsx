"use client";

import { useState } from "react";
import { buttonClass, errorTextClass, quietButtonClass } from "@/app/ui/styles";
import { authClient } from "@/lib/auth-client";

// authClient 는 연결이 끊기면 error 를 돌려주지 않고 던진다(#339). 받지 않으면 버튼이 눌리지 않는 채로 남는다.
const lostConnection = () => ({ error: true });

// 로그인 버튼은 첫 화면의 유일한 할 일이라 한 단계 크게(48px).
const signInClass = buttonClass("secondary", "large");

// callbackURL 은 이 앱 안 상대 경로만 넘긴다(초대 화면이 만든 `/invite#<비밀값>`, #15·#149).
export function GoogleSignInButton({
  callbackURL = "/",
}: {
  callbackURL?: string;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setPending(true);
    setFailed(false);
    const { error } = await authClient.signIn
      .social({ provider: "google", callbackURL })
      .catch(lostConnection);
    // 성공하면 Google 로 이동하므로 여기까지 오는 것은 실패한 경우뿐입니다.
    if (error) {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        className={signInClass}
        onClick={signIn}
        disabled={pending}
      >
        Google 계정으로 로그인
      </button>
      {failed && (
        <p role="alert" className={errorTextClass}>
          로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}

// align: 놓인 자리의 정렬. 실패 문구가 버튼보다 넓어도 버튼이 옆으로 밀리지 않게 자리와 맞춘다.
export function SignOutButton({ align = "end" }: { align?: "start" | "end" }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    const { error } = await authClient.signOut().catch(lostConnection);
    if (error) {
      setFailed(true);
      setPending(false);
      return;
    }
    // 전체 페이지를 새로 불러온다. 클라이언트 이동은 숨겨 보관된 화면(내 여행 목록 등)을 페이지에 남긴다.
    window.location.assign("/");
  }

  return (
    <div
      className={`flex flex-col gap-1 ${align === "start" ? "items-start" : "items-end"}`}
    >
      <button
        type="button"
        className={quietButtonClass}
        onClick={signOut}
        disabled={pending}
      >
        로그아웃
      </button>
      {failed && (
        <p role="alert" className={errorTextClass}>
          로그아웃하지 못했어요. 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}

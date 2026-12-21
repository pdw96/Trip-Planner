"use client";

import { useState } from "react";
import { buttonClass, errorTextClass, fieldClass } from "@/app/ui/styles";

// 시험 서버 첫 화면의 시험 계정 로그인(#292). 첫 화면에서 Google 버튼 대신 보인다.
const signInClass = buttonClass("secondary", "large");

export function StagingSignIn() {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(account: "a" | "b") {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/staging-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, password }),
      });
      if (res.ok) {
        // 전체 페이지를 새로 불러와 로그인한 홈을 받는다.
        window.location.assign("/");
        return;
      }
      const body: unknown = await res.json().catch(() => null);
      const message =
        typeof body === "object" &&
        body !== null &&
        "message" in body &&
        typeof body.message === "string" &&
        body.message !== ""
          ? body.message
          : "로그인하지 못했습니다.";
      setError(message);
    } catch {
      setError("로그인하지 못했습니다.");
    }
    setPending(false);
  }

  return (
    <div className="flex w-full max-w-xs flex-col items-stretch gap-3">
      <label className="flex flex-col gap-1 text-left text-sm">
        시험 비밀번호
        <input
          type="password"
          autoComplete="current-password"
          className={`${fieldClass} w-full`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button
        type="button"
        className={signInClass}
        onClick={() => signIn("a")}
        disabled={pending}
      >
        시험 계정 A 로 들어가기
      </button>
      <button
        type="button"
        className={signInClass}
        onClick={() => signIn("b")}
        disabled={pending}
      >
        시험 계정 B 로 들어가기
      </button>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
      <p className="text-sm text-sub">
        이 서버는 시험용입니다. 데이터는 예고 없이 지워질 수 있습니다.
      </p>
    </div>
  );
}

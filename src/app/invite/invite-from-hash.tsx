"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { secondaryButtonClass } from "@/app/ui/styles";
import { inviteLinkPath, parseInviteHash } from "@/lib/invite-token-format";
import { formatLongRange } from "@/lib/trip-dates";
import { GoogleSignInButton } from "../auth-buttons";
import { InAppBrowserNotice } from "../in-app-browser-notice";
import { INVITE_INVALID, INVITE_LOAD_FAILED } from "../trips/messages";
import { getInvitePreviewAction, type InvitePreviewResult } from "./actions";
import { JoinButton } from "./join-button";

// 초대 화면의 말단(#149 §5.2). 비밀값은 주소의 # 뒤에서만 읽고(서버로 가지 않는다), Server Action 본문으로만 보낸다.
// 서버 렌더와 첫 렌더에는 # 를 모르므로 "불러오는 중…"을 그리고, 마운트 뒤와 # 가 바뀔 때마다 다시 읽는다.
function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readHash(): string | null {
  return window.location.hash;
}

function readServerHash(): string | null {
  return null;
}

type Loaded = { token: string; result: InvitePreviewResult | "failed" };

export function InviteFromHash({ signedIn }: { signedIn: boolean }) {
  const hash = useSyncExternalStore(subscribeHash, readHash, readServerHash);
  const token = hash === null ? null : parseInviteHash(hash);
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [, startTransition] = useTransition();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!signedIn || !token) return;
    void attempt; // 다시 시도하면 같은 비밀값으로 한 번 더 부른다.
    // # 가 그 사이 바뀌었으면 늦게 온 결과는 버린다.
    let current = true;
    startTransition(async () => {
      let result: Loaded["result"];
      try {
        result = await getInvitePreviewAction(token);
      } catch (error) {
        // 그 사이 로그아웃돼 Action 이 홈으로 보내면(redirect) Next 가 처리하게 둔다.
        unstable_rethrow(error);
        result = "failed";
      }
      if (!current) return;
      if (result !== "failed" && result.kind === "member") {
        router.replace(`/trips/${result.tripId}`);
      }
      setLoaded({ token, result });
    });
    return () => {
      current = false;
    };
  }, [signedIn, token, router, attempt]);

  if (hash === null) return <Loading />;
  if (!token) return <InvalidInvite signedIn={signedIn} />;

  if (!signedIn) {
    return (
      <>
        <p className="text-sub">초대받은 여행에 참여하려면 로그인하세요.</p>
        <InAppBrowserNotice />
        <GoogleSignInButton callbackURL={inviteLinkPath(token)} />
      </>
    );
  }

  // 이 비밀값의 결과가 아직 없으면 기다린다(이미 함께하면 여행 화면으로 옮기는 동안도).
  if (loaded?.token !== token) return <Loading />;
  const { result } = loaded;
  if (result === "failed") {
    return (
      <>
        <p role="alert" className="max-w-md text-sub">
          {INVITE_LOAD_FAILED}
        </p>
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            setLoaded(null);
            setAttempt((n) => n + 1);
          }}
        >
          다시 시도
        </button>
        <Link href="/" className={secondaryButtonClass}>
          홈으로
        </Link>
      </>
    );
  }
  if (result.kind === "invalid") return <InvalidInvite signedIn />;
  if (result.kind === "member") return <Loading />;

  return (
    <>
      <p className="max-w-md break-words text-lg">
        {result.ownerName}님의 ‘{result.title}’ 여행
        <span className="block text-base text-sub">
          {formatLongRange(result.startDate, result.endDate)}
        </span>
      </p>
      {result.notice && (
        <p className="max-w-md text-sm text-sub">{result.notice}</p>
      )}
      <p className="text-sub">함께할까요?</p>
      <JoinButton token={token} />
    </>
  );
}

function Loading() {
  return <p className="text-sub">불러오는 중…</p>;
}

function InvalidInvite({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <p className="max-w-md text-sub">{INVITE_INVALID}</p>
      <Link href="/" className={secondaryButtonClass}>
        {signedIn ? "홈으로" : "처음으로"}
      </Link>
    </>
  );
}

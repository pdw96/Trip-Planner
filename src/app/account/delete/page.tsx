import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GoogleSignInButton } from "@/app/auth-buttons";
import { subTitleClass } from "@/app/ui/styles";
import {
  type DeletionPreview,
  getDeletionPreview,
} from "@/db/queries/user-deletion";
import { isFreshSignIn } from "@/lib/account-deletion";
import { getCurrentAccount, getCurrentUser } from "@/lib/session";
import { ACCOUNT_KEPT_NOTICE, ACCOUNT_REAUTH_REQUIRED } from "../messages";
import { DeleteAccountForm } from "./delete-account-form";
import { HeirSelect } from "./heir-select";

// 회원 탈퇴 확인(#141 설계 §5.5). 지우기 전에 내 여행이 각각 어떻게 되는지 보여 준다.
export default function DeleteAccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <Link href="/account" className="w-fit text-sm text-sub">
          ← 내 정보
        </Link>
        <h1 className="text-2xl font-bold">회원 탈퇴</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <DeleteAccountContent />
      </Suspense>
    </main>
  );
}

async function DeleteAccountContent() {
  const [user, account] = await Promise.all([
    getCurrentUser(),
    getCurrentAccount(),
  ]);
  // 비로그인은 홈이 아니라 /account(로그인 버튼이 있는 내 정보)로 보낸다 — /account 와 같은 Play 웹 주소 탈퇴 예외.
  if (!user || !account) redirect("/account");

  // 화면 검사는 편의다. 실제 판정은 Server Action 이 다시 한다.
  if (!isFreshSignIn(account.signedInAt, new Date())) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p>{ACCOUNT_REAUTH_REQUIRED}</p>
        <p className="text-sm text-sub">
          로그인한 지 하루가 지나서 한 번 더 확인해요.
        </p>
        <GoogleSignInButton callbackURL="/account/delete" />
      </div>
    );
  }

  const preview = await getDeletionPreview(user.id);
  return (
    <div className="flex flex-col gap-8">
      <p className="font-semibold">탈퇴하면 되돌릴 수 없어요.</p>
      <PreviewLists preview={preview} />
      <p className="text-sm text-sub">{ACCOUNT_KEPT_NOTICE}</p>
      <DeleteAccountForm />
    </div>
  );
}

function PreviewLists({ preview }: { preview: DeletionPreview }) {
  const { deleted, transferred, left } = preview;
  if (deleted.length + transferred.length + left.length === 0) {
    return <p className="text-sub">지워질 여행이 없어요.</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      {deleted.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={subTitleClass}>지워지는 여행 ({deleted.length})</h2>
          <ul className="flex flex-col gap-1">
            {deleted.map((trip) => (
              <li key={trip.id} className="break-words">
                · {trip.title}
                {trip.isRecord && (
                  <span className="text-sub"> (떼어 낸 기록)</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {transferred.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={subTitleClass}>
            다른 사람에게 넘어가는 여행 ({transferred.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {transferred.map((trip) => (
              <li key={trip.id} className="flex flex-col gap-1 break-words">
                {trip.candidates.length === 1 ? (
                  <span>
                    · {trip.title} → {trip.candidates[0].name} 님이 주인이 돼요
                  </span>
                ) : (
                  <>
                    <span>· {trip.title}</span>
                    {/* 후보가 바뀌면(다시 고르기 뒤 새로 그림) 새 기본값으로 다시 시작한다. */}
                    <HeirSelect
                      key={trip.candidates.map((c) => c.userId).join(",")}
                      tripId={trip.id}
                      tripTitle={trip.title}
                      defaultHeirId={trip.heirId}
                      candidates={trip.candidates}
                    />
                  </>
                )}
                <span className="pl-3 text-sm text-sub">
                  내 나만 일정·내 돈·내 예산은 지워져요
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {left.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={subTitleClass}>
            나가게 되는 함께 가는 여행 ({left.length})
          </h2>
          <ul className="flex flex-col gap-1">
            {left.map((trip) => (
              <li key={trip.id} className="break-words">
                · {trip.title}{" "}
                <span className="text-sub">(주인: {trip.ownerName})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

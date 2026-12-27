"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import type { MemberRole } from "@/db/schema";
import { failureText } from "../action-failure";
import {
  leaveTripAction,
  removeMemberAction,
  setMemberRoleAction,
  transferOwnershipAction,
} from "../member-actions";
import { OUTCOME_UNKNOWN } from "../messages";

const linkButtonClass =
  "shrink-0 text-sm text-danger hover:underline disabled:opacity-50";

// 단추와 실패 문구는 부르는 쪽의 줄(flex-wrap)에 바로 놓인다(contents). 문구는 맨 뒤 한 줄을 다 써서 이름을 좁히거나 단추를 밀지 않는다.
const rowErrorClass = "order-last basis-full text-xs text-danger";

export function RemoveMemberButton({
  tripId,
  memberUserId,
  name,
}: {
  tripId: string;
  memberUserId: string;
  name: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (
      !window.confirm(
        `${name}님을 내보낼까요? 링크가 켜져 있으면 다시 들어올 수 있어요. 막으려면 새 링크를 만드세요. ${name}님의 일정과 지출은 ${name}님 계정에 떼어 낸 기록으로 남아요.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await removeMemberAction(tripId, memberUserId).catch(
        (thrown) => ({ error: failureText(thrown, OUTCOME_UNKNOWN) }),
      );
      setError(result.error);
    });
  }

  return (
    <span className="contents">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className={linkButtonClass}
      >
        {pending ? "내보내는 중…" : "내보내기"}
      </button>
      {error && (
        <span role="alert" className={rowErrorClass}>
          {error}
        </span>
      )}
    </span>
  );
}

// 주인 넘기기(#104 설계 §5.5). 확인 창을 거친다(내가 주인 권한을 잃고 되돌리려면 새 주인이 다시 넘겨야 한다).
export function TransferOwnerButton({
  tripId,
  memberUserId,
  name,
}: {
  tripId: string;
  memberUserId: string;
  name: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (
      !window.confirm(
        `${name}님에게 주인을 넘길까요? 나는 고치기로 남아요. 초대 링크·내보내기·여행 지우기는 ${name}님만 할 수 있게 돼요.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await transferOwnershipAction(tripId, memberUserId).catch(
        (thrown) => ({ error: failureText(thrown, OUTCOME_UNKNOWN) }),
      );
      setError(result.error);
    });
  }

  return (
    <span className="contents">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="shrink-0 text-sm text-sub hover:text-foreground hover:underline disabled:opacity-50"
      >
        {pending ? "넘기는 중…" : "주인 넘기기"}
      </button>
      {error && (
        <span role="alert" className={rowErrorClass}>
          {error}
        </span>
      )}
    </span>
  );
}

export function LeaveTripButton({ tripId }: { tripId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (
      !window.confirm(
        "이 여행에서 나갈까요? 이 여행의 기록은 내 여행 목록의 '떼어 낸 기록'으로 남아요. 내 일정, 내 돈, 내 예산은 그대로 고칠 수 있고, 함께 쓰던 일정과 모임 지출은 지금 모습 그대로 보기만 할 수 있어요. 다시 초대받아 들어오면 원래 자리로 돌아가요.",
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await leaveTripAction(tripId).catch((thrown) => ({
        error: failureText(thrown, OUTCOME_UNKNOWN),
      }));
      setError(result.error);
    });
  }

  return (
    <span className="contents">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className={linkButtonClass}
      >
        {pending ? "나가는 중…" : "나가기"}
      </button>
      {error && (
        <span role="alert" className={rowErrorClass}>
          {error}
        </span>
      )}
    </span>
  );
}

const ROLE_CHOICES: { value: MemberRole; label: string }[] = [
  { value: "viewer", label: "보기만" },
  { value: "editor", label: "고치기" },
];

// 주인이 함께하는 사람마다 고르는 권한(#104 설계 §5.4). 확인 창 없이 바로 바꾼다(되돌리기 쉬움).
// 누르면 바로 그 값으로 보이고 저장한다. 실패하면 전환이 끝날 때 서버 값으로 돌아가고 문구를 보인다.
export function MemberRoleToggle({
  tripId,
  memberUserId,
  name,
  role,
}: {
  tripId: string;
  memberUserId: string;
  name: string;
  role: MemberRole;
}) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(role);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  function choose(next: MemberRole) {
    if (next === shown) return;
    setError(null);
    startTransition(async () => {
      setShown(next);
      try {
        const result = await setMemberRoleAction(tripId, memberUserId, next);
        setError(result.error);
      } catch (thrown) {
        // 찾을 수 없음(그 사이 나간 사람 등)은 Next 가 처리하게 둔다. 연결이 끊긴 것은 같은 실패 문구로.
        setError(failureText(thrown));
      }
    });
  }

  return (
    <span className="contents">
      <span className="flex shrink-0 items-center gap-1.5">
        <span aria-hidden className="text-xs text-sub">
          권한
        </span>
        <span
          role="radiogroup"
          aria-label={`${name}님의 권한`}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-busy={pending || undefined}
          className="inline-flex rounded-[10px] border border-field-line bg-field p-0.5"
        >
          {ROLE_CHOICES.map((choice) => (
            <label
              key={choice.value}
              className="inline-flex h-7 cursor-pointer items-center rounded-[8px] px-2.5 text-[13px] font-semibold text-sub transition-colors has-checked:bg-foreground has-checked:text-on-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
            >
              <input
                type="radio"
                name={`${id}-role`}
                value={choice.value}
                checked={shown === choice.value}
                onChange={() => choose(choice.value)}
                className="sr-only"
              />
              {choice.label}
            </label>
          ))}
        </span>
      </span>
      {error && (
        <span id={`${id}-error`} role="alert" className={rowErrorClass}>
          {error}
        </span>
      )}
    </span>
  );
}

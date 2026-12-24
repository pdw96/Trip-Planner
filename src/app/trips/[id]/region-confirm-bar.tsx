"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { buttonClass } from "@/app/ui/styles";
import {
  closedCovers,
  closedValue,
  type SeenRegion,
} from "@/lib/region-confirm";
import { failureText } from "../action-failure";
import { confirmTripRegionsAction } from "../place-actions";

// [닫기]를 누르면 이 브라우저의 localStorage 에 그때 보이던 장소 id 만 적는다(#277, 사용자 결정 2026-12-14).
// 서버로 보내지 않는다. 다른 탭에서 닫으면 storage 이벤트로, 이 탭에서 닫으면 CLOSED_EVENT 로 다시 읽는다.
const CLOSED_EVENT = "trip-planner:region-bar-closed";

function closedKey(tripId: string): string {
  return `trip-planner:region-bar-closed:${tripId}`;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CLOSED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CLOSED_EVENT, onChange);
  };
}

// 저장소를 쓸 수 없으면(사생활 보호 모드 등) 접지 않은 것으로 본다.
function readClosed(tripId: string, placeIds: string[]): boolean {
  try {
    return closedCovers(localStorage.getItem(closedKey(tripId)), placeIds);
  } catch {
    return false;
  }
}

// 자동으로 정해진 지역을 한 번에 확인하는 줄(#109, 사용자 결정 2026-12-10).
// 확인한 지역만 네이버 지도 검색어에 붙는다(Google 이 정한 값은 사람이 확인해야 다른 지도에 쓴다).
// 틀린 지역은 장소 고치기의 지역 칸에서 고르면 된다.
export function RegionConfirmBar({
  tripId,
  lines,
  seen,
}: {
  tripId: string;
  // "부산 기장 (아난티 코브)" 처럼 지역마다 한 줄.
  lines: string[];
  seen: SeenRegion[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // 저장소에 쓰지 못해도 이번에는 닫히게. 닫을 때 보이던 장소만 덮는다(새로 생긴 장소가 있으면 다시 보인다).
  const [closedNow, setClosedNow] = useState<string | null>(null);
  const placeIds = seen.map((s) => s.placeId);
  // 서버와 첫 그림에서는 감춘다(닫아 둔 사람에게 잠깐 보였다 사라지지 않게).
  const closed = useSyncExternalStore(
    subscribe,
    () => readClosed(tripId, placeIds),
    () => true,
  );
  if (closed || closedCovers(closedNow, placeIds)) return null;

  function onConfirm() {
    startTransition(async () => {
      const result = await confirmTripRegionsAction(tripId, seen).catch(
        (thrown) => ({ error: failureText(thrown) }),
      );
      setError(result.error);
    });
  }

  function onClose() {
    const value = closedValue(placeIds);
    setClosedNow(value);
    try {
      localStorage.setItem(closedKey(tripId), value);
      window.dispatchEvent(new Event(CLOSED_EVENT));
    } catch {
      // 저장하지 못하면 다음에 다시 보인다.
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-[14px] bg-surface px-4 py-3 text-sm">
      <div>
        <p className="font-semibold">이 지역이 맞나요?</p>
        <ul className="mt-1 flex flex-col gap-0.5">
          {lines.map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-sub">
          맞으면 네이버 지도에서 이 지역으로 찾아요. 다른 곳은 장소를 고쳐서
          지역을 바꿔 주세요.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={buttonClass("secondary", "small")}
        >
          {pending ? "확인하는 중…" : "맞아요"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className={buttonClass("quiet", "small")}
        >
          닫기
        </button>
        {error && (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

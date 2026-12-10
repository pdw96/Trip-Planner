"use client";

import { useState, useTransition } from "react";
import { buttonClass } from "@/app/ui/styles";
import type { SeenRegion } from "@/lib/region-confirm";
import { confirmTripRegionsAction } from "../place-actions";

// 자동으로 정해진 지역을 한 번에 확인하는 줄(#109, 사용자 결정 2026-12-10).
// 확인한 지역만 네이버 지도 검색어에 붙는다(Google 이 정한 값은 사람이 확인해야 다른 지도에 쓴다).
// 틀린 지역은 장소 고치기의 지역 칸에서 고르면 된다.
export function RegionConfirmBar({
  tripId,
  summary,
  seen,
}: {
  tripId: string;
  summary: string;
  seen: SeenRegion[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    startTransition(async () => {
      const result = await confirmTripRegionsAction(tripId, seen);
      setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-[14px] bg-surface px-4 py-3 text-sm">
      <p className="break-words">
        장소 지역이 맞나요? <span className="font-semibold">{summary}</span>
        <br />
        <span className="text-sub">
          확인하면 네이버 지도에서 이 지역으로 찾아요. 틀린 곳은 장소 고치기에서
          지역을 골라 주세요.
        </span>
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onClick}
          disabled={pending}
          className={buttonClass("secondary", "small")}
        >
          {pending ? "확인하는 중…" : "모두 맞아요"}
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

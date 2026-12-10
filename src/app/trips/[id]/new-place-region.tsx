"use client";

import { useEffect, useState } from "react";
import type { RegionIds } from "@/lib/region-ids";
import { previewPlaceRegionAction } from "../place-actions";
import { RegionField } from "./region-field";

// 새 장소를 넣기 전에 지역을 미리 보이는 칸(#247, 사용자 결정 2026-12-10 "넣기 전 지역 칸에 미리 보이기").
// 고른 장소가 한국 장소면 서버가 지역(예: 부산 › 기장군)을 알려 주고, 그대로 넣거나 [바꾸기]로 고친 지역을 보낸다.
// 사람이 보고 넣은 지역이라 출처 'user' 로 저장돼 네이버 검색어에 바로 붙고, 여행 화면의 확인 줄에 나오지 않는다.
// 해외 장소·지역을 못 받은 경우는 아무것도 보이지 않는다(서버가 지금처럼 Google 에 지역을 묻는다).
// 다른 장소를 고르면 부모가 key 를 바꿔 새로 만든다.
type Preview =
  | { state: "loading" }
  | { state: "none" }
  | { state: "ready"; region: RegionIds; label: string };

export function NewPlaceRegion({
  tripId,
  googlePlaceId,
}: {
  tripId: string;
  googlePlaceId: string;
}) {
  const [preview, setPreview] = useState<Preview>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    previewPlaceRegionAction(tripId, googlePlaceId)
      .catch(() => null)
      .then((result) => {
        if (!alive) return;
        setPreview(result ? { state: "ready", ...result } : { state: "none" });
      });
    return () => {
      alive = false;
    };
  }, [tripId, googlePlaceId]);

  if (preview.state === "none") return null;
  if (preview.state === "loading") {
    return (
      <p className="text-sm text-sub" aria-live="polite">
        지역 확인하는 중…
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <RegionField
        label={preview.label}
        region={preview.region}
        error={undefined}
        alwaysSend
      />
      <p className="text-[12px] text-sub">
        이 지역으로 넣고, 네이버 지도에서도 이 지역으로 찾아요. 다르면 바꿔
        주세요.
      </p>
    </div>
  );
}

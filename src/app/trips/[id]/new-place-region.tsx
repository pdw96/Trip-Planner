"use client";

import { useEffect, useState } from "react";
import type { RegionIds } from "@/lib/region-ids";
import { previewPlaceRegionAction } from "../place-actions";
import { RegionField, type RegionFieldDraft } from "./region-field";

// 새 장소를 넣기 전에 지역을 미리 보이는 칸(#247, 사용자 결정 2026-12-10 "넣기 전 지역 칸에 미리 보이기").
// 고른 장소가 한국 장소면 서버가 지역(예: 부산 › 기장군)을 알려 주고, 그대로 넣거나 [바꾸기]로 고친 지역을 보낸다.
// 사람이 보고 넣은 지역이라 출처 'user' 로 저장돼 네이버 검색어에 바로 붙고, 여행 화면의 확인 줄에 나오지 않는다.
// 해외 장소·지역을 못 받은 경우는 아무것도 보이지 않는다(서버가 지금처럼 Google 에 지역을 묻는다).
// 다른 장소를 고르면 부모가 key 를 바꿔 새로 만든다.
type Preview =
  | { state: "loading" }
  | { state: "none" }
  | { state: "ready"; region: RegionIds; label: string };

type Loaded = Exclude<Preview, { state: "loading" }>;

// 같은 화면에서 같은 장소를 다시 그릴 때(일정 양식의 "누구"를 바꿨다 돌아옴, 검증 오류로 돌아옴) Google 을 다시 부르지 않는다.
// 실패(null)는 담지 않아 다음에 다시 묻는다.
const cache = new Map<string, Loaded>();

// drafts: [바꾸기]로 고르던 값을 담는 곳. 이 칸이 다시 마운트돼도(일정 양식이 검증 오류로 돌아옴, "누구"를 바꿨다 돌아옴)
// 고친 지역이 처음 값으로 돌아가 그대로 저장되지 않게 되살린다. 양식 하나가 가지고(useRef) 저장하면 비운다 —
// 모듈 전체에 두면 다른 양식에서 같은 장소를 고를 때 지난 값이 펼쳐져 나왔다(#247 배포 뒤 버그).
export function NewPlaceRegion({
  tripId,
  googlePlaceId,
  error,
  drafts,
}: {
  tripId: string;
  googlePlaceId: string;
  error?: string;
  drafts?: Map<string, RegionFieldDraft>;
}) {
  const cacheKey = `${tripId}|${googlePlaceId}`;
  const [preview, setPreview] = useState<Preview>(
    () => cache.get(cacheKey) ?? { state: "loading" },
  );

  useEffect(() => {
    if (cache.has(cacheKey)) return;
    let alive = true;
    previewPlaceRegionAction(tripId, googlePlaceId)
      .catch(() => null)
      .then((result) => {
        if (result) {
          cache.set(cacheKey, { state: "ready", ...result });
        }
        if (!alive) return;
        setPreview(result ? { state: "ready", ...result } : { state: "none" });
      });
    return () => {
      alive = false;
    };
  }, [cacheKey, tripId, googlePlaceId]);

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
        error={error}
        alwaysSend
        draft={drafts?.get(googlePlaceId)}
        onDraftChange={
          drafts
            ? (draft) => {
                if (draft) drafts.set(googlePlaceId, draft);
                else drafts.delete(googlePlaceId);
              }
            : undefined
        }
      />
      <p className="text-[12px] text-sub">
        이 지역으로 넣고, 네이버 지도에서도 이 지역으로 찾아요. 다르면 바꿔
        주세요.
      </p>
    </div>
  );
}

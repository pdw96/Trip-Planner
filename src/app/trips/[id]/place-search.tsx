"use client";

import { onDemand } from "./on-demand";

import { usePlaceProvider } from "./place-provider";

const GooglePlaceSearch = onDemand(
  () => import("./google-place-search").then((m) => m.GooglePlaceSearch),
  "장소 검색",
);
const KakaoPlaceSearch = onDemand(
  () => import("./kakao-place-search").then((m) => m.KakaoPlaceSearch),
  "장소 검색",
);

// 장소 검색칸 하나(#287). 이 여행의 공급자(./place-provider)로 Google 검색칸과 카카오 검색칸 중 하나를 그린다.
// 국내 여행(카카오)에서는 Google 검색칸을 그리지 않으므로 Google 스크립트·요청이 나가지 않는다.
// Google 쪽은 지금처럼 APIProvider 안에서만 쓴다. 검색칸을 비우려면 부르는 쪽이 key 를 바꿔 새로 만든다.

export type PlacePick =
  | {
      source: "google";
      googlePlaceId: string;
      label: string;
      category: string;
    }
  | {
      source: "kakao";
      kakaoPlaceId: string;
      query: string;
      page: number;
      label: string;
      category: string;
    };

export function PlaceSearch({
  onPick,
  onError,
  ariaLabel,
}: {
  onPick: (pick: PlacePick) => void;
  // Google 검색칸만 부른다(카카오 검색칸은 실패 문구를 스스로 보인다).
  onError: (message: string) => void;
  ariaLabel?: string;
}) {
  const { provider, tripId, googleKey } = usePlaceProvider();
  if (provider === "kakao") {
    return (
      <KakaoPlaceSearch
        tripId={tripId}
        ariaLabel={ariaLabel}
        onPick={(pick) => onPick({ source: "kakao", ...pick })}
      />
    );
  }
  if (!googleKey) return null;
  return (
    <GooglePlaceSearch
      apiKey={googleKey}
      ariaLabel={ariaLabel}
      onError={onError}
      onPick={(pick) => onPick({ source: "google", ...pick })}
    />
  );
}

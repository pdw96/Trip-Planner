"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { PlaceProvider } from "@/lib/trip-kind";

// 이 여행의 장소 공급자(#287: 국내 여행은 카카오, 해외·기존 여행은 Google). 서버(page.tsx)가 trip.kind 로 정해 넘기고,
// 장소 검색칸·장소 줄처럼 공급자에 따라 갈리는 말단 컴포넌트가 읽는다. 지도 칸과 일정 칸이 함께 읽도록 여행 화면 위쪽에 둔다.
// kakaoSearch: 카카오 기능이 켜졌는지(kakaoMapsEnabled(), 서버가 한 번 계산). 꺼진 국내 여행은 검색칸을 두지 않는다
// (placeSearchAvailable). 장소·일정·카카오맵 링크는 그대로 보인다.
export type PlaceProviderValue = {
  provider: PlaceProvider;
  tripId: string;
  kakaoSearch: boolean;
  googleKey: string | null;
};

export const PlaceProviderContext = createContext<PlaceProviderValue | null>(
  null,
);

export function PlaceProviderScope({
  provider,
  tripId,
  kakaoSearch,
  googleKey,
  children,
}: PlaceProviderValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ provider, tripId, kakaoSearch, googleKey }),
    [provider, tripId, kakaoSearch, googleKey],
  );
  return <PlaceProviderContext value={value}>{children}</PlaceProviderContext>;
}

export function usePlaceProvider(): PlaceProviderValue {
  const value = useContext(PlaceProviderContext);
  // 공급자를 모르고 그리면 국내 여행에서 Google 을 부를 수 있으므로 기본값을 두지 않는다.
  if (!value) throw new Error("PlaceProviderScope 밖에서 usePlaceProvider");
  return value;
}

"use client";

import { type ComponentProps, useEffect, useRef, useState } from "react";
import { emptyStateClass, sectionTitleClass } from "@/app/ui/styles";
import { onDemand } from "./on-demand";
import { usePlaceProvider } from "./place-provider";
import { useSelectedDay } from "./selected-day";

const Panel = onDemand(
  () => import("./trip-map-panel").then((m) => m.TripMapPanel),
  "지도",
);

// 지도와 검색이 꺼진 빈 전체 보기에는 지도·동선 라이브러리가 필요 없다.
// 한 번 열린 패널은 스크롤이나 날짜 전환으로 언마운트하지 않는다.
export const prepareMap = Panel.preload;
export function TripMapPanel(props: ComponentProps<typeof Panel>) {
  const { selected } = useSelectedDay();
  const { provider, kakaoSearch } = usePlaceProvider();
  const empty =
    selected === "all" &&
    !props.maps &&
    !props.kakaoMap &&
    !props.places.length &&
    !(provider === "kakao" && kakaoSearch && !props.readOnly);
  const anchor = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // 날짜 탭으로 이동한 경우 옵저버 콜백을 기다리지 않는다.
  if (!visible && selected !== "all") setVisible(true);
  useEffect(() => {
    if (visible || empty) return;
    const node = anchor.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible, empty]);
  if (visible) return <Panel {...props} />;
  if (empty)
    return (
      <>
        <section aria-labelledby="map-heading" className="flex flex-col gap-4">
          <h2 className={sectionTitleClass} id="map-heading">
            지도
          </h2>
          <p className="text-sm text-sub">지도를 쓸 수 없어요.</p>
        </section>
        <section
          aria-labelledby="places-heading"
          className="flex flex-col gap-4"
        >
          <h2 className={sectionTitleClass} id="places-heading">
            가 볼 곳
          </h2>
          <div className={emptyStateClass}>
            <p className="text-sm text-sub">아직 넣은 장소가 없어요</p>
          </div>
        </section>
      </>
    );
  return (
    <div ref={anchor} role="status" className="min-h-16 text-sm text-sub">
      지도를 불러오는 중…
    </div>
  );
}

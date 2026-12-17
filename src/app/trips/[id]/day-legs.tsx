"use client";

import { useId, useState } from "react";
import { lineClass } from "@/lib/day-line";
import {
  type NaverOrigin,
  type NaverRule,
  NOTICES,
  type Notice,
} from "@/lib/leg-display";
import { NaverLink } from "./naver-link";
import { usePlaceProvider } from "./place-provider";

// N일차 구간 목록(지도 아래). 표시만 한다. 무엇을 보일지는 trip-map-panel 이 정한다.
// 아래 일정표 이동 줄과 내용이 겹쳐 "▸ 이동 N구간" 으로 접어 둔다(#254, 사용자 결정 2026-12-11). 알림(ⓘ)은 접지 않는다.
// 글자 모양은 일정표 이동 줄과 같다(이동 글자는 본문 색, 그날 색은 줄 앞 작은 막대, #53 §5.4 4).

export type LegRow = {
  key: string;
  fromMarker: string;
  toMarker: string;
  // 도착 장소 이름표(숙소 포함).
  toLabel: string | null;
  // null 이면 아직 이동 정보를 기다리는 중(직선 거리만 보인다).
  text: string | null;
  distanceText: string;
  // 카카오 장소(#287)가 낀 구간은 null(Google 지도 링크 없음).
  directionsUrl: string | null;
  // 네이버로 여는 도착지(#36, #134): 장소 id(잔뼈는 "item:…")와 이름표. 아니면 null.
  // 출발지(앞 장소)도 네이버로 열 수 있으면 네이버 길찾기의 출발지로 쓴다(#109 뒤). 아니면 null(현재 위치에서 출발).
  naver: {
    placeId: string;
    label: string;
    from: NaverOrigin | null;
  } | null;
};

export function DayLegs({
  dayNumber,
  rows,
  notices,
  naverMap,
}: {
  dayNumber: number;
  rows: LegRow[];
  notices: Notice[];
  naverMap: NaverRule;
}) {
  const [open, setOpen] = useState(false);
  const kakao = usePlaceProvider().provider === "kakao";
  const listId = useId();
  return (
    <div className="flex flex-col gap-2">
      {rows.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1 self-start rounded-[8px] py-1 pr-2 text-sm font-medium text-sub hover:text-foreground"
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          이동 {rows.length}구간
        </button>
      )}
      <ul
        id={listId}
        hidden={!open}
        className="flex flex-col divide-y divide-rule"
      >
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm"
          >
            <span
              aria-hidden
              className={`h-4 w-1.5 shrink-0 self-center rounded-full ${lineClass(dayNumber, "bg")}`}
            />
            <span className="min-w-0 break-words text-sub">
              {row.fromMarker} → {row.toMarker}
              {row.toLabel && ` ${row.toLabel}`}
            </span>
            <span className="font-medium">
              {row.text === null ? "불러오는 중…" : row.text}
            </span>
            <span className="tabular-nums text-sub">
              직선 {row.distanceText}
            </span>
            <span className="ml-auto flex shrink-0 gap-3">
              {row.directionsUrl !== null && (
                <a
                  href={row.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whitespace-nowrap text-sub hover:underline"
                >
                  {kakao ? "카카오맵 ↗" : "Google 지도 ↗"}
                </a>
              )}
              {row.naver && (
                <NaverLink
                  rule={naverMap}
                  placeId={row.naver.placeId}
                  label={row.naver.label}
                  from={row.naver.from}
                />
              )}
            </span>
          </li>
        ))}
      </ul>
      {notices.map((notice) => (
        <p key={notice} className="text-sm text-sub break-words">
          ⓘ {NOTICES[notice]}
        </p>
      ))}
    </div>
  );
}

"use client";

import { Fragment, useLayoutEffect, useRef } from "react";
import { lineClass } from "@/lib/day-line";
import { dateLabel } from "@/lib/schedule";
import { CalendarIcon, NextIcon, PrevIcon } from "./day-nav-icons";
import { useSelectedDay } from "./selected-day";

// 고른 칩이 줄 밖에 있으면 줄만 옮겨 가운데에 둔다. 숨은 줄(닫힌 시트)에서는 크기가 0 이라 아무 일 없다 —
// 예산 시트는 연 직후 다시 부른다.
export function centerSelectedChip(row: HTMLElement) {
  const button = row.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!button) return;
  const left = button.offsetLeft;
  const right = left + button.offsetWidth;
  if (left >= row.scrollLeft && right <= row.scrollLeft + row.clientWidth)
    return;
  row.scrollLeft = left - row.clientWidth / 2 + button.offsetWidth / 2;
}

// 달력·‹·› 버튼: [전체]와 같은 높이의 둥근 테두리 버튼. 끝 묶음에서는 disabled 로 흐리게.
const navButtonClass =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rule hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent";

// [전체] + 날마다 노선 색 동그라미(#53 설계 §5.4 4). 위 날짜 줄과 예산 시트가 함께 쓴다(#97).
export function DayChips({
  days,
  panXOnly = false,
}: {
  days: { date: string; dayNumber: number }[];
  // 세로 끌기를 브라우저가 가져가지 않게(예산 시트의 쓸어내리기). touch-action 은 가장 가까운 스크롤 영역(이 줄)까지만
  // 조상과 합쳐지므로 바깥에 줘서는 칩 위에서 시작한 끌기에 듣지 않는다. 위 날짜 줄에서는 페이지 세로 스크롤을 막으므로 끈다.
  panXOnly?: boolean;
}) {
  const { selected, select, week, moveWeek, openDayPicker, inView } =
    useSelectedDay();
  const rowRef = useRef<HTMLFieldSetElement>(null);

  // 고른 날(처음에는 여행 중이면 오늘)이 줄 밖에 있으면 줄만 옮겨 가운데에 둔다. 예산 표에서 날을 골라도 따라온다.
  // scrollIntoView 는 페이지도 움직이므로 쓰지 않는다.
  // 묶음이 바뀌어도 다시 맞춘다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 고른 날·묶음이 바뀔 때마다 맞춘다
  useLayoutEffect(() => {
    if (rowRef.current) centerSelectedChip(rowRef.current);
  }, [selected, week?.index]);

  const allActive = selected === "all";
  return (
    <fieldset
      ref={rowRef}
      className={`relative -mx-1 flex min-w-0 items-center gap-2 overflow-x-auto px-1 py-2 ${panXOnly ? "touch-pan-x" : ""}`}
    >
      <legend className="sr-only">날짜 고르기</legend>
      <button
        type="button"
        onClick={() => select("all")}
        aria-pressed={allActive}
        title="모든 장소"
        className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
          allActive
            ? "bg-foreground text-on-ink"
            : "border border-rule hover:bg-surface"
        }`}
      >
        전체
      </button>
      {week && (
        <>
          <button
            type="button"
            onClick={openDayPicker}
            aria-label="날짜 고르기"
            title="날짜 고르기"
            className={navButtonClass}
          >
            <CalendarIcon />
          </button>
          <button
            type="button"
            onClick={() => moveWeek(-1)}
            disabled={week.index === 0}
            aria-label="이전 7일"
            title="이전 7일"
            className={navButtonClass}
          >
            <PrevIcon />
          </button>
        </>
      )}
      {days
        .filter((d) => inView(d.date))
        .map((d) => {
          const active = d.date === selected;
          return (
            <Fragment key={d.date}>
              <button
                type="button"
                onClick={() => select(d.date)}
                aria-pressed={active}
                aria-label={`${d.dayNumber}일차 ${dateLabel(d.date, false)}`}
                className={`size-9 shrink-0 rounded-full text-sm font-bold text-on-line tabular-nums ${lineClass(d.dayNumber, "bg")} ${
                  active
                    ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
                    : "opacity-45 hover:opacity-80"
                }`}
              >
                {d.dayNumber}
              </button>
              {active && (
                <span className="shrink-0 pr-1 text-sm whitespace-nowrap text-sub">
                  {dateLabel(d.date, false)}
                </span>
              )}
            </Fragment>
          );
        })}
      {week && (
        <button
          type="button"
          onClick={() => moveWeek(1)}
          disabled={week.index === week.count - 1}
          aria-label="다음 7일"
          title="다음 7일"
          className={navButtonClass}
        >
          <NextIcon />
        </button>
      )}
    </fieldset>
  );
}

"use client";

import { Fragment, useLayoutEffect, useRef } from "react";
import { lineClass } from "@/lib/day-line";
import { dateLabel, shortDateLabel } from "@/lib/schedule";
import { CalendarIcon, NextIcon, PrevIcon } from "./day-nav-icons";
import { prepareMap } from "./map-loader";
import { useSelectedDay } from "./selected-day";

// 고른 칩이 줄 밖에 있으면 줄만 옮겨 가운데에 둔다. 숨은 줄(닫힌 시트)에서는 크기가 0 이라 아무 일 없다 —
// 예산 시트는 연 직후 다시 부른다. 긴 여행의 ‹ › 는 양끝에 붙어 칩을 덮을 수 있으니 그 폭만큼 안쪽을 본다.
// 칩 오른쪽의 날짜 글자까지 한 덩이로 본다 — 칩만 보면 날짜가 › 아래에 남는다(#281).
export function centerSelectedChip(row: HTMLElement) {
  const button = row.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!button) return;
  const date = row.querySelector<HTMLElement>("[data-selected-date]");
  const left = button.offsetLeft;
  const right = date
    ? date.offsetLeft + date.offsetWidth
    : left + button.offsetWidth;
  const inset =
    row.querySelector<HTMLElement>("[data-edge-nav]")?.offsetWidth ?? 0;
  if (
    left >= row.scrollLeft + inset &&
    right <= row.scrollLeft + row.clientWidth - inset
  )
    return;
  row.scrollLeft = (left + right) / 2 - row.clientWidth / 2;
}

// 달력·‹·› 버튼: [전체]와 같은 높이의 둥근 테두리 버튼. 끝 묶음에서는 disabled 로 흐리게.
// ‹ › 는 줄 양끝에 붙인다(sticky): 휴대폰 폭에서는 칩 줄이 넘쳐 › 가 줄 밖으로 밀린다(#119, 375px 확인).
// 붙는 감싸개에 바탕색을 둔다 — disabled 버튼은 반투명이라 그 아래로 지나가는 칩이 비친다. 감싸개는 줄의 안쪽 여백(px-1)까지
// 덮도록 4px(-left-1·-right-1) 바깥에 붙이고, 같은 만큼 음수 여백으로 제자리 간격을 지킨다.
const edgeNavClass = "sticky z-10 flex shrink-0 bg-background";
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
            onClick={() => openDayPicker()}
            aria-label="날짜 고르기"
            title="날짜 고르기"
            className={navButtonClass}
          >
            <CalendarIcon />
          </button>
          <span data-edge-nav className={`${edgeNavClass} -left-1 -ml-1 px-1`}>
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
          </span>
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
                onPointerEnter={prepareMap}
                onFocus={prepareMap}
                onPointerDown={prepareMap}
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
                <span
                  data-selected-date
                  className="shrink-0 text-sm whitespace-nowrap text-sub"
                >
                  {shortDateLabel(d.date)}
                </span>
              )}
            </Fragment>
          );
        })}
      {week && (
        <span
          data-edge-nav
          className={`${edgeNavClass} -right-1 -mr-1 ml-auto px-1`}
        >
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
        </span>
      )}
    </fieldset>
  );
}

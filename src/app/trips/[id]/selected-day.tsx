"use client";

// 왜 있나: 날짜 줄·지도 칸·예산·일정·아래 예산 줄이 같은 "고른 날"을 읽는다(#53 설계 §5.4.1).
// 페이지 안 상태로만 둔다(주소·DB 에 저장하지 않음). 고른 날이 여행 기간에서 사라지면 [전체]로 본다.

import { createContext, use, useEffect, useRef, useState } from "react";
import {
  resolveSelection,
  type VisibleWeek,
  visibleWeek,
  weekOfDate,
} from "@/lib/trip-dates";
import { DayPickerSheet } from "./day-picker-sheet";

type SelectedDay = {
  // "all" 또는 여행 기간 안 날짜.
  selected: string;
  select: (value: string) => void;
  // 이미 고른 값을 다시 고를 때마다 1 늘어난다(지도 칸이 그날 구간을 다시 묻는다).
  reselectCount: number;
  // 긴 여행(15일 이상)에서 지금 보이는 7일 묶음. 짧은 여행이면 null.
  week: VisibleWeek | null;
  // [전체]면 묶음만, 날짜를 고른 중이면 새 묶음의 첫날을 고른다. 범위 밖이면 아무 일 없다.
  moveWeek: (delta: -1 | 1) => void;
  // scrollToPick: 고른 날의 칸으로 스크롤하고 제목에 초점을 준다(아래 '다른 날 고르기'에서 열 때).
  openDayPicker: (scrollToPick?: boolean) => void;
  // 짧은 여행이면 늘 true, 긴 여행이면 보이는 묶음 안의 날짜인지.
  inView: (date: string) => boolean;
};

const SelectedDayContext = createContext<SelectedDay | null>(null);

export function SelectedDayProvider({
  startDate,
  endDate,
  initial,
  today,
  children,
}: {
  startDate: string;
  endDate: string;
  initial: string;
  today: string;
  children: React.ReactNode;
}) {
  const [raw, setRaw] = useState(initial);
  const [reselectCount, setReselectCount] = useState(0);
  const selected = resolveSelection(raw, startDate, endDate);
  // [전체]로 돌아가도 같은 묶음이 남도록 묶음 번호를 따로 쥔다(날짜를 고르면 그날의 묶음으로 따라간다).
  const [rawWeek, setRawWeek] = useState(() => {
    const first = resolveSelection(initial, startDate, endDate);
    return first === "all" ? 0 : weekOfDate(startDate, first);
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  // 아래 줄에서 연 달력이면 고른 뒤 그날 칸으로 간다. 닫기만 하면 버린다.
  const scrollOnPick = useRef(false);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const week = visibleWeek(startDate, endDate, selected, rawWeek);
  // 달력이 열린 채 여행이 짧아져 묶음이 없어지면 닫힘으로 되돌려, 나중에 다시 길어져도 저절로 열리지 않게 한다.
  if (!week && pickerOpen) setPickerOpen(false);
  // raw 는 늘 고른 값으로 둔다(기간에서 사라진 옛 날짜가 남아 있다가 날짜를 되돌리면 그날로 튀지 않게).
  function select(value: string) {
    if (value === selected) setReselectCount((n) => n + 1);
    setRaw(value);
    if (value !== "all" && value >= startDate && value <= endDate)
      setRawWeek(weekOfDate(startDate, value));
  }
  function moveWeek(delta: -1 | 1) {
    if (!week) return;
    const next = week.index + delta;
    if (next < 0 || next >= week.count) return;
    if (selected === "all") {
      setRawWeek(next);
      return;
    }
    // 날짜를 고른 중이면 새 묶음의 첫날을 고른다.
    const target = visibleWeek(startDate, endDate, "all", next);
    if (target) select(target.firstDate);
  }
  // 고른 날의 칸이 보이게 그려진 뒤(커밋 뒤)에 스크롤한다. 숨은 칸은 스크롤이 먹지 않는다.
  useEffect(() => {
    if (!scrollTarget) return;
    setScrollTarget(null);
    document
      .getElementById(`day-${scrollTarget}`)
      ?.scrollIntoView({ block: "start" });
    document.getElementById(`day-${scrollTarget}-heading`)?.focus();
  }, [scrollTarget]);
  function inView(date: string) {
    return !week || (date >= week.firstDate && date <= week.lastDate);
  }
  return (
    <SelectedDayContext
      value={{
        selected,
        select,
        reselectCount,
        week,
        moveWeek,
        openDayPicker: (scrollToPick = false) => {
          scrollOnPick.current = scrollToPick;
          setPickerOpen(true);
        },
        inView,
      }}
    >
      {children}
      {/* 예산 시트 밖에 둔다: React 이벤트가 그 시트의 끌기·닫기 처리로 번지지 않게. */}
      {week && (
        <DayPickerSheet
          open={pickerOpen}
          startDate={startDate}
          endDate={endDate}
          today={today}
          selected={selected}
          fallbackDate={week.firstDate}
          onPick={(date) => {
            select(date);
            if (scrollOnPick.current) setScrollTarget(date);
          }}
          onClose={() => {
            scrollOnPick.current = false;
            setPickerOpen(false);
          }}
        />
      )}
    </SelectedDayContext>
  );
}

export function useSelectedDay(): SelectedDay {
  const value = use(SelectedDayContext);
  if (!value) throw new Error("SelectedDayProvider 안에서만 쓸 수 있어요.");
  return value;
}

// value 가 "all" 이면 [전체]일 때만, 날짜면 [전체]이면서 (긴 여행이면) 보이는 7일 묶음 안이거나, 그날을 골랐을 때 보인다.
// 감출 때도 그린다(hidden): 열린 입력칸·끌기 상태가 날짜를 오가도 남게.
export function ShownWhen({
  value,
  children,
}: {
  value: string;
  children: React.ReactNode;
}) {
  const { selected, inView } = useSelectedDay();
  const shown =
    selected === value ||
    (selected === "all" && (value === "all" || inView(value)));
  // 처음 보이기 전에는 편집기 트리를 만들지 않는다. 열었던 날짜는 상태를 유지한다.
  const [mounted, setMounted] = useState(shown);
  if (shown && !mounted) setMounted(true);
  return <div hidden={!shown}>{(mounted || shown) && children}</div>;
}

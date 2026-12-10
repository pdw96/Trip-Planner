"use client";

// 왜 있나: 긴 여행의 [전체]는 7일 묶음만 보여 주니, 일정 칸 맨 아래에서 바로 다음 묶음으로 넘어가게 한다(#119 설계 §3.5).
import { useEffect, useRef } from "react";
import { buttonClass } from "@/app/ui/styles";
import { CalendarIcon, NextIcon, PrevIcon } from "./day-nav-icons";
import { useSelectedDay } from "./selected-day";

export function WeekFooter() {
  const { selected, week, moveWeek, openDayPicker } = useSelectedDay();
  // 이 줄에서 묶음을 옮겼을 때만 스크롤한다(칩·달력으로 바뀔 때는 그대로).
  const scrollAfter = useRef(false);
  const firstDate = week?.firstDate;
  useEffect(() => {
    if (!scrollAfter.current || !firstDate) return;
    scrollAfter.current = false;
    // 새 묶음의 날짜 칸이 그려진 뒤에야 보이니 커밋 뒤에 간다.
    document
      .getElementById(`day-${firstDate}`)
      ?.scrollIntoView({ block: "start" });
  }, [firstDate]);

  if (!week || selected !== "all") return null;
  function move(delta: -1 | 1) {
    scrollAfter.current = true;
    moveWeek(delta);
  }
  const range =
    week.firstDay === week.lastDay
      ? `${week.firstDay}일차`
      : `${week.firstDay}~${week.lastDay}일차`;
  const button = `${buttonClass("secondary", "small")} gap-1`;
  return (
    <div className="flex flex-col gap-2 border-t border-rule pt-3">
      <p className="text-sm text-sub">{range}를 보고 있어요</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          disabled={week.index === 0}
          onClick={() => move(-1)}
        >
          <PrevIcon />
          이전 7일
        </button>
        <button
          type="button"
          className={button}
          disabled={week.index === week.count - 1}
          onClick={() => move(1)}
        >
          다음 7일
          <NextIcon />
        </button>
        <button
          type="button"
          className={button}
          onClick={() => openDayPicker(true)}
        >
          <CalendarIcon />
          다른 날 고르기
        </button>
      </div>
    </div>
  );
}

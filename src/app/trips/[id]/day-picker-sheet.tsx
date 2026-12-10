"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  monthCells,
  monthsInRange,
  monthTitle,
  weekdayName,
} from "@/lib/calendar";
import { isOnBackdrop, lockPageScroll } from "./sheet-dialog";

// 긴 여행(#119)에서 날짜 하나를 바로 고르는 달력 시트. 여행 기간의 달만 보여 주고 기간 밖 칸은 막는다.
// Provider 가 그린다: 예산 시트 <dialog> 안에 두면 React 이벤트가 그 시트의 끌기·닫기 처리로 번진다.

const WEEKDAY_HEADER = ["일", "월", "화", "수", "목", "금", "토"];

type Props = {
  open: boolean;
  startDate: string;
  endDate: string;
  today: string;
  selected: string;
  // 처음 스크롤할 달의 기준(고른 날이 없을 때).
  fallbackDate: string;
  onPick: (date: string) => void;
  onClose: () => void;
};

export function DayPickerSheet({
  open,
  startDate,
  endDate,
  today,
  selected,
  fallbackDate,
  onPick,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // 열릴 때의 값만 쓴다(고른 뒤 값이 바뀌어도 effect 가 다시 돌지 않게).
  const scrollToRef = useRef("");
  scrollToRef.current = selected === "all" ? fallbackDate : selected;

  // open 이 켜지면 모달로 열고, 꺼지거나 사라지면 닫는다(Esc 는 브라우저가 닫고 close 이벤트로 알린다).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // 자식 effect 는 부모보다 먼저 돌아 아직 닫힌(display:none) 때라 offsetTop 이 0 이다. 연 직후 여기서 스크롤한다.
    const list = dialog.querySelector<HTMLElement>("[data-month-list]");
    const month = list?.querySelector<HTMLElement>(
      `[data-month="${scrollToRef.current.slice(0, 7)}"]`,
    );
    if (list && month) list.scrollTop = month.offsetTop;
    const unlock = lockPageScroll();
    return () => {
      unlock();
      if (dialog.open) dialog.close();
    };
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: 바깥(backdrop) 클릭 닫기. 키보드는 dialog 기본 동작(Esc)으로 닫힌다
    <dialog
      ref={dialogRef}
      aria-labelledby="day-picker-title"
      onClose={onClose}
      onClick={(e) => {
        if (isOnBackdrop(e)) onClose();
      }}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none flex-col rounded-t-3xl bg-background p-0 text-foreground backdrop:bg-foreground/30 open:flex sm:m-auto sm:max-h-[80dvh] sm:max-w-md sm:rounded-3xl"
    >
      {open && (
        <Sheet
          startDate={startDate}
          endDate={endDate}
          today={today}
          selected={selected}
          onPick={(date) => {
            // 이미 고른 날이면 다시 고르지 않는다(지도 칸이 그날 구간을 다시 묻지 않게).
            if (date !== selected) onPick(date);
            onClose();
          }}
          onClose={onClose}
        />
      )}
    </dialog>
  );
}

function Sheet({
  startDate,
  endDate,
  today,
  selected,
  onPick,
  onClose,
}: {
  startDate: string;
  endDate: string;
  today: string;
  selected: string;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const months = useMemo(
    () =>
      monthsInRange({
        first: toYearMonth(startDate),
        last: toYearMonth(endDate),
      }),
    [startDate, endDate],
  );

  return (
    <>
      <div className="flex flex-col gap-3 border-b border-rule px-5 pt-5 pb-3">
        <div className="flex items-center justify-between">
          <h2 id="day-picker-title" className="text-lg font-bold">
            날짜 고르기
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex size-9 items-center justify-center rounded-[8px] text-xl hover:bg-surface"
          >
            ✕
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-sm text-sub">
          {WEEKDAY_HEADER.map((name, i) => (
            <span key={name} className={i === 0 ? "text-danger" : undefined}>
              {name}
            </span>
          ))}
        </div>
      </div>

      <div
        data-month-list
        className="relative min-h-0 flex-1 overflow-y-auto px-3 pb-4"
      >
        {months.map((ym) => {
          const key = monthTitle(ym).replace(".", "-");
          return (
            <section key={key} data-month={key} className="pt-5 pb-2">
              <h3 className="mb-2 text-center font-semibold">
                {monthTitle(ym)}
              </h3>
              <div className="grid grid-cols-7 gap-y-1">
                {monthCells(ym).map((cell, i) =>
                  cell ? (
                    <DayButton
                      key={cell.date}
                      date={cell.date}
                      day={cell.day}
                      weekday={cell.weekday}
                      today={today}
                      picked={cell.date === selected}
                      disabled={cell.date < startDate || cell.date > endDate}
                      onPick={onPick}
                    />
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: 앞쪽 빈칸은 순서만 있다
                    <span key={`blank-${i}`} />
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function toYearMonth(date: string) {
  const [year, month] = date.split("-").map(Number);
  return { year, month };
}

function DayButton({
  date,
  day,
  weekday,
  today,
  picked,
  disabled,
  onPick,
}: {
  date: string;
  day: number;
  weekday: number;
  today: string;
  picked: boolean;
  disabled: boolean;
  onPick: (date: string) => void;
}) {
  const [y, m, d] = date.split("-").map(Number);
  const label = `${y}년 ${m}월 ${d}일 ${weekdayName(date)}요일`;
  return (
    <div className="flex h-14 items-start justify-center">
      <button
        type="button"
        onClick={() => onPick(date)}
        aria-label={label}
        aria-pressed={picked}
        disabled={disabled}
        className={`flex h-14 w-12 flex-col items-center justify-center rounded-[10px] ${
          picked
            ? "bg-foreground text-on-ink"
            : weekday === 0
              ? "text-danger"
              : ""
        } ${date === today ? "font-bold underline underline-offset-4" : ""} ${disabled ? "opacity-30" : ""}`}
      >
        <span>{day}</span>
      </button>
    </div>
  );
}

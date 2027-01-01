"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  errorTextClass,
  fieldClass,
  primaryButtonClass,
} from "@/app/ui/styles";
import {
  type CalendarRange,
  focusDateFor,
  formatSelection,
  initialMonth,
  initialSelection,
  monthGrid,
  monthInRange,
  moveFocus,
  nextSelection,
  type Selection,
  selectedMonths,
  shiftMonth,
  weekdayName,
  type YearMonth,
  yearMonthOf,
  yearsInRange,
} from "@/lib/calendar";
import { lastAllowedEnd } from "@/lib/trip-input";

// 한 달씩 보이는 달력에서 시작일과 끝일을 차례로 고른다(#23: Windows 달력처럼 달·연도 화면으로 줌).
// 고른 값은 숨은 입력(startDate, endDate)으로 양식에 실리고, 검증은 여전히 서버가 한다.

const WEEKDAY_HEADER = ["일", "월", "화", "수", "목", "금", "토"];
const NO_HOLIDAYS: ReadonlySet<string> = new Set();

type Props = {
  startDate: string;
  endDate: string;
  today: string;
  range: CalendarRange;
  holidays: Promise<string[]>;
  error: string | undefined;
};

export function DateRangePicker({
  startDate,
  endDate,
  today,
  range,
  holidays,
  error,
}: Props) {
  const [applied, setApplied] = useState({ startDate, endDate });
  const [draft, setDraft] = useState<Selection>({ start: null, end: null });
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const summary = formatSelection(
    initialSelection(applied.startDate, applied.endDate),
    today,
  );
  const fieldId = useId();
  const errorId = useId();
  const titleId = useId();

  function openPicker() {
    setDraft(initialSelection(applied.startDate, applied.endDate));
    setOpen(true);
    dialogRef.current?.showModal();
  }

  function apply() {
    if (!draft.start || !draft.end) return;
    setApplied({ startDate: draft.start, endDate: draft.end });
    dialogRef.current?.close();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-[13px] font-semibold">
        여행 날짜
      </label>
      <button
        id={fieldId}
        type="button"
        onClick={openPicker}
        aria-haspopup="dialog"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full ${fieldClass} text-left`}
      >
        {summary || <span className="text-sub">날짜를 선택해 주세요</span>}
      </button>
      <input type="hidden" name="startDate" value={applied.startDate} />
      <input type="hidden" name="endDate" value={applied.endDate} />
      {error && (
        <p id={errorId} role="alert" className={errorTextClass}>
          {error}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: 바깥(backdrop) 클릭 닫기. 키보드는 dialog 기본 동작(Esc)으로 닫힌다 */}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          // 바깥(backdrop)을 누르면 아무것도 바꾸지 않고 닫는다.
          if (e.target === dialogRef.current) dialogRef.current.close();
        }}
        className="m-0 mt-auto max-h-[85dvh] w-full max-w-none flex-col rounded-t-3xl bg-background p-0 text-foreground backdrop:bg-black/50 open:flex sm:m-auto sm:max-h-[80dvh] sm:max-w-md sm:rounded-3xl"
      >
        {open && (
          <PickerSheet
            titleId={titleId}
            draft={draft}
            today={today}
            range={range}
            holidays={holidays}
            onPick={(date) => setDraft((sel) => nextSelection(sel, date))}
            onApply={apply}
            onClose={() => dialogRef.current?.close()}
          />
        )}
      </dialog>
    </div>
  );
}

type View = "day" | "month" | "year";
type Point = { x: number; y: number };
type TransitionKind = "in" | "out" | "next" | "prev";
type Pending = { kind: TransitionKind; origin: Point | null; snapshot: Node };

const EASE = "cubic-bezier(.2,.7,.2,1)";
const SWIPE_MIN_PX = 50;

// 화면이 바뀔 때의 움직임(#23 설계 §4.2). 떠나는 화면은 복사본을 잠깐 겹쳐 두고 지운다.
function runTransition(
  content: HTMLElement,
  ghostLayer: HTMLElement,
  { kind, origin, snapshot }: Pending,
) {
  for (const a of content.getAnimations()) a.cancel();
  const ghost = snapshot as HTMLElement;
  ghostLayer.replaceChildren(ghost);
  const o = origin ? `${origin.x}px ${origin.y}px` : "50% 50%";
  ghost.style.transformOrigin = o;
  content.style.transformOrigin = o;

  let from: Keyframe[];
  let to: Keyframe[];
  if (kind === "in" || kind === "out") {
    const [gone, come] = kind === "in" ? [1.8, 0.4] : [0.4, 1.8];
    from = [
      { transform: "scale(1)", opacity: 1 },
      { transform: `scale(${gone})`, opacity: 0 },
    ];
    to = [
      { transform: `scale(${come})`, opacity: 0 },
      { transform: "scale(1)", opacity: 1 },
    ];
  } else {
    const k = kind === "next" ? 1 : -1;
    from = [
      { transform: "translateX(0)", opacity: 1 },
      { transform: `translateX(${-35 * k}%)`, opacity: 0 },
    ];
    to = [
      { transform: `translateX(${35 * k}%)`, opacity: 0 },
      { transform: "translateX(0)", opacity: 1 },
    ];
  }
  const zoom = kind === "in" || kind === "out";
  ghost.animate(from, {
    duration: zoom ? 220 : 300,
    easing: EASE,
    fill: "forwards",
  }).onfinish = () => {
    if (ghost.parentNode === ghostLayer) ghostLayer.replaceChildren();
  };
  content.animate(to, { duration: 300, easing: EASE, fill: "backwards" });
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function PickerSheet({
  titleId,
  draft,
  today,
  range,
  holidays,
  onPick,
  onApply,
  onClose,
}: {
  titleId: string;
  draft: Selection;
  today: string;
  range: CalendarRange;
  holidays: Promise<string[]>;
  onPick: (date: string) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const summary = formatSelection(draft, today);
  const complete = draft.start !== null && draft.end !== null;

  // 공휴일은 도착하면 표시만 덧칠한다. 달력을 다시 그리면 키보드 포커스가 사라진다(#120).
  const [holidaySet, setHolidaySet] =
    useState<ReadonlySet<string>>(NO_HOLIDAYS);
  useEffect(() => {
    let live = true;
    holidays.then(
      (list) => {
        if (live) setHolidaySet(new Set(list));
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [holidays]);

  const [view, setView] = useState<View>("day");
  const [cur, setCur] = useState<YearMonth>(() => initialMonth(draft, today));
  const [focusDate, setFocusDate] = useState(() =>
    focusDateFor(initialMonth(draft, today), draft, today),
  );

  const wrapRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);
  // 그린 뒤 포커스를 둘 곳: 날짜 칸("date") 또는 달·연도 화면의 보던 칸("current").
  const focusTarget = useRef<"date" | "current" | null>("date");
  const swipeStart = useRef<Point | null>(null);

  function pointIn(el: Element): Point | null {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const r = el.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    return {
      x: r.left + r.width / 2 - w.left,
      y: r.top + r.height / 2 - w.top,
    };
  }

  function beginTransition(kind: TransitionKind, origin: Point | null = null) {
    const content = contentRef.current;
    if (!content || reducedMotion()) return;
    pending.current = {
      kind,
      origin,
      snapshot: content.cloneNode(true),
    };
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 화면(view·달)이 바뀐 뒤에만 움직임과 포커스를 건다
  useLayoutEffect(() => {
    const content = contentRef.current;
    const p = pending.current;
    pending.current = null;
    if (content && ghostRef.current && p) {
      if (p.kind === "out") {
        const current = content.querySelector("[data-current]");
        p.origin = current ? pointIn(current) : null;
      }
      runTransition(content, ghostRef.current, p);
    }
    const target = focusTarget.current;
    focusTarget.current = null;
    if (!content || !target) return;
    const el =
      target === "date"
        ? content.querySelector<HTMLElement>(`[data-date="${focusDate}"]`)
        : content.querySelector<HTMLElement>("[data-current]");
    el?.focus({ preventScroll: true });
    if (target === "current") el?.scrollIntoView({ block: "nearest" });
  }, [view, cur]);

  function goMonth(delta: number) {
    const next = shiftMonth(cur, delta);
    if (!monthInRange(next, range)) return;
    beginTransition(delta > 0 ? "next" : "prev");
    setCur(next);
    setFocusDate(focusDateFor(next, draft, today));
  }

  function goYear(delta: number) {
    const year = cur.year + delta;
    if (year < range.first.year || year > range.last.year) return;
    beginTransition(delta > 0 ? "next" : "prev");
    setCur(clampToRange({ year, month: cur.month }, range));
  }

  function zoomOut() {
    if (view === "year") return;
    beginTransition("out");
    focusTarget.current = "current";
    setView(view === "day" ? "month" : "year");
  }

  function pickMonth(month: number, el: Element) {
    const ym = { year: cur.year, month };
    beginTransition("in", pointIn(el));
    focusTarget.current = "date";
    setCur(ym);
    setFocusDate(focusDateFor(ym, draft, today));
    setView("day");
  }

  function pickYear(year: number, el: Element) {
    beginTransition("in", pointIn(el));
    focusTarget.current = "current";
    setCur(clampToRange({ year, month: cur.month }, range));
    setView("month");
  }

  function onGridKey(e: React.KeyboardEvent) {
    if (!(e.target instanceof HTMLElement) || !e.target.dataset.date) return;
    const next = moveFocus(focusDate, e.key, e.shiftKey, range);
    if (next === null) return;
    e.preventDefault();
    const ym = yearMonthOf(next);
    setFocusDate(next);
    if (ym.year !== cur.year || ym.month !== cur.month) {
      beginTransition(next > focusDate ? "next" : "prev");
      focusTarget.current = "date";
      setCur(ym);
    } else {
      contentRef.current
        ?.querySelector<HTMLElement>(`[data-date="${next}"]`)
        ?.focus();
    }
  }

  function onTouchEnd(e: React.TouchEvent) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || view !== "day") return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      goMonth(dx < 0 ? 1 : -1);
    }
  }

  const prevDisabled =
    view === "day"
      ? !monthInRange(shiftMonth(cur, -1), range)
      : view === "month"
        ? cur.year - 1 < range.first.year
        : true;
  const nextDisabled =
    view === "day"
      ? !monthInRange(shiftMonth(cur, 1), range)
      : view === "month"
        ? cur.year + 1 > range.last.year
        : true;
  const [prevLabel, nextLabel] =
    view === "day" ? ["지난달", "다음 달"] : ["작년", "내년"];
  const titleText =
    view === "day"
      ? `${cur.year}년 ${cur.month}월`
      : view === "month"
        ? `${cur.year}년`
        : `${range.first.year} – ${range.last.year}`;

  return (
    <>
      <div className="flex flex-col gap-2 px-5 pt-5">
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-bold">
            여행 날짜 선택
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
        <p aria-live="polite" className="min-h-6 font-medium">
          {summary || "시작 날짜를 골라 주세요"}
          {draft.start && !draft.end && (
            <span className="ml-2 text-sm text-sub">끝 날짜를 골라 주세요</span>
          )}
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between pt-3 pr-3 pb-2 pl-5">
          {view === "year" ? (
            <span className="py-1.5 text-[17px] font-semibold">
              {titleText}
            </span>
          ) : (
            <button
              type="button"
              onClick={zoomOut}
              aria-label={`${titleText}, ${view === "day" ? "달" : "연도"} 고르기`}
              className="-ml-2 flex items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[17px] font-semibold hover:bg-surface"
            >
              {titleText}
              <span aria-hidden="true" className="text-[11px] text-sub">
                ▾
              </span>
            </button>
          )}
          <p aria-live="polite" className="sr-only">
            {titleText}
          </p>
          <div className="flex">
            <ArrowButton
              label={prevLabel}
              disabled={prevDisabled}
              onClick={() => (view === "day" ? goMonth(-1) : goYear(-1))}
              d="M15 5l-7 7 7 7"
            />
            <ArrowButton
              label={nextLabel}
              disabled={nextDisabled}
              onClick={() => (view === "day" ? goMonth(1) : goYear(1))}
              d="M9 5l7 7-7 7"
            />
          </div>
        </div>

        <div ref={wrapRef} className="relative h-78 overflow-hidden px-3.5">
          <div ref={contentRef} className="h-full">
            {view === "day" ? (
              <DayGrid
                ym={cur}
                draft={draft}
                today={today}
                holidays={holidaySet}
                focusDate={focusDate}
                onPick={(date) => {
                  setFocusDate(date);
                  onPick(date);
                }}
                onKeyDown={onGridKey}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  swipeStart.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={onTouchEnd}
              />
            ) : view === "month" ? (
              <MonthPicker
                year={cur.year}
                current={cur.month}
                range={range}
                today={today}
                selected={selectedMonths(draft)}
                onPick={pickMonth}
              />
            ) : (
              <YearPicker
                current={cur.year}
                range={range}
                today={today}
                selected={selectedMonths(draft)}
                onPick={pickYear}
              />
            )}
          </div>
          <div
            ref={ghostRef}
            inert
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3.5 inset-y-0"
          />
        </div>
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={onApply}
          disabled={!complete}
          className={`${primaryButtonClass} w-full`}
        >
          적용하기
        </button>
      </div>
    </>
  );
}

// 연도를 옮겼을 때 그 해의 같은 달이 범위 밖이면 범위 끝 달로.
function clampToRange(ym: YearMonth, range: CalendarRange): YearMonth {
  if (monthInRange(ym, range)) return ym;
  return ym.year <= range.first.year ? range.first : range.last;
}

function ArrowButton({
  label,
  disabled,
  onClick,
  d,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  d: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-9 items-center justify-center rounded-[8px] hover:bg-surface disabled:opacity-25 disabled:hover:bg-transparent"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-[18px] fill-none stroke-current stroke-[2.2]"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={d} />
      </svg>
    </button>
  );
}

const pickTileClass =
  "relative rounded-[10px] text-[15px] tabular-nums hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent";

function tileState(isCurrent: boolean, isToday: boolean): string {
  if (isCurrent) return "bg-foreground text-on-ink hover:bg-foreground";
  if (isToday)
    return "font-semibold shadow-[inset_0_0_0_1.5px_var(--field-line)]";
  return "";
}

function SelectedDot() {
  return (
    <span
      aria-hidden="true"
      className="absolute bottom-2.5 left-1/2 size-[5px] -translate-x-1/2 rounded-full bg-current"
    />
  );
}

function MonthPicker({
  year,
  current,
  range,
  today,
  selected,
  onPick,
}: {
  year: number;
  current: number;
  range: CalendarRange;
  today: string;
  selected: string[];
  onPick: (month: number, el: Element) => void;
}) {
  return (
    <div className="grid h-full grid-cols-3 grid-rows-4 gap-1.5 pt-1 pb-3">
      {Array.from({ length: 12 }, (_, i) => {
        const month = i + 1;
        const key = `${year}-${String(month).padStart(2, "0")}`;
        const has = selected.includes(key);
        return (
          <button
            key={month}
            type="button"
            data-current={month === current || undefined}
            disabled={!monthInRange({ year, month }, range)}
            onClick={(e) => onPick(month, e.currentTarget)}
            aria-label={`${year}년 ${month}월${has ? ", 고른 날짜 있음" : ""}`}
            className={`${pickTileClass} ${tileState(month === current, today.startsWith(key))}`}
          >
            {month}월{has && <SelectedDot />}
          </button>
        );
      })}
    </div>
  );
}

function YearPicker({
  current,
  range,
  today,
  selected,
  onPick,
}: {
  current: number;
  range: CalendarRange;
  today: string;
  selected: string[];
  onPick: (year: number, el: Element) => void;
}) {
  const years = yearsInRange(range);
  const withSelection = new Set(selected.map((key) => key.slice(0, 4)));
  return (
    <div className="grid h-full auto-rows-[4.25rem] grid-cols-3 content-start gap-1.5 overflow-y-auto pt-1 pb-3">
      {years.map((year) => (
        <button
          key={year}
          type="button"
          data-current={year === current || undefined}
          onClick={(e) => onPick(year, e.currentTarget)}
          aria-label={`${year}년${withSelection.has(String(year)) ? ", 고른 날짜 있음" : ""}`}
          className={`${pickTileClass} ${tileState(year === current, today.startsWith(String(year)))}`}
        >
          {year}
          {withSelection.has(String(year)) && <SelectedDot />}
        </button>
      ))}
    </div>
  );
}

function DayGrid({
  ym,
  draft,
  today,
  holidays,
  focusDate,
  onPick,
  onKeyDown,
  onTouchStart,
  onTouchEnd,
}: {
  ym: YearMonth;
  draft: Selection;
  today: string;
  holidays: ReadonlySet<string>;
  focusDate: string;
  onPick: (date: string) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
}) {
  // 시작일만 골랐을 때는 365일째 뒤 날짜를 끝으로 못 고른다. 시작보다 앞(새 시작)은 그대로 누를 수 있다.
  const limit =
    draft.start !== null && draft.end === null
      ? lastAllowedEnd(draft.start)
      : null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 날짜 버튼들의 방향키·밀기를 한곳에서 받는다
    <div
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="touch-pan-y"
    >
      <div className="grid h-7 grid-cols-7 items-center text-center text-xs text-sub">
        {WEEKDAY_HEADER.map((name, i) => (
          <span key={name} className={i === 0 ? "text-danger" : undefined}>
            {name}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 grid-rows-6 gap-1">
        {monthGrid(ym).map((cell, i) =>
          cell ? (
            <DayButton
              key={cell.date}
              date={cell.date}
              day={cell.day}
              weekday={cell.weekday}
              draft={draft}
              today={today}
              holiday={holidays.has(cell.date)}
              disabled={limit !== null && cell.date > limit}
              tabbable={cell.date === focusDate}
              onPick={onPick}
            />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: 빈칸은 순서만 있다
            <span key={`blank-${i}`} className="h-11" />
          ),
        )}
      </div>
    </div>
  );
}

function DayButton({
  date,
  day,
  weekday,
  draft,
  today,
  holiday,
  disabled,
  tabbable,
  onPick,
}: {
  date: string;
  day: number;
  weekday: number;
  draft: Selection;
  today: string;
  holiday: boolean;
  disabled: boolean;
  tabbable: boolean;
  onPick: (date: string) => void;
}) {
  const { start, end } = draft;
  const isStart = date === start;
  const isEnd = date === end;
  const sameDay = isStart && isEnd;
  const inside = start !== null && end !== null && date > start && date < end;
  const selected = isStart || isEnd;
  const red = weekday === 0 || holiday;

  const role = sameDay ? "당일" : isStart ? "시작" : isEnd ? "끝" : "";
  const [y, m, d] = date.split("-").map(Number);
  const label = `${y}년 ${m}월 ${d}일 ${weekdayName(date)}요일${holiday ? ", 공휴일" : ""}${role ? `, ${role}` : ""}`;

  const look = selected
    ? "bg-foreground text-on-ink"
    : `${inside ? "bg-surface" : disabled ? "cursor-default" : "hover:bg-surface"} ${red ? "text-danger" : ""}`;
  const todayLook =
    date === today
      ? `font-semibold ${selected ? "" : "shadow-[inset_0_0_0_1.5px_var(--field-line)]"}`
      : "";

  return (
    <button
      type="button"
      data-date={date}
      tabIndex={tabbable ? 0 : -1}
      // 365일 넘는 칸도 방향키 포커스는 지나가도록 disabled 대신 aria-disabled(#23 설계 §4.4)
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onPick(date);
      }}
      aria-label={label}
      aria-pressed={selected}
      className={`flex h-11 flex-col items-center justify-center rounded-[10px] text-[15px] tabular-nums ${look} ${todayLook} ${disabled ? "opacity-30" : ""}`}
    >
      <span className="leading-5">{day}</span>
      {role && <span className="text-[9px] leading-[10px]">{role}</span>}
    </button>
  );
}

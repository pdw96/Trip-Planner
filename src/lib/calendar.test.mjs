import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarRange,
  focusDateFor,
  formatSelection,
  initialMonth,
  initialSelection,
  monthCells,
  monthGrid,
  monthInRange,
  monthsInRange,
  monthTitle,
  moveFocus,
  nextSelection,
  selectedMonths,
  shiftMonth,
  stayLength,
  weekdayName,
  yearMonthOf,
  yearsInRange,
} from "./calendar.ts";

const TODAY = "2026-11-18";

test("calendarRange default", () => {
  assert.deepEqual(calendarRange(TODAY, "", ""), {
    first: { year: 2025, month: 11 },
    last: { year: 2028, month: 11 },
  });
});

test("calendarRange extends to selected dates", () => {
  assert.deepEqual(calendarRange(TODAY, "2020-05-01", "2020-05-03").first, {
    year: 2020,
    month: 5,
  });
  assert.deepEqual(calendarRange(TODAY, "2030-01-01", "2030-02-01").last, {
    year: 2030,
    month: 2,
  });
  assert.deepEqual(
    calendarRange(TODAY, "2020-5-1", "nope"),
    calendarRange(TODAY, "", ""),
  );
});

test("monthsInRange", () => {
  const months = monthsInRange(calendarRange(TODAY, "", ""));
  assert.equal(months.length, 37);
  const i = months.findIndex((m) => m.year === 2025 && m.month === 12);
  assert.deepEqual(months[i + 1], { year: 2026, month: 1 });
});

test("yearsInRange", () => {
  assert.deepEqual(
    yearsInRange(calendarRange(TODAY, "", "")),
    [2025, 2026, 2027, 2028],
  );
});

test("monthCells", () => {
  const dec = monthCells({ year: 2026, month: 12 });
  assert.equal(dec[0], null);
  assert.equal(dec[1], null);
  assert.deepEqual(dec[2], { date: "2026-12-01", day: 1, weekday: 2 });
  assert.equal(dec.filter(Boolean).length, 31);
  assert.equal(monthCells({ year: 2028, month: 2 }).filter(Boolean).length, 29);
  assert.equal(monthCells({ year: 2027, month: 2 }).filter(Boolean).length, 28);
});

test("monthTitle", () => {
  assert.equal(monthTitle({ year: 2027, month: 1 }), "2027.01");
});

test("invalid initial dates are ignored", () => {
  const empty = { start: null, end: null };
  assert.deepEqual(initialSelection("2026-2-3", "2026-12-01"), empty);
  assert.deepEqual(initialSelection("2026-12-03", "2026-12-01"), empty);
  assert.deepEqual(initialSelection("", ""), empty);
  assert.deepEqual(initialSelection("2026-12-01", "2026-12-03"), {
    start: "2026-12-01",
    end: "2026-12-03",
  });
});

test("nextSelection rules", () => {
  const A = "2026-12-20";
  const B = "2026-12-23";
  const C = "2027-01-05";
  assert.deepEqual(nextSelection({ start: null, end: null }, A), {
    start: A,
    end: null,
  });
  assert.deepEqual(nextSelection({ start: A, end: null }, A), {
    start: A,
    end: A,
  });
  assert.deepEqual(nextSelection({ start: A, end: null }, B), {
    start: A,
    end: B,
  });
  assert.deepEqual(nextSelection({ start: B, end: null }, A), {
    start: A,
    end: null,
  });
  assert.deepEqual(nextSelection({ start: A, end: B }, C), {
    start: C,
    end: null,
  });
});

test("nights across year", () => {
  assert.deepEqual(stayLength("2026-12-31", "2027-01-02"), {
    nights: 2,
    days: 3,
  });
  assert.deepEqual(stayLength("2026-12-20", "2026-12-20"), {
    nights: 0,
    days: 1,
  });
});

test("formatSelection", () => {
  const f = (start, end) => formatSelection({ start, end }, TODAY);
  assert.equal(f(null, null), "");
  assert.equal(f("2026-12-31", null), "12.31(목)~");
  assert.equal(
    f("2026-12-31", "2027-01-02"),
    "12.31(목)~2027.01.02(토) · 2박 3일",
  );
  assert.equal(f("2026-12-20", "2026-12-23"), "12.20(일)~12.23(수) · 3박 4일");
  assert.equal(
    f("2027-01-05", "2027-01-07"),
    "2027.01.05(화)~01.07(목) · 2박 3일",
  );
  assert.equal(f("2026-12-20", "2026-12-20"), "12.20(일) · 당일치기");
});

test("weekdayName", () => {
  assert.equal(weekdayName("2027-01-01"), "금");
  assert.equal(weekdayName("2026-12-20"), "일");
});

const R = calendarRange(TODAY, "", "");

test("monthGrid pads to 6 weeks", () => {
  const g = monthGrid({ year: 2026, month: 12 });
  assert.equal(g.length, 42);
  assert.deepEqual(g[2], { date: "2026-12-01", day: 1, weekday: 2 });
  assert.equal(g[32]?.date, "2026-12-31");
  assert.equal(g[33], null);
});

test("shiftMonth / monthInRange / yearMonthOf", () => {
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), {
    year: 2027,
    month: 1,
  });
  assert.deepEqual(shiftMonth({ year: 2027, month: 1 }, -13), {
    year: 2025,
    month: 12,
  });
  assert.equal(monthInRange({ year: 2025, month: 11 }, R), true);
  assert.equal(monthInRange({ year: 2025, month: 10 }, R), false);
  assert.equal(monthInRange({ year: 2028, month: 12 }, R), false);
  assert.deepEqual(yearMonthOf("2027-08-03"), { year: 2027, month: 8 });
});

test("moveFocus", () => {
  const m = (d, k, s = false) => moveFocus(d, k, s, R);
  assert.equal(m("2026-12-31", "ArrowRight"), "2027-01-01");
  assert.equal(m("2026-12-03", "ArrowUp"), "2026-11-26");
  assert.equal(m("2026-12-03", "ArrowDown"), "2026-12-10");
  assert.equal(m("2026-12-01", "ArrowLeft"), "2026-11-30");
  assert.equal(m("2026-12-03", "Home"), "2026-12-01");
  assert.equal(m("2026-12-03", "End"), "2026-12-05");
  assert.equal(m("2026-12-29", "End"), "2026-12-31");
  assert.equal(m("2026-12-16", "Home"), "2026-12-13");
  assert.equal(m("2027-03-31", "PageUp"), "2027-02-28");
  assert.equal(m("2028-01-31", "PageDown"), "2028-02-29");
  assert.equal(m("2028-02-29", "PageUp", true), "2027-02-28");
  assert.equal(m("2025-11-01", "ArrowLeft"), "2025-11-01");
  assert.equal(m("2028-11-30", "ArrowDown"), "2028-11-30");
  assert.equal(m("2028-10-15", "PageDown", true), "2028-11-30");
  assert.equal(m("2026-12-03", "Enter"), null);
});

test("focusDateFor / initialMonth / selectedMonths", () => {
  const sel = { start: "2026-12-31", end: "2027-01-02" };
  const none = { start: null, end: null };
  assert.equal(
    focusDateFor({ year: 2026, month: 12 }, sel, "2026-12-14"),
    "2026-12-31",
  );
  assert.equal(
    focusDateFor({ year: 2027, month: 1 }, sel, "2026-12-14"),
    "2027-01-01",
  );
  assert.equal(
    focusDateFor({ year: 2026, month: 12 }, none, "2026-12-14"),
    "2026-12-14",
  );
  assert.deepEqual(
    initialMonth({ start: "2027-08-03", end: null }, "2026-12-14"),
    { year: 2027, month: 8 },
  );
  assert.deepEqual(initialMonth(none, "2026-12-14"), {
    year: 2026,
    month: 12,
  });
  assert.deepEqual(selectedMonths(sel), ["2026-12", "2027-01"]);
  assert.deepEqual(selectedMonths({ start: "2026-12-31", end: null }), [
    "2026-12",
  ]);
  assert.deepEqual(selectedMonths(none), []);
});

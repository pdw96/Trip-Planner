# 한 달씩 보이는 날짜 달력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 여행 날짜 시트를 37달 세로 목록에서 한 달씩 보이는 달력(달·연도 화면, 줌·미끄러짐 전환, 방향키)으로 바꾼다.

**Architecture:** 날짜 계산은 `src/lib/calendar.ts` 의 순수 함수(시험 대상), 화면은 `src/app/trips/date-range-picker.tsx` 한 파일. 트리거 버튼·숨은 입력·`<dialog>`·요약 줄·적용하기와 `trip-form.tsx`·페이지 props 는 그대로 둔다.

**Tech Stack:** React 19 클라이언트 컴포넌트, Tailwind 4 토큰, Web Animations API, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-14-month-calendar-design.md`

## Global Constraints

- `src/lib/calendar.ts` 는 다른 모듈을 import 하지 않는다(`npm test` 가 그대로 읽음). 날짜는 `YYYY-MM-DD` 문자열, 계산은 UTC.
- 색은 `globals.css` 토큰만(`bg-foreground text-on-ink`, `bg-surface`, `text-danger`, `field-line`), `dark:` 클래스 금지(`.claude/rules/ui.md`).
- 새 의존성 없음. 사용자에게 보이는 문구는 한국어.
- 기간은 지금 `calendarRange` 그대로, 365일 상한은 `lastAllowedEnd`(`src/lib/trip-input.ts`) 그대로.
- `prefers-reduced-motion: reduce` 이면 움직임 없음.
- 커밋 전 `npm run lint`(출력을 파일로, 종료 코드 따로)·`npm run typecheck`·`npm test`.

## Review Focus

- 달을 넘는 선택(12.31~1.2): 다른 달로 갔다 와도 띠·시작·끝이 맞게 남는다 → Task 2 브라우저 확인.
- 공휴일이 시트를 연 뒤 도착: 포커스한 날짜 칸이 그대로 포커스를 가진다 → Task 2 에서 상태로 받기, Task 3 브라우저 확인(지연 Promise).
- 기간 첫·끝 달: ‹ › 가 흐려지고 방향키·밀기가 범위 밖으로 가지 않는다 → Task 1 `moveFocus` 시험.
- 시작일만 고른 상태에서 365일 넘는 칸: 흐리고 눌러도 무시되지만 방향키 포커스는 지나간다 → Task 2(`aria-disabled`).
- 빠르게 연달아 누름(전환 중 ‹ › 연타): 겹친 복사본이 남지 않는다 → Task 2(새 그리기 때 이전 복사본 지움).

---

### Task 1: 달력 계산 함수

**Files:**
- Modify: `src/lib/calendar.ts`
- Test: `src/lib/calendar.test.mjs`

**Interfaces:**
- Produces (모두 `export`):
  - `type CalendarKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "PageUp" | "PageDown"`
  - `monthGrid(ym: YearMonth): DayCell[]` — 길이 42, 앞 빈칸은 `monthCells` 와 같고 뒤를 `null` 로 채움
  - `shiftMonth(ym: YearMonth, delta: number): YearMonth`
  - `monthInRange(ym: YearMonth, range: CalendarRange): boolean`
  - `yearMonthOf(date: string): YearMonth`
  - `moveFocus(date: string, key: string, shift: boolean, range: CalendarRange): string | null` — 모르는 키는 `null`. Home/End 는 같은 달 안의 그 주로 자름. PageUp/Down 은 한 달(Shift 면 12달), 날이 없으면 그 달 마지막 날. 결과는 범위 첫날~끝날로 자름.
  - `focusDateFor(ym: YearMonth, sel: Selection, today: string): string` — 시작일이 그 달이면 시작일, 오늘이 그 달이면 오늘, 아니면 1일
  - `initialMonth(sel: Selection, today: string): YearMonth` — 시작일의 달, 없으면 오늘의 달
  - `selectedMonths(sel: Selection): string[]` — `"YYYY-MM"`, 시작~끝 사이 모든 달(끝이 없으면 시작 달만, 시작이 없으면 빈 배열)

- [ ] **Step 1: 실패하는 시험 쓰기** (`TODAY = "2026-11-18"`, `R = calendarRange(TODAY, "", "")` = 2025-11 ~ 2028-11)

```js
test("monthGrid pads to 6 weeks", () => {
  const g = monthGrid({ year: 2026, month: 12 });
  assert.equal(g.length, 42);
  assert.deepEqual(g[2], { date: "2026-12-01", day: 1, weekday: 2 });
  assert.equal(g[32]?.date, "2026-12-31");
  assert.equal(g[33], null);
});
test("shiftMonth / monthInRange / yearMonthOf", () => {
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth({ year: 2027, month: 1 }, -13), { year: 2025, month: 12 });
  assert.equal(monthInRange({ year: 2025, month: 11 }, R), true);
  assert.equal(monthInRange({ year: 2025, month: 10 }, R), false);
  assert.equal(monthInRange({ year: 2028, month: 12 }, R), false);
  assert.deepEqual(yearMonthOf("2027-08-03"), { year: 2027, month: 8 });
});
test("moveFocus", () => {
  const m = (d, k, s = false) => moveFocus(d, k, s, R);
  assert.equal(m("2026-12-31", "ArrowRight"), "2027-01-01");
  assert.equal(m("2026-12-03", "ArrowUp"), "2026-11-26");
  assert.equal(m("2026-12-03", "Home"), "2026-12-01");
  assert.equal(m("2026-12-03", "End"), "2026-12-05");
  assert.equal(m("2026-12-29", "End"), "2026-12-31");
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
  assert.equal(focusDateFor({ year: 2026, month: 12 }, sel, "2026-12-14"), "2026-12-31");
  assert.equal(focusDateFor({ year: 2027, month: 1 }, sel, "2026-12-14"), "2027-01-01");
  assert.equal(focusDateFor({ year: 2026, month: 12 }, none, "2026-12-14"), "2026-12-14");
  assert.deepEqual(initialMonth({ start: "2027-08-03", end: null }, "2026-12-14"), { year: 2027, month: 8 });
  assert.deepEqual(initialMonth(none, "2026-12-14"), { year: 2026, month: 12 });
  assert.deepEqual(selectedMonths(sel), ["2026-12", "2027-01"]);
  assert.deepEqual(selectedMonths({ start: "2026-12-31", end: null }), ["2026-12"]);
  assert.deepEqual(selectedMonths(none), []);
});
```

- [ ] **Step 2: 실패 확인** — `npm test 2>&1 | grep -E "^not ok|^# (pass|fail)"` → 새 시험 fail(함수 없음)
- [ ] **Step 3: 위 Interfaces 대로 구현** — 기존 `addMonths`·`compare`·`toUtc`·`pad` 를 재사용(`shiftMonth` 는 `addMonths` 를 내보내는 이름). 범위 첫날 = `first` 달 1일, 끝날 = `last` 달 마지막 날.
- [ ] **Step 4: 통과 확인** — 같은 명령 → `# fail 0`
- [ ] **Step 5: 커밋** — `git commit -m "달력: 한 달 달력용 계산 함수 (#23)" -- src/lib/calendar.ts src/lib/calendar.test.mjs`

### Task 2: 한 달 달력 시트

**Files:**
- Modify: `src/app/trips/date-range-picker.tsx`

**Interfaces:**
- Consumes: Task 1 의 함수 전부, 기존 `formatSelection`·`initialSelection`·`nextSelection`·`monthTitle`·`weekdayName`, `lastAllowedEnd`.
- Produces: 같은 `DateRangePicker` props(바뀌지 않음).

- [ ] **Step 1: 공휴일을 상태로** — `MonthListWithHolidays`·`Suspense` 를 없애고 `PickerSheet` 안 `useState<ReadonlySet<string>>(NO_HOLIDAYS)` + `useEffect` 에서 `holidays.then(list => 살아 있으면 setHolidays(new Set(list)))`. Promise 는 실패하지 않는 계약이지만 `.catch(() => {})` 를 붙인다.
- [ ] **Step 2: 상태** — `view: "day" | "month" | "year"`, `cur: YearMonth`(처음 `initialMonth(draft, today)`), `focusDate: string`(처음 `focusDateFor(cur, draft, today)`). 열 때 `focusDate` 칸에 `focus()`(dialog `showModal` 뒤, effect).
- [ ] **Step 3: 머리** — 왼쪽 제목 단추(날짜 화면 `"{y}년 {m}월"` + ▾, 달 화면 `"{y}년"` + ▾, 연도 화면은 누를 수 없는 `"{첫해} – {끝해}"`), 오른쪽 ‹ › 단추(아이콘은 가는 꺾쇠 SVG, `aria-label` 지난달/다음 달 · 작년/내년). 범위 밖이면 `disabled`. 제목 글은 `aria-live="polite"`.
- [ ] **Step 4: 날짜 화면** — 요일 머리 + `monthGrid(cur)` 7열 6줄, 칸 `h-11 rounded-[10px]` 틈 `gap-1`. 시작·끝 `bg-foreground text-on-ink` + 아래 `text-[9px]` "시작"/"끝"/"당일", 사이 `bg-surface`, 오늘 `shadow-[inset_0_0_0_1.5px_var(--field-line)] font-semibold`, 일요일·공휴일 `text-danger`. 365일 넘는 칸은 `aria-disabled` + `opacity-30`, 누름 무시. `tabIndex` 는 `focusDate` 칸만 0. `aria-label`·`aria-pressed` 는 지금 `DayButton` 그대로.
- [ ] **Step 5: 달·연도 화면** — 3열 칸(`rounded-[10px]`), 보던 달·해는 `bg-foreground text-on-ink`, 이번 달·올해는 안쪽 테두리, `selectedMonths(draft)` 에 든 달·해는 아래 작은 점. 범위 밖 달은 `disabled`. 연도 화면은 넘치면 칸 안 `overflow-y-auto`, 열 때 보던 해가 보이게. 세 화면 높이는 날짜 화면에 맞춰 고정(본문 칸에 고정 높이 클래스).
- [ ] **Step 6: 움직임** — 본문 칸 `relative overflow-hidden`. 바꾸기 직전 지금 화면 DOM 을 복제해 `absolute inset-x-0 top-0 pointer-events-none` 로 겹치고(이전 복사본은 먼저 지움), 새 화면과 함께 `element.animate`: 들어가기(누른 칸 중심, 옛 1→1.8 사라짐 / 새 0.4→1), 빠져나오기(새 화면의 보던 칸 중심, 옛 1→0.4 / 새 1.8→1), 넘기기(±35% 옆으로). 0.22~0.3초, `cubic-bezier(.2,.7,.2,1)`. `matchMedia("(prefers-reduced-motion: reduce)")` 면 건너뜀. 날짜 고르기는 움직이지 않음. 전환은 React 커밋 뒤(`useLayoutEffect`, 이번 전환 종류·원점을 ref 에 담아 둠)에 건다.
- [ ] **Step 7: 키보드·밀기** — 날짜 묶음 `onKeyDown` 에서 `moveFocus(focusDate, e.key, e.shiftKey, range)` 가 값을 주면 `preventDefault`, 달이 바뀌면 넘기기 전환과 함께 `cur` 를 바꾸고 새 칸에 포커스. ‹ › 로 달을 넘기면 `focusDate = focusDateFor(새 달, draft, today)`(포커스는 옮기지 않음). 키보드로 달·연도를 골라 들어가면 새 화면 칸에 포커스, 제목으로 나오면 보던 칸에 포커스. 날짜 묶음 `touch-action: pan-y`, `onTouchStart`/`onTouchEnd` 가로 50px 이상이며 세로의 1.5배 이상이면 달 넘기기.
- [ ] **Step 8: 검사** — `npm run lint > /tmp/claude-0/s/066209334943/scratchpad/lint.txt 2>&1; echo $?` → 0, `npm run typecheck` → 0, `npm test` → `# fail 0`
- [ ] **Step 9: 커밋** — `git commit -m "여행 날짜 달력을 한 달씩, 달·연도 화면과 줌 전환 (#23)" -- src/app/trips/date-range-picker.tsx`

### Task 3: 브라우저 확인과 마무리

**Files:**
- Modify: `docs/status.md`('다음 할 일' 의 #23 언급), #120 본문(공휴일 스크롤 줄 지움), #117 본문(써 볼 것 한 줄), #23 본문(결정 정리)

- [ ] **Step 1: 브라우저** — `browser-check` 스킬로 로컬 개발 DB 에 로그인해 `/trips/new` 와 기존 여행의 `/trips/<id>/edit` 를 휴대폰 크기(Pixel 7)로: 달 넘기기·밀기·제목 두 번·연도→달→날짜, 12.31~1.2 고르고 적용 → 양식 칸 요약과 숨은 입력 값, 다크 모드 화면, `reducedMotion: "reduce"` 에서 바로 바뀜, 키보드만으로(열면 날짜 칸 포커스 → Enter, →, →, Enter → Tab → Enter) 적용. 공휴일 지연은 `getHolidays` 대신 늦게 풀리는 Promise 로 개발 중에만 시험하고 되돌림(또는 키 없이 빈 목록 경로 확인).
- [ ] **Step 2: `/code-review`** → 막는 지적 고침.
- [ ] **Step 3: 문서·이슈 본문 고치고 커밋·push, PR 본문 갱신, draft 해제.**

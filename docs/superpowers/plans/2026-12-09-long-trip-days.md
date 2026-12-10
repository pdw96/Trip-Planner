# 여행 기간 상한과 긴 여행의 7일 묶음 — 구현 계획 (#119)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 여행 기간을 최대 365일로 막고, 15일 이상 여행은 칩 줄·[전체] 일정 칸·예산 날짜별 표가 고정 7일 묶음 하나만 보이며 ‹ ›·달력으로 옮겨 간다.

**Architecture:** 묶음 계산은 순수 함수(`src/lib/trip-dates.ts`)로 두고, 묶음 상태는 이미 "고른 날"을 들고 있는 `SelectedDayProvider`(`selected-day.tsx`)에 더한다. 칩 줄·일정 칸·예산 표는 Provider 가 주는 `week` 를 읽어 거른다. 날짜 고르기 달력은 Provider 가 한 번만 그린다(예산 시트 `<dialog>` 의 React 트리 밖이라 시트의 끌기·바깥 누르기 처리가 달력 이벤트를 받지 않는다). 서버 렌더·DB 는 바꾸지 않는다.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind CSS 4, `node --test`(순수 모듈), Playwright(브라우저 확인).

**Spec:** `docs/superpowers/specs/2026-12-09-long-trip-days-design.md`

## Global Constraints

- 상한: 시작·끝 포함 최대 **365일**. 오류 문구(끝 날짜 칸): `여행 기간은 최대 365일이에요.`
- 긴 여행: 날 수 **15일 이상**. 묶음: k번째 = (7k+1)~(7k+7)일차, 마지막 묶음은 짧을 수 있다(그대로).
- 고른 날이 날짜면 보이는 묶음은 그날의 묶음. [전체]일 때만 ‹ › 로 묶음이 따로 움직인다. 날짜를 고른 중 ‹ › 는 새 묶음의 첫날을 고른다.
- 처음: 여행 중이면 오늘을 고르고 오늘의 묶음, 아니면 [전체]와 첫 묶음. 묶음은 페이지 안 상태(주소·DB 저장 없음).
- 14일 이하 여행은 화면이 지금과 같다(달력·‹ › 없음).
- 접근성 이름: 달력 `날짜 고르기`, ‹ `이전 7일`, › `다음 7일`. 아이콘은 이모지가 아닌 SVG(탭 막대 `src/app/(tabs)/tab-bar.tsx` 의 선 아이콘 결), `frontend-design` 스킬로 정한다.
- 마이그레이션·`src/db/**` 변경 없음(#118 세션과 동시 진행). 위험 경로를 건드리지 않는다.
- 순수 모듈(`src/lib/trip-input.ts`·`trip-dates.ts`)은 다른 모듈을 import 하지 않는다. 색·클래스는 `.claude/rules/ui.md` 의 토큰 규칙.
- 사용자에게 보이는 문구는 한국어.

## Review Focus

1. 여행 날짜를 줄여 [전체]의 묶음 번호가 범위 밖 → 마지막 묶음으로 보인다(Task 2 시험 `visibleWeek clamps a week past the end`).
2. 14일/15일 경계 → 14일은 `null`(지금 화면), 15일은 묶음 셋(1~7·8~14·15)(Task 2 시험 `visibleWeek is null below 15 days`, `visibleWeek covers a single-day last week`).
3. 묶음이 달·해를 넘을 때 날짜 계산 → 2026-12-28 시작 첫 묶음의 끝은 2027-01-03(Task 2 시험 `visibleWeek crosses a year`).
4. 예산 시트 안에서 달력 열기 → Esc·바깥 누르기는 달력만 닫고, 달력 안을 누르거나 끌어도 시트가 닫히거나 끌리지 않는다(Task 6 브라우저 확인).
5. 시작일을 고른 뒤 365일 넘는 끝 날짜 → 달력에서 누를 수 없고, 서버도 같은 경계로 거절한다(Task 1 시험 `parseTripInput rejects 366 days` 와 `lastAllowedEnd`).

---

### Task 1: 여행 기간 상한 365일

**Files:**
- Modify: `src/lib/trip-input.ts`
- Modify: `src/app/trips/date-range-picker.tsx` (`DayButton`, `MonthList` 에 `disabled` 판정 전달)
- Test: `src/lib/trip-input.test.mjs`

**Interfaces:**
- Produces: `export const TRIP_MAX_DAYS = 365;` `export function lastAllowedEnd(startDate: string): string` — 시작일을 1일째로 센 365일째 날짜("YYYY-MM-DD", UTC 계산).

- [ ] **Step 1: 실패하는 시험 쓰기** (`src/lib/trip-input.test.mjs` 에 더함)

```js
test("lastAllowedEnd is the 365th day", () => {
  assert.equal(lastAllowedEnd("2027-01-01"), "2027-12-31");
  assert.equal(lastAllowedEnd("2028-01-01"), "2028-12-30"); // 윤년
  assert.equal(lastAllowedEnd("2026-12-31"), "2027-12-30");
});

test("parseTripInput accepts 365 days", () => {
  const r = parseTripInput({ title: "길게", startDate: "2027-01-01", endDate: "2027-12-31", notes: "" });
  assert.equal(r.ok, true);
});

test("parseTripInput rejects 366 days", () => {
  const r = parseTripInput({ title: "길게", startDate: "2028-01-01", endDate: "2028-12-31", notes: "" });
  assert.equal(r.ok, false);
  assert.equal(r.errors.endDate, "여행 기간은 최대 365일이에요.");
});
```

- [ ] **Step 2: 실패 확인** — `npm test` → `lastAllowedEnd` 가 없어 FAIL.
- [ ] **Step 3: 구현** — `TRIP_MAX_DAYS`, `lastAllowedEnd`. `parseTripInput` 에서 날짜 둘이 유효하고 `endDate >= startDate` 일 때 `endDate > lastAllowedEnd(startDate)` 면 위 문구(끝 날짜가 시작보다 앞인 오류가 먼저).
- [ ] **Step 4: 통과 확인** — `npm test` PASS.
- [ ] **Step 5: 여행 날짜 달력** — `draft.start !== null && draft.end === null` 인 동안 `date > lastAllowedEnd(draft.start)` 인 칸은 `disabled`(흐리게, `aria-disabled` 아닌 진짜 `disabled`). 시작일보다 앞 날짜(새 시작)는 그대로 누를 수 있다. 시작일을 고른 뒤 요약 줄 옆 안내는 지금처럼 "끝 날짜를 골라 주세요".
- [ ] **Step 6: 검사·커밋** — `npm run lint > /tmp/claude-0/s/570009598924/scratchpad/lint.txt; echo $?`(0), `npm run typecheck`(0). `git commit -m "여행 기간 상한 365일 (#119)"`.

### Task 2: 7일 묶음 계산

**Files:**
- Modify: `src/lib/trip-dates.ts`
- Test: `src/lib/trip-dates.test.mjs`

**Interfaces:**
- Produces:
  - `export const LONG_TRIP_MIN_DAYS = 15; export const WEEK_DAYS = 7;`
  - `export function weekOfDate(startDate: string, date: string): number` — `Math.floor((tripDayCount(startDate, date) - 1) / 7)`.
  - `export type VisibleWeek = { index: number; count: number; firstDate: string; lastDate: string; firstDay: number; lastDay: number };`
  - `export function visibleWeek(startDate: string, endDate: string, selected: string, rawWeek: number): VisibleWeek | null` — 14일 이하면 `null`. `selected` 가 날짜면 그날의 묶음, `"all"` 이면 `rawWeek` 를 `[0, count-1]` 로 자른 묶음. `firstDay`/`lastDay` 는 일차(1부터), `lastDate` 는 끝 날짜를 넘지 않는다. `selected` 는 이미 `resolveSelection` 을 지난 값을 받는다.

- [ ] **Step 1: 실패하는 시험 쓰기**

```js
test("visibleWeek is null below 15 days", () => {
  assert.equal(visibleWeek("2027-01-01", "2027-01-14", "all", 0), null);
});

test("visibleWeek follows the selected day", () => {
  assert.deepEqual(visibleWeek("2027-01-01", "2027-12-31", "2027-01-03", 5), {
    index: 0, count: 53, firstDate: "2027-01-01", lastDate: "2027-01-07", firstDay: 1, lastDay: 7,
  });
  assert.equal(visibleWeek("2027-01-01", "2027-12-31", "2027-01-08", 0).index, 1);
});

test("visibleWeek uses rawWeek on all", () => {
  const w = visibleWeek("2027-01-01", "2027-12-31", "all", 2);
  assert.equal(w.firstDate, "2027-01-15");
  assert.equal(w.lastDay, 21);
});

test("visibleWeek covers a single-day last week", () => {
  const w = visibleWeek("2027-01-01", "2027-01-15", "2027-01-15", 0);
  assert.deepEqual([w.index, w.count, w.firstDate, w.lastDate], [2, 3, "2027-01-15", "2027-01-15"]);
});

test("visibleWeek clamps a week past the end", () => {
  assert.equal(visibleWeek("2027-01-01", "2027-01-20", "all", 9).index, 2);
  assert.equal(visibleWeek("2027-01-01", "2027-01-20", "all", -1).index, 0);
});

test("visibleWeek crosses a year", () => {
  assert.equal(visibleWeek("2026-12-28", "2027-02-01", "all", 0).lastDate, "2027-01-03");
});

test("weekOfDate counts from day one", () => {
  assert.equal(weekOfDate("2027-01-01", "2027-01-07"), 0);
  assert.equal(weekOfDate("2027-01-01", "2027-01-08"), 1);
});
```

- [ ] **Step 2: 실패 확인** — `npm test` FAIL(함수 없음).
- [ ] **Step 3: 구현** — 날짜 더하기는 파일 안 `utcDay` 와 같은 UTC 방식의 사설 함수로.
- [ ] **Step 4: 통과 확인** — `npm test` PASS.
- [ ] **Step 5: 커밋** — `git commit -m "긴 여행의 7일 묶음 계산 (#119)"`.

### Task 3: 고른 날 Provider 에 묶음과 날짜 고르기 달력

**Files:**
- Modify: `src/app/trips/[id]/selected-day.tsx`
- Create: `src/app/trips/[id]/day-picker-sheet.tsx`
- Modify: `src/app/trips/[id]/page.tsx` (`SelectedDayProvider` 에 `today` 전달)

**Interfaces:**
- Consumes: `visibleWeek`, `weekOfDate`, `VisibleWeek`(Task 2), `monthsInRange`, `monthCells`, `monthTitle`(`src/lib/calendar.ts`), `isOnBackdrop`·`lockPageScroll`(`sheet-dialog.ts`).
- Produces (컨텍스트 `useSelectedDay()` 가 더 돌려준다):
  - `week: VisibleWeek | null` — 짧은 여행이면 `null`.
  - `moveWeek: (delta: -1 | 1) => void` — 범위 밖이면 아무 일 없음. [전체]면 묶음만, 날짜를 고른 중이면 새 묶음의 `firstDate` 를 `select`.
  - `openDayPicker: () => void` — 긴 여행에서만 쓴다.
  - `inView: (date: string) => boolean` — 짧은 여행이면 `true`, 긴 여행이면 `week` 범위 안.
  - `SelectedDayProvider` props 에 `today: string` 추가.
  - `ShownWhen` 규칙: `selected === value` 이거나 `selected === "all" && (value === "all" || inView(value))`.
  - `DayPickerSheet({ open, startDate, endDate, today, selected, onPick, onClose })` — `<dialog>` 바텀 시트(여행 날짜 달력과 같은 클래스·모양). 여행 기간 달만, 기간 밖 칸은 `disabled`. 고른 날은 `aria-pressed`, 오늘은 굵게·밑줄(여행 날짜 달력과 같음). 열 때 고른 날(없으면 `week.firstDate`)의 달로 스크롤. 날을 누르면 `onPick(date)` 후 닫힘. 제목 `날짜 고르기`, 닫기 버튼 `aria-label="닫기"`, Esc·바깥 누르기(`isOnBackdrop`)로 닫힘.

- [ ] **Step 1: 구현** — Provider 상태에 `rawWeek`(처음 = `initial` 이 날짜면 `weekOfDate(startDate, initial)`, 아니면 0). `select(date)` 는 날짜일 때 `rawWeek` 도 그날의 묶음으로(그래야 [전체]로 돌아가도 같은 묶음). `week = visibleWeek(startDate, endDate, selected, rawWeek)`. 달력 시트는 Provider 가 `children` 뒤에 그린다(예산 시트 React 트리 밖 — Architecture 참고). `onPick` = `select`.
- [ ] **Step 2: 검사** — `npm run typecheck` 0, `npm run lint` 0. 아직 버튼이 없어 화면 변화는 없다(짧은 여행 그대로, 긴 여행 [전체]는 첫 묶음만 보임).
- [ ] **Step 3: 커밋** — `git commit -m "고른 날에 7일 묶음과 날짜 고르기 달력 (#119)"`.

### Task 4: 칩 줄의 ‹ ›·달력 버튼과 예산 날짜별 표

**Files:**
- Modify: `src/app/trips/[id]/day-chips.tsx`
- Create: `src/app/trips/[id]/day-nav-icons.tsx` (달력·‹·› SVG, `aria-hidden`, `currentColor`)
- Modify: `src/app/trips/[id]/budget-card.tsx` (`DayTable`)

**Interfaces:**
- Consumes: `useSelectedDay()` 의 `week`, `moveWeek`, `openDayPicker`, `inView`(Task 3).
- Produces: `CalendarIcon`, `PrevIcon`, `NextIcon` (`{ className?: string }`) — Task 5 도 쓴다.

- [ ] **Step 1: 아이콘 정하기** — `frontend-design` 스킬을 불러 탭 막대 아이콘(선 굵기·끝 모양)에 맞춘 세 아이콘을 만든다.
- [ ] **Step 2: 칩 줄** — `week` 가 있으면: `[전체] [달력] ‹ (칩: week 안의 날) ›`. 달력·‹·› 는 [전체]와 같은 높이(h-9)의 둥근 버튼, 테두리 `border-rule`. ‹ 는 `week.index === 0`, › 는 `week.index === week.count - 1` 이면 `disabled`. ‹ › 를 줄 안에 둘지 양끝에 고정할지는 375px 폭 화면에서 보고 정한다(칩 줄은 지금처럼 가로로 넘긴다). `week` 가 `null` 이면 지금과 똑같다. 묶음이 바뀌면 고른 칩 가운데 맞추기(`centerSelectedChip`)가 다시 돈다 — `useLayoutEffect` 의존에 `week?.index` 를 더한다.
- [ ] **Step 3: 예산 표** — `DayTable` 은 `days.filter((d) => inView(d.date))` 만 줄로 그린다(합계·여행 기간 밖 줄은 그대로). `budget-card.tsx` 의 다른 `days` 사용(날짜 고르기·`tripDates`)은 그대로.
- [ ] **Step 4: 검사·커밋** — lint·typecheck 0. `git commit -m "칩 줄 ‹ ›·달력, 예산 표를 7일 묶음으로 (#119)"`.

### Task 5: [전체] 일정 칸 아래 묶음 안내 줄

**Files:**
- Create: `src/app/trips/[id]/week-footer.tsx` (`"use client"`)
- Modify: `src/app/trips/[id]/schedule-section.tsx` (날짜 칸들 뒤, '여행 기간 밖 일정' 앞)

**Interfaces:**
- Consumes: `useSelectedDay()` 의 `selected`, `week`, `moveWeek`, `openDayPicker`; 아이콘(Task 4).
- Produces: `WeekFooter()` — `week === null` 이거나 `selected !== "all"` 이면 `null`.

- [ ] **Step 1: 구현** — 한 줄 `"{firstDay}~{lastDay}일차를 보고 있어요"`(한 날이면 `"{firstDay}일차를 보고 있어요"`) + `[이전 7일]` `[다음 7일]` `[다른 날 고르기]` 버튼(`buttonClass("secondary", "small")`, 끝에서는 `disabled`). 누르면 칩 줄과 같은 동작. ‹ › 로 묶음을 바꾸면 화면이 긴 [전체]의 아래에 있으니 일정 칸 맨 위(첫 날 칸)로 스크롤한다(`document.getElementById(\`day-${firstDate}\`)?.scrollIntoView({ block: "start" })` — 날짜 칸에 이미 `scroll-mt-28`).
- [ ] **Step 2: 검사·커밋** — lint·typecheck 0. `git commit -m "[전체] 일정 칸 아래 7일 묶음 안내 (#119)"`.

### Task 6: 브라우저 확인, 무게 재기, 규칙 문서

**Files:**
- Modify: `.claude/rules/ui.md` ("여행 기간 상한이 없으니 …" 줄)
- 시험 데이터: 로컬 개발 DB 에만(`pg_ctlcluster 16 main start`), `browser-check` 스킬의 테스트 계정·쿠키 방법.

- [ ] **Step 1: `.claude/rules/ui.md`** — 줄을 "여행 기간 상한은 365일(`TRIP_MAX_DAYS`, `src/lib/trip-input.ts`)이다. 날을 펼치는 `tripDays` 는 여전히 목록에서 쓰지 않는다(`tripCountdown`·`tripDayCount`). 긴 여행(15일 이상) 여행 화면은 `useSelectedDay().week` 로 7일 묶음만 보인다(#119)." 로 고친다.
- [ ] **Step 2: 시험 데이터** — 로컬 DB 에 365일 여행(오늘이 100일차쯤, 일정 몇 개·예산 설정), 15일 여행, 14일 여행, 시작 전 30일 여행, 끝난 30일 여행.
- [ ] **Step 3: 브라우저 확인(Playwright, 375×812)** — 기대 결과:
  - 365일 여행을 열면 오늘이 골라지고 칩은 오늘의 묶음 7개, ‹ › 와 달력 버튼이 보인다.
  - › → 다음 묶음 첫날이 골라진다. [전체] → 그 묶음 7일의 일정 칸만, 아래 안내 줄. 안내 줄 [다음 7일] → 다음 묶음, 첫 날 칸으로 스크롤.
  - 달력 → 여행 기간 밖 칸은 못 누름, 200일차쯤을 누르면 닫히고 그날이 골라지며 칩이 그 묶음.
  - 마지막 묶음(365일차 하나)에서 › 못 누름, 첫 묶음에서 ‹ 못 누름.
  - 예산 시트: 칩 줄 같은 모양, 날짜별 표가 묶음 7줄. 시트 안에서 달력을 열어 Esc·바깥 누르기 → 달력만 닫힘, 날 고르기 → 시트는 열린 채 그날로.
  - 14일 여행은 지금과 같음(버튼 없음, 칩 14개). 15일 여행은 묶음 셋.
  - 시작 전·끝난 여행은 [전체]와 1~7일차.
  - 여행 만들기 달력에서 시작일을 고르면 365일 넘는 날이 흐리고 못 누름. 날짜를 직접 보내 366일을 저장하면 `여행 기간은 최대 365일이에요.`
- [ ] **Step 4: 무게 재기** — 365일 여행 페이지 HTML 크기(`curl -s -b <쿠키> localhost:3000/trips/<id> | wc -c`)와 `next build && next start` 에서 첫 표시 시간을 7일 여행과 비교해 PR 본문에 적는다. 수 MB 이상이거나 첫 표시가 몇 초 걸리면 멈추고 수치와 함께 사용자에게 묻는다(설계 §2).
- [ ] **Step 5: 전체 검사·커밋** — `npm test`, `npm run lint`, `npm run typecheck` 모두 0. `git commit -m "규칙 문서: 여행 기간 상한 365일 (#119)"`.

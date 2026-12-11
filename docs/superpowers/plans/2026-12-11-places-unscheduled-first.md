# 가 볼 곳 일정 미지정·지정 나누기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** [전체] 탭 "가 볼 곳" 을 "일정 미지정" 목록과 접힌 "일정 지정 N곳" 으로 나눈다.
**Architecture:** 나누기는 순수 함수(`src/lib/place-groups.ts`)로, 화면은 `trip-map-panel.tsx` 의 목록 부분만 바꾼다. 서버·DB 변경 없음.
**Tech Stack:** Next.js 16, React 19, Tailwind 4, node:test
**Spec:** `docs/superpowers/specs/2026-12-11-places-unscheduled-first-design.md`

## Global Constraints
- 문구: "일정 미지정", "일정 지정 N곳", "일정 미지정 장소가 없어요". 장소 0곳일 때 "아직 넣은 장소가 없어요" 그대로.
- 순수 모듈은 다른 모듈을 import 하지 않는다(status.md).
- 지도 핀·기준점·숙소 후보는 그대로 `places` 전체.

## Review Focus
- 일정 지정 장소가 0곳: 머리·접기 없이 지금 목록과 똑같이 보인다.
- 고치는 중에 일정이 바뀌어도 그 줄은 고치기가 끝날 때까지 원래 묶음에 남는다(다시 마운트되면 쓰던 내용이 사라짐, 리뷰 지적).
- [전체]에서 지도 핀으로 접힌 장소를 고르면 묶음이 펼쳐진다(N일차 핀은 펼치지 않음).
- 기준점 거리 정렬이 두 묶음 모두에 유지된다(나누기가 순서를 보존).
- 보기만(readOnly)·떼어 낸 기록에서도 같은 나누기.

---

### Task 1: 나누기 함수
**Files:** Create `src/lib/place-groups.ts`, Test `src/lib/place-groups.test.mjs`
**Produces:** `splitByScheduled<T>(rows: T[], daysOf: (row: T) => number[]): { unscheduled: T[]; scheduled: T[] }` — 입력 순서 보존.
- [ ] 시험: 빈 배열 → 둘 다 빈 배열; `[a(days []), b([2]), c([]), d([1,3])]` → unscheduled `[a,c]`, scheduled `[b,d]`.
- [ ] `npm test` 실패 확인 → 구현 → 통과 → 커밋.

### Task 2: 목록 화면
**Files:** Modify `src/app/trips/[id]/trip-map-panel.tsx`(가 볼 곳 `<section>`)
**Consumes:** `splitByScheduled(listed, (x) => x.place.scheduleDays)`
- [ ] `scheduled` 가 비면 지금 렌더 그대로.
- [ ] 아니면: 작은 머리 "일정 미지정" + 목록(비면 "일정 미지정 장소가 없어요"), 그 아래 `aria-expanded` 버튼 "일정 지정 N곳"(▸/▾) + 펼쳤을 때 같은 `PlaceRow` 목록.
- [ ] 펼침 상태 하나(`scheduledOpen`): 버튼이 뒤집고, [전체] 핀 고르기가 연다.
- [ ] lint·typecheck·test, 브라우저 확인(browser-check 스킬, 320px 포함) → 커밋.

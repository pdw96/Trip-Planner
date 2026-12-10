# 숙소 장소를 지우면 그날부터 숙소 없음 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 장소를 지우면 그 장소를 숙소로 정한 날부터 숙소 없음이 되고, 확인 창이 어느 날이 비는지 알린다. 화면 말 "밤 숙소"는 "숙소"로.

**Architecture:** DB 외래 키 동작 하나(`trip_bases.place_id` → `on delete set null`)로 동작을 바꾼다. 읽는 쪽은 이미 `place_id = null` 행을 "숙소 없음"으로 다룬다. 확인 창 일차는 패널이 가진 `days[].nightBaseId` 로 순수 함수가 계산한다.

**Tech Stack:** Drizzle ORM(drizzle-kit 생성), Postgres 16(로컬), Next 16 클라이언트 컴포넌트, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-delete-lodging-place-design.md`

## Global Constraints

- 확인 창 문구(그대로): 첫 줄 `이 장소를 삭제할까요?`, 숙소인 날이 있으면 둘째 줄 `3일차부터 숙소가 비게 됩니다.` / 여럿이면 `3일차, 5일차부터 숙소가 비게 됩니다.` 줄바꿈은 `\n`.
- 마이그레이션은 `npm run db:generate` 로만 만든다. `drizzle/` 손으로 고치지 않음.
- 단위 시험 대상 `src/lib/*.ts` 는 다른 모듈을 import 하지 않는다.
- 처리방침 파일은 12/12 판 하나만, 머리 주석에 이 PR(#231)을 적는다.

## Review Focus

1. 여행 삭제·회원 탈퇴에서 `trips` cascade 와 `places` 의 set null 이 같은 행에 겹친다 → 오류 없이 모두 지워져야 한다(Task 1 로컬 확인).
2. 같은 장소가 이어진 날(3·4일차 모두 X) → "3일차부터" 하나만(Task 2 시험).
3. 여행 시작 전 날짜 행으로 첫날부터 숙소 → "1일차부터"(서버가 `nightBaseId` 로 풀어 주므로 Task 2 시험은 day 1 값으로).
4. 마지막 날(`hasNight=false`)은 세지 않는다(Task 2 시험).
5. 숙소가 아닌 장소·보기만 사용자 → 확인 창 한 줄 그대로 / 삭제 버튼 자체가 없음(Task 3 브라우저).

---

### Task 1: 외래 키를 set null 로 (마이그레이션)

**Files:**
- Modify: `src/db/schema.ts:352-363` (`onDelete: "set null"`, 위 주석 "장소가 지워지면 place_id 를 비운다 = 그날부터 숙소 없음(#118)")
- Create: `drizzle/0022_*.sql`, `drizzle/meta/*` (생성)

- [ ] `pg_ctlcluster 16 main start`, 스키마 고치고 `npm run db:generate`. 기대: 새 SQL 이 `trip_bases_place_id_places_id_fk` 를 DROP 하고 같은 이름으로 `ON DELETE set null` 로 ADD. 다른 변경 없음.
- [ ] `npm run db:migrate` 적용.
- [ ] 로컬 확인(`.claude/rules/queries.md` 방법, 앱 쿼리 함수로): 시험 사용자·여행(3박)·장소 A(1일차)·X(3일차) 행 → `deletePlace(user, trip, X)` → `listTripBases` 가 `[{1일차,A},{3일차,null}]`. 이어서 여행 삭제와 `deleteUserAccount` 가 오류 없이 지우는지(각각 새 데이터로). 끝나면 `npm run db:reset:dev`.
- [ ] `npm run lint`·`npm run typecheck` 후 커밋.

### Task 2: 확인 창 일차 계산 (순수 함수)

**Files:**
- Create: `src/lib/lodging-days.ts`, `src/lib/lodging-days.test.mjs`

**Interfaces:**
- Produces: `lodgingStartDays(days: readonly { dayNumber: number; hasNight: boolean; nightBaseId: string | null }[], placeId: string): number[]` — 일차 오름차순 입력 가정, 그 장소가 숙소인 구간의 첫 일차들. `deletePlaceConfirmText(startDays: readonly number[]): string`.

- [ ] 시험 먼저:
  - `[1:A, 2:A, 3:X, 4:X, 5:(hasNight false)]`, X → `[3]`
  - `[1:X, 2:Y, 3:X]`, X → `[1, 3]`
  - `[1:A, 2:null]`, X → `[]`
  - `[1:A, 2:(hasNight false, nightBaseId X)]`, X → `[]`
  - `deletePlaceConfirmText([])` = `"이 장소를 삭제할까요?"`; `[3]` = `"이 장소를 삭제할까요?\n3일차부터 숙소가 비게 됩니다."`; `[3,5]` = `"이 장소를 삭제할까요?\n3일차, 5일차부터 숙소가 비게 됩니다."`
- [ ] `npm test` 실패 확인 → 구현 → 통과 → 커밋.

### Task 3: 화면 연결과 "밤 숙소" → "숙소"

**Files:**
- Modify: `src/app/trips/[id]/place-row.tsx` (prop `lodgingDays: number[]`, `window.confirm(deletePlaceConfirmText(lodgingDays))`)
- Modify: `src/app/trips/[id]/trip-map-panel.tsx` (`PlaceRow` 에 `lodgingDays={lodgingStartDays(days, place.id)}`; 592행 `일차 밤 숙소` → `일차 숙소`; 659행 `밤 숙소는` → `숙소는`)
- Modify: `src/app/privacy/policy-2026-12-12.tsx:134` (`밤 숙소(날짜, 장소)` → `숙소(날짜, 장소)`, 머리 주석에 #231)
- Modify: `docs/superpowers/specs/2026-11-18-trip-places-map-design.md` §5.2 지우기·§5.5 cascade 줄에 "#118 에서 바뀜: 그날부터 숙소 없음" 표시

- [ ] 고치고 `npm run lint`·`npm run typecheck`·`npm test`.
- [ ] 브라우저 확인(`browser-check` 스킬): 숙소 장소 삭제 확인 창 문구, 취소하면 그대로, 확인하면 그날 고르기 칸 "없음"·다음 날 "아침엔" 줄 없음, 숙소 아닌 장소는 한 줄.
- [ ] 커밋 → 위험 경로 확인(`riskyFiles`) → push → PR 본문(사람 확인 필요, SQL 전문, 판정) → `/code-review`.

# 척추(모두)·잔뼈(개인) 일정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 일정 한 줄을 척추(모두) 또는 잔뼈(만든 사람 + 더해진 사람만 봄)로 나누고, 모든 일정 읽기·쓰기를 "볼 수 있나 / 고칠 수 있나" 두 규칙으로 건다. 이미 있는 개인 일정은 금액을 잃지 않고 잔뼈로 옮긴다.

**Architecture:** `schedule_items.for_user_id` = 잔뼈 주인(NULL = 척추). 잔뼈 장소는 일정 행의 새 칸에, 더해진 사람은 새 표 `schedule_item_people` 에 둔다. 권한 규칙은 새 모듈 `src/db/queries/item-access.ts` 하나에만 있고, 일정·일정 돈 쿼리는 모두 그 SQL 조각을 같은 문 안에 건다. 잔뼈는 순서를 저장하지 않고 화면·동선이 순수 함수 `hangBones` 로 척추 사이에 건다.

**Tech Stack:** Next.js 16 App Router(Server Action), React 19, Drizzle + `pg`, Postgres 16(로컬), `node --test`(`src/**/*.test.mjs`), Playwright(브라우저 확인).

**Spec:** `docs/superpowers/specs/2026-12-07-schedule-spine-design.md`(§ 번호는 이 문서). 읽을 규칙: `CLAUDE.md`, `.claude/rules/queries.md`·`migrations.md`·`budget.md`·`privacy-policy.md`·`ui.md`.

**Base:** `origin/main`(2c52df5 기준). PR #209(권한 나누기) 브랜치 위가 아니다.

## Global Constraints

- 권한 검사는 쓰기와 **같은 SQL 문 안에**. 찾을 수 없음과 권한 없음은 같은 반응(`notFound()` 또는 `{ ok: false }`). uuid 형식이 틀린 id 는 쿼리 전에 걸러 null/false.
- 일정·일정 돈 쿼리는 `item-access.ts` 의 규칙만 쓴다. 쿼리마다 `for_user_id = 나` 같은 조건을 따로 적지 않는다(§5.2). 시스템 동작(떼기·붙이기·탈퇴·여행 지우기·통계)만 예외.
- 여행 주인도 남의 잔뼈를 보지 못한다(§5.3).
- 잔뼈: 모임 돈 없음, `place_id` 없음(장소는 잔뼈 칸), `position` 늘 NULL. 잔뼈를 넣고 고쳐도 `places` 와 척추 `position` 은 바뀌지 않는다.
- 잔뼈 ↔ 척추 바꾸기 없음. 고칠 때 "누구"를 바꾸지 않는다(§3 비목표).
- 사용자 문구는 한국어, 390px 기준. 이름 뒤 조사를 붙이지 않는다("함께: 지수, 민수").
- `drizzle/` 생성 파일은 손대지 않는다. 데이터 마이그레이션 한 파일만 §5.9 절차(설정 줄 잠시 빼기 → 쓰기 → 되돌리기)로 쓴다. 셸로 파일을 쓰는 등 규칙을 돌아가지 않는다.
- 커밋 전 `npm run lint`·`npm run typecheck`·`npm test`. 커밋 끝 줄: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01RrBS7i2YgEKfUX3TPhJx6W`.
- DB 동작은 로컬 Postgres 에서 앱의 실제 쿼리 함수로 본다(`.claude/rules/queries.md` "쿼리 동작을 직접 돌려 보기"). 시나리오 스크립트는 git 에 넣지 않고 SDD 작업 폴더 `harness/` 에 둔다.

## Review Focus

1. **새 읽기 경로가 규칙을 빠뜨림**: 돈 화면(`budget-data.ts`)·동선(`day-route-loader.ts`)·지도(`map-section.tsx`)가 남의 잔뼈 제목·장소를 내보내면 안 된다 → Task 2·6 시나리오에 "남(C)으로 읽은 결과에 B 의 잔뼈 id·제목·장소가 없음".
2. **더해진 사람이 빠진 뒤 남는 돈**: 빠지거나 빼인 사람의 그 잔뼈 내 돈은 그 사람의 일정 밖으로 → Task 3 시나리오.
3. **옮기기 중복 실행**: 데이터 마이그레이션을 두 번 돌려도 결과가 같음(둘째 마이그레이션이 다시 돈다, §6) → Task 1 시나리오.
4. **나간 사람의 잔뼈·사람 행**: 나가기·내보내기·여행 지우기 뒤 남은 사람에게 그 잔뼈가 안 보이고, 나간 사람이 더해져 있던 남의 잔뼈에서 그 사람 행이 사라짐 → Task 7 시나리오.
5. **시각 없는 척추·잔뼈 섞임**: 시각 없는 척추 뒤의 잔뼈 자리 → Task 5 단위 시험.

---

### Task 1: 스키마·마이그레이션·데이터 옮기기

**Files:**
- Modify: `src/db/schema.ts`(`scheduleItems` 칸 4개·주석, 새 표 `scheduleItemPeople`)
- Create(생성): `drizzle/00NN_*.sql`(DDL, `npm run db:generate`), `drizzle/00NN+1_spine_bones_data.sql`(데이터, `--custom`)
- Modify(두 번): `.claude/settings.json`

**Interfaces:**
- Produces: `scheduleItems.placeGoogleId: text`, `placeLat: doublePrecision`, `placeLng: doublePrecision`, `placeCoordsFetchedAt: timestamp(withTimezone)` (모두 nullable). `scheduleItemPeople` = `{ scheduleItemId: uuid → schedule_items.id cascade, userId: text → user.id cascade, createdAt: timestamptz default now() }`, PK `(schedule_item_id, user_id)`, 색인 `(user_id)`. 타입 `ScheduleItemPerson`. `for_user_id` 주석: "잔뼈의 주인(만든 사람). null = 척추(모두, §5.1)".
- CHECK 는 걸지 않는다(둘째 마이그레이션, §6).

- [ ] **Step 1:** `schema.ts` 를 고치고 `npm run db:generate` → 생성된 DDL 에 칸 4개 추가·표 생성·FK·PK·색인만 있는지 본다. 커밋.
- [ ] **Step 2 (컨트롤러가 직접):** `.claude/settings.json` 의 `"Edit(./drizzle/**)",` 줄을 지운 커밋(메시지에 "데이터 마이그레이션 한 파일을 쓰려고 잠시 뺌, 다음 커밋에서 되돌림, 사용자 결정 2026-12-07"). 세션이 바뀐 설정을 읽지 못해 다음 단계가 막히면 멈추고 사용자에게 알린다.
- [ ] **Step 3:** `npx drizzle-kit generate --custom --name=spine_bones_data` 로 빈 파일을 만들고 아래 SQL 을 그대로 쓴다(각 문 사이 `--> statement-breakpoint`).

```sql
-- 0) 주인 없는 개인 일정(주인도 함께하는 사람도 아닌 for_user_id)은 척추로(§5.9-0)
UPDATE schedule_items s SET for_user_id = NULL
FROM trips t
WHERE t.id = s.trip_id AND s.for_user_id IS NOT NULL AND s.for_user_id <> t.user_id
  AND NOT EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = s.trip_id AND m.user_id = s.for_user_id);
-- 1) 잔뼈에 붙은 돈 중 잔뼈 주인의 내 돈이 아닌 행(모임·남의 내 돈)은 일정 밖으로(§5.9-1)
UPDATE budget_items b
SET schedule_item_id = NULL,
    title = LEFT(COALESCE(NULLIF(s.title, ''), p.label, NULLIF(s.place, ''), '지운 일정'), 100),
    date = s.date, updated_at = now()
FROM schedule_items s LEFT JOIN places p ON p.id = s.place_id
WHERE b.schedule_item_id = s.id AND s.for_user_id IS NOT NULL
  AND b.owner_user_id IS DISTINCT FROM s.for_user_id;
-- 2) 잔뼈가 이은 모두의 장소는 잔뼈 칸으로 복사하고 잇기를 끊는다(장소 행은 남김, §5.9-2)
UPDATE schedule_items s
SET place_google_id = p.google_place_id, place_lat = p.lat, place_lng = p.lng,
    place_coords_fetched_at = p.coords_fetched_at, place = p.label, place_id = NULL
FROM places p
WHERE p.id = s.place_id AND s.for_user_id IS NOT NULL;
-- 3) 잔뼈는 순서를 저장하지 않는다(§5.5)
UPDATE schedule_items SET position = NULL WHERE for_user_id IS NOT NULL AND position IS NOT NULL;
```

- [ ] **Step 4:** 이 파일과 journal 을 커밋.
- [ ] **Step 5 (컨트롤러가 직접):** `.claude/settings.json` 을 되돌리는 커밋. `git diff origin/main -- .claude/settings.json` 이 비어 있어야 한다.
- [ ] **Step 6:** `pg_ctlcluster 16 main start` → `npm run db:migrate`. 시나리오 `harness/t1-migrate.mts`(옮기기 전 모양의 시험 행을 넣고, 데이터 SQL 파일 내용을 `pg` 로 직접 두 번 실행): 넣을 것 — 여행 T(주인 A, 멤버 B), B 의 개인 일정 X(장소 P 이음, position 2, 모임 돈 1000, A 의 내 돈 300, B 의 내 돈 200), 나간 사람 Z 앞 일정 Y, 척추 S(모임 돈 500). 기대:
  - X: `place_id` NULL, `place_google_id`·좌표·`place` = P 값, `position` NULL. P 는 `places` 에 남음.
  - X 의 모임 1000·A 의 300 은 `schedule_item_id` NULL, 제목 = X 제목, 날짜 = X 날짜. B 의 200 은 X 에 그대로.
  - Y: `for_user_id` NULL. S 와 S 의 모임 500 그대로.
  - 여행별 모임 합계·사람별 내 돈 합계가 전후 같음. 두 번째 실행 뒤에도 모두 같음.
- [ ] **Step 7:** 운영자에게 드릴 집계 SQL(0~2 단계별 `count(*)` 만, 내용 없음)을 SDD 작업 폴더 `prod-counts.sql` 에 둔다(PR 본문에 옮김).

### Task 2: 권한 모듈과 일정 읽기·공통 쓰기

**Files:**
- Create: `src/db/queries/item-access.ts`
- Modify: `src/db/queries/schedule-items.ts`(`listScheduleItems`·`getScheduleItem`·`setScheduleItemDone`·`deleteScheduleItem`·`updateScheduleItem`·`updateScheduleItemWithNewPlace`·`createScheduleItem`·`createScheduleItemWithNewPlace`, `writableItemCondition`·`forUserAllowed` 제거)

**Interfaces:**
- Produces (`item-access.ts`, `import "server-only"`):
  - `visibleItem(userId: string): SQL` — query builder 용(`scheduleItems` 칸). `for_user_id IS NULL OR for_user_id = userId OR EXISTS(schedule_item_people p WHERE p.schedule_item_id = schedule_items.id AND p.user_id = userId)`.
  - `visibleItemSql(alias: string, userId: string): SQL` — 원시 SQL 용(같은 뜻, 별칭은 코드에 적은 값만).
  - `spineWritableSql(tripId: string): SQL` — 척추 쓰기의 "여행 규칙". 이 PR 에서는 `NOT isRecordTripSql(tripId)`. (권한 나누기 PR 이 여기만 바꾼다.)
  - `editableItem(userId: string, tripId: string): SQL` / `editableItemSql(alias, userId, tripId): SQL` — `(for_user_id IS NULL AND spineWritable) OR for_user_id = userId`.
  - 모든 조각은 여행 접근(`accessibleTrips`)을 포함하지 않는다. 부르는 쪽이 지금처럼 `inAccessibleTrip` 과 함께 건다.
- `listScheduleItems`·`getScheduleItem` → `inAccessibleTrip AND visibleItem`.
- `setScheduleItemDone`·`deleteScheduleItem`(의 `s` CTE) → `itemCondition AND editableItem`.
- 척추 쓰기 함수(`createScheduleItem`·`createScheduleItemWithNewPlace`·`updateScheduleItem`·`updateScheduleItemWithNewPlace`)는 척추만: 넣기는 `for_user_id = NULL` 로 넣고 `spineWritableSql` 을 건다. 고치기는 대상에 `for_user_id IS NULL AND editableItem`. `ScheduleInput.forUserId` 는 Task 3 에서 없어지므로 이 Task 에서는 척추 함수가 그 값을 무시하고 NULL 로 쓴다.

- [ ] **Step 1:** 시나리오 `harness/t2-access.mts` 를 먼저 쓴다(실패해야 함). 여행 T(주인 A, 멤버 B·C), B 의 잔뼈 X(C 를 `schedule_item_people` 에 직접 넣음), B 의 잔뼈 W(아무도 안 더함), 척추 S. 기대:
  - `listScheduleItems(A)` 에 X·W 없음, S 있음. `listScheduleItems(C)` 에 X 있음·W 없음. `getScheduleItem(A, T, W)` = null.
  - `setScheduleItemDone(C, T, X, true)` = false, `(B, T, X, true)` = true, `(A, T, W, true)` = false. `deleteScheduleItem(A, T, W)` = false, W 그대로.
  - `updateScheduleItem(B, T, X, …)` = false(척추 함수로 잔뼈 못 고침).
  - 기록 여행 R(주인 B)의 척추 사본 = 고치기·완료 false, R 의 잔뼈(for_user_id = B) = true.
- [ ] **Step 2:** `item-access.ts` 를 만들고 위 함수들을 바꾼다. 쿼리 파일 머리 주석에 "일정 권한은 item-access.ts 두 규칙만"을 적는다.
- [ ] **Step 3:** 시나리오 통과, `npm run lint`·`typecheck`·`npm test` 통과(이 단계에서 깨지는 단위 시험은 Task 3·5 에서 고치는 것이 아니면 여기서 고친다). 커밋.

### Task 3: 잔뼈 넣기·고치기·사람 더하기·빠지기 (쿼리 + Server Action + 입력)

**Files:**
- Modify: `src/lib/schedule-input.ts`, `src/lib/schedule-input.test.mjs`
- Modify: `src/db/queries/schedule-items.ts`(잔뼈 함수, 사람 함수)
- Modify: `src/app/trips/schedule-actions.ts`(넣기·고치기 분기, `checkForUser` 제거, 새 액션)

**Interfaces:**
- `ScheduleFields.forUserId: string` → `ScheduleFields.who: string`(양식 값 `"all"` | `"mine"`, 빈 값 = `"all"`). `ScheduleInput.forUserId` → `ScheduleInput.mine: boolean`. 그 밖의 값은 필드 오류 `WHO_INVALID = "모두의 일정인지 내 일정인지 다시 골라 주세요."`(`FOR_USER_INVALID`·`FOR_USER_ID_PATTERN` 제거).
- `type BonePlace = { googlePlaceId: string; label: string; lat: number | null; lng: number | null; fetchedAt: Date }`
- `createBoneItem(userId: string, tripId: string, input: ScheduleInput, place: BonePlace | null, copyFromPlaceId: string | null): Promise<string | null>` — 한 문. `for_user_id = userId`(입력으로 받지 않음), 여행 접근만 필요(기록 여행 포함). `copyFromPlaceId` 면 같은 문에서 그 여행의 `places` 행 값을 잔뼈 칸에 복사(없으면 0행 → null). `place_id` 는 늘 NULL, `position` NULL.
- `updateBoneItem(userId, tripId, itemId, input: ScheduleInput, place: BonePlace | null | "keep", copyFromPlaceId: string | null): Promise<boolean>` — 대상 `for_user_id = userId`(= `editableItem` 의 잔뼈 갈래와 같은 뜻이지만 함수 안에서는 `editableItem AND for_user_id IS NOT NULL` 로 건다). 장소를 지우면 잔뼈 장소 칸 넷과 `place` 를 비운다.
- `listScheduleItemPeople(userId: string, tripId: string): Promise<{ itemId: string; userId: string }[]>` — 내가 볼 수 있는 잔뼈의 사람 행만.
- `setScheduleItemPeople(userId: string, tripId: string, itemId: string, peopleIds: string[]): Promise<boolean>` — 한 문(CTE): 대상이 내 잔뼈일 때만, 새 목록 = 여행 주인·함께하는 사람 중 잔뼈 주인 아닌 사람만 넣고(나머지는 조용히 버림), 목록에서 빠진 사람 행은 지우고 **그 사람들의 그 잔뼈 내 돈은 일정 밖으로**(제목·날짜 규칙 = `deleteScheduleItem`). 상한 20명.
- `leaveScheduleItem(userId: string, tripId: string, itemId: string): Promise<boolean>` — 내 사람 행을 지우고 내 그 잔뼈 내 돈을 일정 밖으로. 한 문.
- Server Action: `createScheduleItemAction`·`updateScheduleItemAction` 은 `parsed.value.mine` 으로 갈래. 고치기는 지금 일정이 잔뼈면 잔뼈 갈래, 척추면 척추 갈래(양식이 보낸 `who` 는 고치기에서 무시). 잔뼈 Google 장소(기록 여행에서도 됨): `findPlaceIdByGoogleId` 로 이 여행에 같은 장소가 있으면 `copyFromPlaceId`(Google 안 부름), 없으면 `fetchPlaceCoords` 만 부르고(지역 Place ID·장소 수 상한 없음) `BonePlace` 로 넣는다. 잔뼈의 "같이 갈 사람"은 양식 필드 `people`(여러 값)로 받아 넣기·고치기 성공 뒤 `setScheduleItemPeople`. 사람 바꾸기는 넣기·고치기 액션 안에서만 한다(따로 액션 없음). 새 액션은 `leaveScheduleItemAction(tripId: string, itemId: string): Promise<void>`(실패면 `notFound()`) 하나.
- 잔뼈 넣기·고치기 뒤에는 `settleDayOrder` 를 부르지 않는다(Task 5 가 척추 전용으로 바꾼다).

- [ ] **Step 1:** `schedule-input.test.mjs` 의 forUserId 시험을 `who` 시험으로 바꾼다: `who: ""`·`"all"` → `mine: false`, `"mine"` → `true`, `"x"` → `errors.who === WHO_INVALID`. 실패 확인.
- [ ] **Step 2:** `schedule-input.ts` 를 바꿔 통과.
- [ ] **Step 3:** 시나리오 `harness/t3-bones.mts`(실패 먼저): B 가 `createBoneItem` 으로 Google 장소 G 잔뼈 → `places` 행 수 그대로, 척추 `position` 그대로. 이미 있는 장소 P 를 고르면 P 값이 복사되고 `place_id` NULL. `setScheduleItemPeople(B, T, X, [C, Z(여행 밖), B])` → 사람 행은 C 만. C 가 X 에 내 돈 300 → `setScheduleItemPeople(B, T, X, [])` 뒤 C 의 300 은 일정 밖(제목 = X 제목), C 는 X 를 못 봄. `leaveScheduleItem` 도 같은 결과. A 가 `setScheduleItemPeople(A, T, X, …)` = false. `updateBoneItem(C, T, X, …)` = false.
- [ ] **Step 4:** 쿼리·액션 구현, 시나리오 통과, lint·typecheck·test, 커밋.

### Task 4: 일정의 돈 쓰기를 규칙에 맞추기

**Files:**
- Modify: `src/db/queries/budget.ts`(`scheduleSideWritable`, `setScheduleItemAmounts`, `setScheduleItemActual`)
- Modify: `src/lib/budget-wallets.ts`, `src/lib/budget-wallets.test.mjs`

**Interfaces:**
- 일정 돈 쓰기의 일정 조건 = `inAccessibleTrip AND visibleItemSql("si", userId) AND (owner IS NOT NULL OR (si.for_user_id IS NULL AND spineWritableSql(tripId)))`. 지금의 `sideWritable` 은 이 조건으로 바꾼다(기록 여행의 모임 막기는 `spineWritableSql` 이 맡음). 일정 밖 항목 쓰기(`createExtraItem` 등)는 그대로.
- `budget-wallets.ts`: `defaultSideFor(mode: BudgetMode, isBone: boolean): Side`(잔뼈 → `"mine"`, 아니면 `defaultSide(mode)`), 새 `itemSides(mode: BudgetMode, isBone: boolean, has: { shared: boolean; mine: boolean }): Side[]`(잔뼈 → `["mine"]`, 아니면 `visibleSides`). 예산 방식이 "모임만"인 여행에서도 잔뼈에는 내 돈 칸을 보인다(Claude 판단: 잔뼈에는 내 돈만 붙으므로, 칸을 숨기면 잔뼈 돈을 적을 곳이 없다).

- [ ] **Step 1:** `budget-wallets.test.mjs` 에 `itemSides("shared", true, {shared:false,mine:false})` → `["mine"]`, `itemSides("both", false, …)` → `visibleSides` 와 같음, `defaultSideFor("both", true)` → `"mine"`, `defaultSideFor("both", false)` → `"shared"`. 실패 확인 → 구현 → 통과.
- [ ] **Step 2:** 시나리오 `harness/t4-money.mts`(실패 먼저): B 의 잔뼈 X 에 B 가 모임 쪽 금액 → false(행 없음). C(안 더해짐)가 X 에 내 돈 → false. C 를 더한 뒤 내 돈 → true. 척추 S 의 모임 쪽은 A 가 true. 기록의 척추 사본 모임 쪽 false·내 돈 true.
- [ ] **Step 3:** 구현, 통과, 호출부(`defaultSideFor` 쓰는 화면) 컴파일 맞춤, lint·typecheck·test, 커밋.

### Task 5: 잔뼈 걸기 순서

**Files:**
- Modify: `src/lib/schedule-order.ts`, `src/lib/schedule-order.test.mjs`
- Modify: `src/lib/schedule.ts`(`groupSchedule`), `src/lib/schedule.test.mjs`
- Modify: `src/db/queries/schedule-items.ts`(`listDayOrder`·`writeDayOrder` 척추만), `src/app/trips/schedule-actions.ts`(`settleDayOrder` 는 척추 넣기·고치기 뒤에만, `reorderScheduleItemsAction` 은 척추 id 만)

**Interfaces:**
- `hangBones<T extends { id: string; time: string | null; forUserId: string | null }>(dayItems: T[]): T[]` — 입력은 한 날의 일정을 지금 정렬(`compareScheduleItems`/SQL `itemOrder`)대로 늘어놓은 것. 척추(`forUserId === null`)와 잔뼈를 각자 상대 순서를 지켜 나눈 뒤, 척추를 걸으며 기준 시각(시각이 있으면 그것, 없으면 앞 척추의 기준 시각, 맨 앞이면 하루 시작)을 정하고, 시각 있는 잔뼈는 기준 시각 ≤ 잔뼈 시각인 마지막 척추 바로 뒤에(그런 척추가 없으면 맨 앞), 시각 없는 잔뼈는 맨 뒤에 둔다. 같은 자리 잔뼈끼리는 입력 순서. 시각 비교는 앞 5글자.
- `groupSchedule` 은 날짜별로 정렬한 뒤 `hangBones` 를 적용한다(여행 기간 밖 날짜도).
- `listDayOrder`·`writeDayOrder` 는 `for_user_id IS NULL` 만 읽고 쓴다(잔뼈 id 가 섞여 오면 `writeDayOrder` 가 false).

- [ ] **Step 1:** `schedule-order.test.mjs` 에 `hangBones` 시험(실패 먼저). 표기: 척추 = `{id, time}`(forUserId null), 잔뼈 = `{id, time, forUserId:"b"}`.
  - `[A 10:00, B 13:00, C 18:00]` + 잔뼈 `[x 11:30, y 15:00]` → `A x B y C`
  - 잔뼈 `13:00` 은 `B 13:00` 뒤 → `A B x C`
  - `[U null, A 10:00]` + `x 08:00` → `U x A`
  - `[A 10:00, U null, B 13:00]` + `x 11:00` → `A U x B`
  - `[A 10:00]` + `x 09:00` → `x A`
  - 시각 없는 잔뼈 → 맨 뒤, 둘이면 입력 순서
  - 척추 없음 → 잔뼈 입력 순서 그대로
  - 잔뼈 없음 → 입력 그대로(같은 배열 내용)
- [ ] **Step 2:** 구현 → 통과. `schedule.test.mjs` 에 `groupSchedule` 이 잔뼈를 건 순서로 돌려주는 시험 하나.
- [ ] **Step 3:** `listDayOrder`·`writeDayOrder`·액션을 바꾸고 시나리오 `harness/t5-order.mts`: 척추 S1·S2 를 끌어 옮긴 순서(position 0,1)로 둔 뒤 B 가 잔뼈를 넣고 고쳐도 S1·S2 `position` 그대로, 잔뼈 `position` NULL. `writeDayOrder` 에 잔뼈 id 를 섞으면 false.
- [ ] **Step 4:** lint·typecheck·test, 커밋.

### Task 6: 지도·동선의 잔뼈 장소

**Files:**
- Modify: `src/lib/day-route.ts`, `src/lib/day-route.test.mjs`
- Modify: `src/app/trips/[id]/map-section.tsx`, `src/app/trips/day-route-loader.ts`, `src/app/trips/[id]/map-types.ts`, `src/app/trips/[id]/trip-map-panel.tsx`
- Modify: `src/db/queries/schedule-items.ts`(좌표 갱신)

**Interfaces:**
- `boneRoutePlaceId(itemId: string): string` = `` `item:${itemId}` ``.
- `withBonePlaces<T extends ScheduleRow & { placeGoogleId: string | null; place: string | null; placeLat: number | null; placeLng: number | null }>(items: T[]): { rows: T[]; places: RoutePlace[] }` — 잔뼈 중 `placeGoogleId` 가 있는 행은 `placeId = boneRoutePlaceId(id)` 로 바꾼 사본을, 그 열쇠의 `RoutePlace`(`label = place ?? ""`, 좌표)를 `places` 로 돌려준다. 척추 행은 그대로.
- `routeItemsFor` 는 지운다(SQL 이 이미 거름). `routesByDate`·`daySignature` 호출부는 `withBonePlaces` 결과의 `rows` 와, `routePlaces` 에 `places` 를 더한 지도를 쓴다. 동선 순서는 날마다 `hangBones` 적용 순서(Task 5).
- `PanelDay.bonePlaces: PanelPlace[]` — 그날 동선에 든 잔뼈 장소(`id = boneRoutePlaceId`, `category: "etc"`, `memo: null`, `scheduleDays: [그날]`, `regionLabel: ""`, `region` 빈 값). 패널은 그날 보기에서 `placesById` 에 이것을 더해 핀·구간을 그린다. "가 볼 곳"·[전체] 목록에는 넣지 않는다.
- `setBoneCoords(userId: string, tripId: string, itemId: string, coords: { lat: number; lng: number } | null): Promise<void>` — 보이는 잔뼈에만(시스템 동작, `setPlaceCoords` 와 같은 모양). 지도 칸의 `refreshStaleCoords` 가 `needsCoordsRefresh` 로 30일 지난 잔뼈 좌표도 갱신한다.

- [ ] **Step 1:** `day-route.test.mjs` 의 `routeItemsFor` 시험을 지우고 `withBonePlaces` 시험(실패 먼저): 척추 행 그대로, 장소 있는 잔뼈는 `placeId = "item:<id>"` 와 그 `RoutePlace`, 장소 없는 잔뼈는 `placeId` null 그대로. `routesByDate` 에 넣으면 잔뼈 정류장이 순서대로 들어감.
- [ ] **Step 2:** 구현 → 통과. 시나리오 `harness/t6-route.mts`: C 로 `loadDayRoute` 를 부른 결과에 B 의 잔뼈 열쇠·장소 이름이 없고, B·(더해진) D 에게는 있음.
- [ ] **Step 3:** lint·typecheck·test, 커밋.

### Task 7: 나가기·내보내기·여행 지우기·붙이기·탈퇴

**Files:**
- Modify: `src/db/queries/trip-records.ts`(`detachMembersCtes`)
- Check(고칠 것이 있으면): `src/db/queries/trip-records.ts`(`reattachRecordCtes`), `src/db/queries/user-deletion.ts`

**Interfaces:**
- `detachMembersCtes` 에 CTE 둘: 기록으로 옮기는 잔뼈(`moved_mine`)의 `schedule_item_people` 행 지우기, 나가는 사람의 남의 잔뼈 사람 행 지우기. 기존 `kept_on_mine`·`money_moves` 는 그대로(나간 사람의 남의 잔뼈 내 돈 → 기록의 일정 밖, 남은 사람의 나간 사람 잔뼈 내 돈 → 원래 여행의 일정 밖). `moved_mine` 의 `place_id` 다시 잇기는 잔뼈에선 NULL 그대로이고 잔뼈 장소 칸은 행과 함께 간다.

- [ ] **Step 1:** 시나리오 `harness/t7-detach.mts`(실패 먼저): T(주인 A, B, C). B 의 잔뼈 X(C 더함, C 내 돈 300), C 의 잔뼈 Y(B 더함, B 내 돈 200).
  - B 나가기(`leaveTrip`) → X 는 B 의 기록으로, X 의 사람 행 없음, C 는 X 를 못 봄, C 의 300 은 T 의 일정 밖. Y 의 B 사람 행 없음, B 의 200 은 B 기록의 일정 밖.
  - A 가 C 를 내보내기(`removeMember`) → 같은 모양.
  - A 가 T 지우기 → B·C 의 잔뼈가 각자 기록으로, 사람 행 없음.
  - 붙이기(`reattachRecordCtes` 경로) → B 의 잔뼈가 T 로 돌아오고 B 에게만 보임.
  - B 탈퇴(`deleteUserAccount`) → B 의 잔뼈·사람 행 사라지고, 남의 내 돈은 일정 밖.
- [ ] **Step 2:** 구현 → 통과, lint·typecheck·test, 커밋.

### Task 8: 화면

**Files:**
- Modify: `src/app/trips/[id]/schedule-section.tsx`, `schedule-editor.tsx`, `schedule-item-form.tsx`, `schedule-day-items.tsx`, `budget-data.ts`(쪽 계산이 `itemSides` 를 쓰게)
- Remove(안 쓰이면): `listScheduleForUserNames`

**Interfaces:**
- `ScheduleSection` 은 `listScheduleItemPeople` 을 함께 읽어 줄마다 `bone: null | { ownerId: string; ownerLabel: string; people: { userId: string; label: string }[]; mine: boolean }` 를 넘긴다(이메일 없이 이름만, `.claude/rules/queries.md` 공유 규칙).
- 문구(그대로):
  - 넣기 양식 고르기 라벨 `누구의 일정`, 선택지 `모두의 일정` / `내 일정`. `내 일정` 밑 안내 `내 일정은 나와 같이 갈 사람에게만 보여요.`
  - `같이 갈 사람` 칸: 여행 사람(나 빼고) 체크. 사람이 없으면 칸을 그리지 않는다.
  - 줄: 내 잔뼈 `나`(더한 사람 있으면 `나 · 함께: 지수, 민수`), 남이 더해 준 잔뼈 `만든 사람: {이름}`, 버튼 `빠지기`, 확인 `이 일정에서 빠질까요? 내 돈은 일정 밖으로 옮겨져요.`
- 잔뼈 줄은 앞 척추 아래 들여 쓴 가지(§5.10 그림). 남이 만든 잔뼈에는 고치기·지우기·완료가 없고 `빠지기` 와 내 돈 칸만. 잔뼈는 끌어 옮기기 대상이 아니다.
- 고치기 양식: 척추면 "누구" 칸 없음, 잔뼈면(주인에게만) `같이 갈 사람` 칸.
- 줄의 빠른 실제 칸: 내 돈 실제 칸은 완료와 상관없이 열 수 있다(§5.6).

- [ ] **Step 1:** 구현. `run`·`browser-check` 스킬로 앱을 띄우고 Playwright(390px)로 두 계정 확인: B 가 잔뼈(장소 검색)를 넣으면 B 화면에 가지로, A 화면엔 없음, "가 볼 곳"에도 없음. C 를 더하면 C 화면에 `만든 사람: B` 와 `빠지기`, 고치기 버튼 없음. 척추 끌어 옮기기 뒤 잔뼈를 넣어도 척추 순서 그대로. 잔뼈 양식에는 내 돈 칸만.
- [ ] **Step 2:** 남의 쿠키로 B 잔뼈 고치기·지우기·사람 바꾸기 액션을 다시 보내 404 또는 `{ok:false}` 와 DB 변화 없음.
- [ ] **Step 3:** lint·typecheck·test, 커밋.

### Task 9: 처리방침·규칙 문서·상태

**Files:**
- Create: `src/app/privacy/policy-<시행일>.tsx`, `src/app/privacy/<시행일>/page.tsx`
- Modify: `src/app/privacy/bodies.tsx`, `src/lib/privacy-versions.ts`, `src/lib/privacy-versions.test.mjs`
- Modify: `.claude/rules/queries.md`, `.claude/rules/budget.md`, `docs/status.md`

**Interfaces:**
- 새 판(시행일 = 예정 머지일, 한국 날짜. 머지가 늦어지면 판 이름을 머지일로 바꾸고 다시 확인 요청): `2026-12-12` 판을 복사해 "함께하기에서 생기는 정보"에 `개인 일정에 함께 더한 사람` 을 넣고, 개인 일정은 만든 사람과 더한 사람만 본다고 적는다. 잔뼈 장소의 Google Place ID·좌표는 기존 장소 항목과 같은 보관 규칙이라고 적는다. 불리하지 않은 변경(시행 예정 공지 없음).
- `queries.md`: "일정 권한" 항목 — 일정·일정 돈 쿼리는 `item-access.ts` 의 `visibleItem`·`editableItem`(·`spineWritableSql`)만, `for_user_id` = 잔뼈 주인, 잔뼈 규칙(모임 돈·`place_id`·`position` 없음), 사람 표. `#90 누구` 서술을 이것으로 바꾼다.
- `budget.md`: "실제 지출은 완료된 일정에만…" 줄을 지금 동작(완료와 상관없이 실제를 쓴다, 완료 풀기는 실제를 지우지도 막지도 않는다)으로 고친다.
- `status.md` 롤백 금지선에 `척추·잔뼈(머지 커밋 머지 뒤 채움): 옛 코드가 schedule_item_people 를 몰라 개인 일정이 모두에게 보인다.`

- [ ] **Step 1:** 처리방침 판 추가, `privacy-versions.test.mjs` 갱신 → `npm test` 통과. `/privacy`, `/privacy/2026-12-12`, 새 판 주소가 뜨는지 확인.
- [ ] **Step 2:** 문서 세 개 고치기, lint·typecheck·test, 커밋.
- [ ] **Step 3:** 위험 경로 확인: `git fetch origin main` 후 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'`. PR 본문 맨 위 "사람 확인 필요"에 위험 경로·설정 줄 빼고 되돌린 두 커밋·롤백 금지선·데이터 옮기기 판정(쉬운 말)·SQL 전문·운영자 집계 SQL 을 적는다(`.claude/rules/migrations.md`).

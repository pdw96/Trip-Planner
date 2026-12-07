# 함께하는 사람 권한 나누기 PR 1 (#104) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 함께하는 사람마다 보기만/고치기를 두고, 보기만인 사람은 모두의 것을 못 바꾸되 내 몫(나만 일정·내 돈·내 예산)은 쓰게 한다. 탈퇴 때 넘겨받는 사람은 고치기인 사람이 먼저다.

**Architecture:** `trip_members.role` 칸 하나(마이그레이션 2개). 지금 모든 쓰기가 거는 두 조건 — 모두의 것 `editableTrips(userId)`, 내 몫 "기록이면 그 행이 내 것"(`isRecordTripSql`) — 을 넓힌다: `editableTrips` 는 고치기인 멤버만, 내 몫 조건은 "기록 OR 보기만인 멤버"(`sharedReadOnlySql`). 화면은 지금 기록 여행이 쓰는 "내 몫만" 갈래(`record` prop)를 `mineOnly` 로 바꿔 보기만에도 쓴다. PR 2(주인 넘기기·탈퇴 때 고르기)는 이 PR 머지 뒤 따로 계획한다.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle 0.45 + `pg`, 로컬 Postgres 16(시험 하네스, scratchpad, 커밋 안 함), node:test, Playwright(`browser-check` 스킬).

**Spec:** `docs/superpowers/specs/2026-12-04-member-roles-design.md`(§5.1–§5.4, §5.6 의 PR 1 몫, §5.7–§5.9)

## Global Constraints

- 권한 값은 `'viewer'`(보기만) | `'editor'`(고치기) 둘뿐. 이미 있는 멤버 행은 `'editor'`, 새 행 기본값은 `'viewer'`.
- 권한 확인은 쓰기와 같은 SQL 문 안에 둔다. Server Action 의 `canEdit` 검사는 Google 호출을 아끼는 편의일 뿐이고, 막는 것은 쿼리다.
- 권한 없음·남의 것·없는 것은 똑같이 "찾을 수 없음"(`notFound()` 또는 지금 쓰는 0행 응답).
- 권한은 주인만 바꾼다. 떼어 낸 기록(`detached_at IS NOT NULL`)에는 멤버가 없고 권한 바꾸기도 없다.
- 떼어 낸 기록의 동작은 바뀌지 않는다(일정 순서 바꾸기 허용, Google 장소로 새 장소 만들기 막힘 포함).
- 보기만인 사람: 내 나만 일정(누구 = 본인)을 넣고·고치고·지우고·완료 체크하고, 그때 Google 장소를 고르면 새 장소를 만든다. 장소만 넣기·고치기·지우기, 숙소, 예산 설정의 모임 쪽, 모임 지출, 일정 순서 직접 바꾸기, 여행 정보 고치기는 못 한다. 모두 일정 위에 내 돈은 붙인다.
- 화면 문구(한국어, 그대로): 보기만 알림 `보기만 할 수 있는 여행이에요. 내 일정과 내 돈은 적을 수 있어요.` / 초대 화면 `처음에는 보기만 할 수 있어요. 주인이 고치기로 바꿔 줄 수 있어요.` / 예산 통화 없음 `주인이나 고치기인 사람이 예산 통화를 먼저 정해야 내 돈을 적을 수 있어요.` / 목록 표시 `· 보기만`.
- 화면에 이메일을 내지 않는다(이름·사진만). 로그에 이름·이메일·user id 를 남기지 않는다.
- 생성된 마이그레이션(`drizzle/`)은 손으로 고치지 않는다.
- 위험 경로: `src/db/schema.ts`, `drizzle/`, `.claude/` → PR 맨 위 "사람 확인 필요", `human-approved` 필요. Claude 는 라벨을 붙이지 않는다.
- **머지는 2026-12-12 이후**(처리방침 새 판이 지금 판 시행일보다 뒤여야 함). 처리방침 새 판의 시행일 = 머지(배포)하는 날.
- 커밋 전 `npm run lint`(출력을 파일로, 종료 코드 따로), `npm run typecheck`, `npm test`.

## Review Focus

1. **보기만인 사람이 모두 일정을 "나만(나)"으로 고쳐 보냄** — 0행. 새 값이 본인이어도 지금 행이 내 것이 아니면 못 고친다. Task 3 시나리오 `viewer-claims-shared`.
2. **보기만인 사람이 모두 일정을 Google 장소로 고쳐 보냄**(`updateScheduleItemWithNewPlace`) — 0행이고 장소도 생기지 않는다. Task 3 시나리오 `viewer-newplace-on-shared`.
3. **양식을 연 채 보기만으로 내려간 뒤 저장** — 모두의 것 저장은 0행(화면은 "찾을 수 없음"), 내 나만 일정 저장은 된다. Task 3 시나리오 `demoted-mid-edit`.
4. **주인 아닌 사람·남의 여행·기록 여행·멤버 아닌 대상으로 권한 바꾸기** — 모두 false, 아무것도 안 바뀐다. Task 2 시나리오 `set-role-guards`.
5. **보기만인 사람이 내 나만 일정을 넣어 그날 순서가 다시 매겨짐** — 넣기는 되고(순서 다시 매기기 포함), 직접 순서 바꾸기 요청만 `{ ok: false }`. Task 3 시나리오 `viewer-insert-renumbers` · Task 4 Step 2.

---

## File Structure

- Modify `src/db/schema.ts` — `tripMembers.role`. **위험 경로.**
- Create `drizzle/0014_*.sql`, `drizzle/0015_*.sql`(+ `meta/`) — `npm run db:generate` 가 만든다. **위험 경로.**
- Modify `src/db/queries/trips.ts` — `editableTrips` 넓힘, `isViewerSql`·`sharedReadOnlySql` 새로, `getTrip` 의 `canEdit`.
- Modify `src/db/queries/trip-members.ts` — `TripPerson.role`, `setMemberRole`, `joinTrip` 의 `role`.
- Modify `src/db/queries/schedule-items.ts` — 내 몫 조건 교체, 새 장소 경로 두 함수, `writeDayOrder` 의 보기만 조건.
- Modify `src/db/queries/budget.ts` — `sideWritable`·`rowWritableSql`·`deleteExtraItem` 교체.
- Modify `src/db/queries/user-deletion.ts` — `heirSql` 순서.
- Modify `src/app/trips/member-actions.ts`, `schedule-actions.ts`, `place-actions.ts`, `budget-actions.ts`.
- Modify `src/app/trips/[id]/page.tsx`, `edit/page.tsx`, `members-section.tsx`, `member-buttons.tsx`, `schedule-section.tsx`, `schedule-editor.tsx`, `map-section.tsx`, `trip-map-panel.tsx`, `budget-section.tsx`, `budget-area.tsx`, `budget-card.tsx`(그리고 `record` 를 받는 그 아래 컴포넌트), `src/app/invite/page.tsx`(또는 `join-button.tsx`).
- Create `src/app/privacy/policy-<시행일>.tsx`, `src/app/privacy/<시행일>/page.tsx`; Modify `src/app/privacy/bodies.tsx`, `src/lib/privacy-versions.ts`.
- Modify `docs/status.md`(롤백 금지선), `.claude/rules/queries.md`(권한 조건 줄). **`.claude/` 위험 경로.**
- scratchpad(커밋 안 함): `roles-104/run.mts` — 로컬 Postgres 시험 하네스.

---

### Task 1: 권한 칸과 마이그레이션 두 개

**Files:**
- Modify: `src/db/schema.ts:160-177`
- Create: `drizzle/0014_*.sql`, `drizzle/0015_*.sql`, `drizzle/meta/*`(생성)

**Interfaces:**
- Produces: `tripMembers.role: text("role").notNull()`, 타입 `"viewer" | "editor"`(`$type`), CHECK `trip_members_role_check`(`role IN ('viewer','editor')`). 내보내기 `export type MemberRole = "viewer" | "editor"`(schema.ts).

- [ ] **Step 1: 칸 추가(기본값 editor)** — `role: text("role").$type<MemberRole>().notNull().default("editor")`, 테이블 제약에 `check("trip_members_role_check", sql\`${t.role} IN ('viewer', 'editor')\`)`.
- [ ] **Step 2: 생성** — Run: `npm run db:generate`. Expected: `drizzle/0014_*.sql` 에 `ALTER TABLE "trip_members" ADD COLUMN "role" text DEFAULT 'editor' NOT NULL;` 와 CHECK 추가 문.
- [ ] **Step 3: 기본값 viewer 로** — `.default("viewer")` 로 바꾸고 다시 `npm run db:generate`. Expected: `drizzle/0015_*.sql` 이 `ALTER TABLE "trip_members" ALTER COLUMN "role" SET DEFAULT 'viewer';` 한 문. 다른 문이 섞이면 멈추고 원인(스냅숏 어긋남)을 본다.
- [ ] **Step 4: 로컬 적용과 확인** — `pg_ctlcluster 16 main start` → 적용 전 시험 멤버 행 하나를 넣어 둔다(`browser-check` 스킬의 `e2e-test-` 계정 방식) → `npm run db:migrate` → `SELECT role FROM trip_members` 가 그 행 `editor`, 그 뒤 `role` 없이 넣은 새 행은 `viewer`, `role = 'admin'` 넣기는 CHECK 오류. 확인 뒤 `npm run db:reset:dev`.
- [ ] **Step 5: 커밋** — `git add src/db/schema.ts drizzle/ && git commit -m "trip_members.role: 보기만/고치기 칸 (#104)"`.

---

### Task 2: 권한 조각, 화면용 값, 권한 바꾸기 쿼리 + 시험 하네스

**Files:**
- Modify: `src/db/queries/trips.ts:27-55,100-118`, `src/db/queries/trip-members.ts:16-69,166-206`
- scratchpad: `roles-104/run.mts`

**Interfaces:**
- Consumes: Task 1 의 `tripMembers.role`, `MemberRole`.
- Produces:
  - `editableTrips(userId: string): SQL` — `detached_at IS NULL AND (trips.user_id = userId OR EXISTS(멤버 행 role = 'editor'))`. 지금과 같은 제약(별칭 없는 `trips` FROM).
  - `isViewerSql(userId: string, tripId: string): SQL` — `EXISTS (SELECT 1 FROM trip_members v WHERE v.trip_id = $tripId::uuid AND v.user_id = $userId::text AND v.role = 'viewer')`. 하위 쿼리라 어느 쿼리에서나 쓴다. tripId 는 `isUuid` 를 거친 값.
  - `sharedReadOnlySql(userId: string, tripId: string): SQL` — `(isRecordTripSql(tripId) OR isViewerSql(userId, tripId))`. 주석: "이 사람이 이 여행에서 모두의 것을 쓸 수 없음 — 내 몫만 쓴다".
  - `TripWithAccess = TripRow & { isOwner: boolean; canEdit: boolean }` — `canEdit` 은 `sql<boolean>\`${editableTrips(userId)}\``. `isOwner` 처럼 버튼 고르기에만 쓴다.
  - `TripPerson` 에 `role: MemberRole | "owner"`(주인 행은 `"owner"`).
  - `setMemberRole(ownerId: string, tripId: string, memberUserId: string, role: MemberRole): Promise<boolean>` — 한 문 `UPDATE trip_members SET role = $role WHERE trip_id = $tripId AND user_id = $member AND trip_id IN (SELECT id FROM trips WHERE ownedTrips(ownerId) AND detached_at IS NULL) RETURNING trip_id`. tripId 형식이 틀리면 false.
  - `joinTrip` 의 INSERT 는 `role` 에 `'viewer'` 를 명시한다(DB 기본값과 같은 값, 코드에서 읽히게). 다시 참여해 기록이 붙는 사람도 같다.

- [ ] **Step 1: 하네스 만들기** — `roles-104/run.mts`: 저장소 루트에서 `node --conditions=react-server --import tsx roles-104/run.mts` 로 돈다(`.claude/rules/queries.md` '쿼리 동작을 직접 돌려 보기'). 붙기 전에 `resolveMigrationTarget(process.env, "dev")` 로 로컬인지 확인. 시나리오마다 `e2e-test-` 사용자 O(주인)·E(고치기)·V(보기만)·X(남)와 여행 T(O 주인, E editor, V viewer), 모두 일정 S, V 의 나만 일정 Vm, 장소 P, 예산 설정(KRW)을 넣고 끝나면 지운다. 앱의 쿼리 함수를 import 해 부르고 `node:assert` 로 본다.
- [ ] **Step 2: 실패하는 시나리오 쓰기**
  - `get-trip-can-edit`: `getTrip(O,T).canEdit === true`, `(E,T)` true, `(V,T)` false, `(X,T)` null. 기록 여행 R 의 주인 → `canEdit === false`.
  - `people-roles`: `listTripPeople(V,T)` 가 O `"owner"`, E `"editor"`, V `"viewer"`.
  - `set-role-guards`: `setMemberRole(O,T,V,"editor")` true 이고 다시 `"viewer"` true. `setMemberRole(E,T,V,"editor")` false, `(O,T,X,…)` false(멤버 아님), `(O,R,…)` false(기록), `(O,T,O,…)` false(주인은 멤버 행 없음), `(O,"not-a-uuid",V,…)` false. false 뒤 V 의 role 은 그대로.
  - `join-as-viewer`: 초대 해시로 `joinTrip(X, hash)` 뒤 X 의 role `viewer`.
- [ ] **Step 3: 실행해 실패 확인** — Expected: `canEdit` 없음/`setMemberRole` 없음으로 실패.
- [ ] **Step 4: 구현** — 위 Interfaces 대로 `trips.ts`·`trip-members.ts`.
- [ ] **Step 5: 실행해 통과 확인** — 네 시나리오 ok. `npm run typecheck`.
- [ ] **Step 6: 커밋** — `git commit -m "권한 조각·canEdit·setMemberRole (#104)"`.

---

### Task 3: 쓰기 쿼리의 내 몫 조건 넓히기

**Files:**
- Modify: `src/db/queries/schedule-items.ts:44-80,113-155,313-383`, `src/db/queries/budget.ts:103-110,575-594`(그리고 `sideWritable`·`rowWritableSql` 을 부르는 자리)
- scratchpad: `roles-104/run.mts`

**Interfaces:**
- Consumes: Task 2 의 `sharedReadOnlySql`, `isViewerSql`, `editableTrips`.
- Produces:
  - `writableItemCondition`·`forUserAllowed` 의 `isRecordTripSql(tripId)` → `sharedReadOnlySql(userId, tripId)`(시그니처 그대로, 둘 다 이미 userId 를 받음).
  - `sideWritable(userId: string, owner: string | null, tripId: string): SQL`, `rowWritableSql(alias: string, userId: string, tripId: string): SQL` — `isRecordTripSql` 자리에 `sharedReadOnlySql`. `deleteExtraItem` 의 같은 조건도.
  - `createScheduleItemWithNewPlace`: `editableTrips(userId)` → `and(accessibleTrips(userId), isNull(trips.detachedAt))`(기록은 지금처럼 막히고, 보기만은 `forUserAllowed` 가 "누구 = 본인"으로 거른다).
  - `updateScheduleItemWithNewPlace`: 같은 교체 + 일정 존재 조건을 "그 일정이 이 여행에 있고 `(NOT sharedReadOnlySql(userId, tripId) OR for_user_id = userId)`"로 바꾼다.
  - `writeDayOrder(userId, tripId, date, orderedIds, options?: { direct: boolean }): Promise<boolean>` — `direct: true` 면 같은 문에 `NOT isViewerSql(userId, tripId)` 를 더한다(기록은 막지 않음). 넣기·고치기 뒤 다시 매기기(`schedule-actions.ts:336`)는 `direct` 없이.
  - 주석의 "기록 여행(#103)에서는 …" 설명을 "기록이나 보기만이면 …"으로 고친다.

- [ ] **Step 1: 실패하는 시나리오 쓰기**(모두 V 가 부름, 기대값과 함께 DB 를 다시 읽어 확인)
  - `viewer-shared-blocked`: `updateTrip` false, `updateScheduleItem(S)` false, `setScheduleItemDone(S)` false, `deleteScheduleItem(S)` false, `createPlace` not_found, `updatePlace(P)`·`deletePlace(P)` false, `setTripBase` false, `upsertTripBudget` "missing", 모임 쪽 `createExtraItem(side="shared")` null, `createScheduleItem(forUserId=null)` null, `createScheduleItem(forUserId=O)` null.
  - `viewer-mine-allowed`: `createScheduleItem(forUserId=V)` id, `updateScheduleItem(Vm, forUserId=V)` true, `setScheduleItemDone(Vm)` true, `createExtraItem(side="mine")` id, `setScheduleItemAmounts(S, side="mine")` true(모두 일정 위 내 돈), `setPersonalBudget` "ok", `deleteScheduleItem(Vm)` true.
  - `viewer-claims-shared`: `updateScheduleItem(S, forUserId=V)` false, S 의 `for_user_id` 는 NULL 그대로.
  - `viewer-newplace`: `createScheduleItemWithNewPlace(forUserId=V, google=새 장소)` id, `places` 에 그 장소 한 행. 같은 장소로 한 번 더 → 새 행 없이 기존 장소로 이음.
  - `viewer-newplace-on-shared`: `updateScheduleItemWithNewPlace(S, forUserId=V, google=다른 새 장소)` false, `places` 행 수 그대로.
  - `demoted-mid-edit`: `setMemberRole(O,T,E,"viewer")` 뒤 E 의 `updateScheduleItem(S)` false, E 의 나만 일정 넣기 id.
  - `viewer-insert-renumbers`: V 의 나만 일정 넣기 뒤 `writeDayOrder(V, T, date, ids)` true, `writeDayOrder(V, T, date, ids, { direct: true })` false, `(E, …, { direct: true })` true, 기록 주인 `(R주인, R, …, { direct: true })` true.
  - `editor-unchanged`: E 가 위 `viewer-shared-blocked` 의 쓰기를 모두 할 수 있다(대표로 `updateScheduleItem(S)`·`createPlace`·`upsertTripBudget` 성공).
  - `record-unchanged`: 기록 R 에서 `createScheduleItemWithNewPlace(forUserId=주인)` null(지금처럼 막힘).
- [ ] **Step 2: 실행해 실패 확인** — `viewer-shared-blocked` 일부와 `viewer-newplace`·`viewer-insert-renumbers` 가 실패해야 한다. (`updateTrip` 등 `editableTrips` 를 쓰는 것은 Task 2 뒤 이미 통과할 수 있다.)
- [ ] **Step 3: 구현** — Interfaces 대로. 그 밖에 `accessibleTrips` 만 걸고 쓰는 쓰기가 없는지 `src/db/queries/` 의 INSERT·UPDATE·DELETE 를 하나씩 대조해 "쓰기 함수 → 거는 조건 → 보기만 결과" 표를 만들어 둔다(PR 본문에 싣는다). 알려진 예외: `setPersonalBudget`(내 예산, 허용), `setPlaceRegion`·`setPlaceCoords`(시스템 동작, 허용).
- [ ] **Step 4: 실행해 통과 확인** — 모든 시나리오 ok, Task 2 시나리오도 다시 ok.
- [ ] **Step 5: 커밋** — `git commit -m "보기만은 내 몫만 쓰기: 쓰기 조건 넓히기 (#104)"`.

---

### Task 4: Server Action

**Files:**
- Modify: `src/app/trips/member-actions.ts`, `src/app/trips/schedule-actions.ts:773-815`, `src/app/trips/place-actions.ts:~100-110`, `src/app/trips/budget-actions.ts:130-155`

**Interfaces:**
- Consumes: `setMemberRole`, `getTrip(...).canEdit`, `writeDayOrder(..., { direct: true })`.
- Produces: `setMemberRoleAction(tripId: string, memberUserId: string, role: string): Promise<{ error: string | null }>` — `getCurrentUser()` → `memberUserId` 는 `removeMemberAction` 과 같은 검사(문자열·길이 1–200) → `role` 이 `"viewer"`·`"editor"` 가 아니면 `notFound()` → `setMemberRole` → false 면 `notFound()`, 예외면 `{ error: SAVE_FAILED }` → `revalidateTrip(tripId)`.

- [ ] **Step 1: `setMemberRoleAction`** — 위 순서대로.
- [ ] **Step 2: 순서 바꾸기** — `reorderScheduleItemsAction` 은 `writeDayOrder(..., { direct: true })`. 화면 재전송 시험은 Task 5 Step 6.
- [ ] **Step 3: 장소 넣기 Action** — `place-actions.ts` 의 `if (trip.detachedAt !== null) notFound();` 를 `if (!trip.canEdit) notFound();` 로(기록이면 `canEdit` 이 false 라 지금 동작을 포함한다. Google 호출 전에 막는 편의).
- [ ] **Step 4: 예산 설정** — `saveBudgetSettingsAction` 의 `writeShared` 를 `trip.canEdit && writesSharedSettings(...)` 로. 보기만이 보낸 저장은 내 예산만 쓴다.
- [ ] **Step 5: 확인** — `npm run typecheck`, `npm run lint`(출력 파일, 종료 코드).
- [ ] **Step 6: 커밋** — `git commit -m "권한 바꾸기 Action, 보기만의 순서·장소·예산 설정 막기 (#104)"`.

---

### Task 5: 화면

**Files:**
- Modify: `src/app/trips/[id]/page.tsx`, `edit/page.tsx:35`, `members-section.tsx`, `member-buttons.tsx`, `schedule-section.tsx:182`, `schedule-editor.tsx`, `map-section.tsx:183`, `trip-map-panel.tsx`, `budget-section.tsx:39`, `budget-area.tsx`, `budget-card.tsx`, `src/app/invite/page.tsx` 또는 `join-button.tsx`

**Interfaces:**
- Consumes: `TripWithAccess.canEdit`, `TripPerson.role`, `setMemberRoleAction`.
- Produces: 일정·지도·예산 칸의 prop `record: boolean` 을 `mineOnly: boolean`(= `!trip.canEdit`)으로 이름과 뜻을 바꾼다. 기록에만 맞는 것은 `trip.detachedAt !== null` 로 따로 판단한다: 일정 양식의 장소 검색(`searchEnabled: browserKey !== null && !record` — 보기만은 검색이 켜져야 함), 기록 안내 띠, 기록 삭제 버튼 문구.

- [ ] **Step 1: prop 바꾸기** — 위 컴포넌트의 `record` 를 `mineOnly` 로 바꾸고, 쓰는 곳마다 뜻이 "모두의 것은 보기만"인지 "기록이라서"인지 가른다. 장소 검색은 `record` 를 따로 내려 받는다(`schedule-editor.tsx` 의 `OpenContext`). `page.tsx` 의 여행 정보 "고치기" 링크는 `trip.canEdit` 일 때만, `edit/page.tsx` 는 `!trip.canEdit` 이면 `notFound()`. `MembersSection` 은 지금처럼 기록이 아닐 때만.
- [ ] **Step 2: 예산 통화 없음** — `budget-area.tsx` 의 `if (record && !budget) return null;` 은 기록일 때만 그대로. 보기만이고 예산 설정이 없으면 줄·시트 대신 문구 `주인이나 고치기인 사람이 예산 통화를 먼저 정해야 내 돈을 적을 수 있어요.` 한 줄(예산 줄 자리, `text-sm text-sub`).
- [ ] **Step 3: 보기만 알림** — 보기만인 사람(`!trip.isOwner && !trip.canEdit && trip.detachedAt === null`)에게 여행 머리(`header`)의 메모 위에 `보기만 할 수 있는 여행이에요. 내 일정과 내 돈은 적을 수 있어요.`(`RecordBanner` 와 같은 띠 모양).
- [ ] **Step 4: 함께하는 사람 목록** — 주인에게는 주인 아닌 사람마다 두 칸 고르기 `보기만 | 고치기`(라디오 두 개 또는 두 버튼, 지금 값 표시, 누르면 `setMemberRoleAction`, 확인 창 없음, 실패 문구는 `error` 그대로) — 새 클라이언트 컴포넌트는 `member-buttons.tsx` 에. 주인 아닌 사람에게는 보기만인 사람 이름 뒤에 `· 보기만`(`text-sm text-sub`). 접힌 요약 줄은 그대로.
- [ ] **Step 5: 초대 화면** — 참여 버튼 바로 위나 아래에 `처음에는 보기만 할 수 있어요. 주인이 고치기로 바꿔 줄 수 있어요.`(`text-sm text-sub`).
- [ ] **Step 6: 브라우저 확인**(`browser-check` 스킬, 로컬 dev, 계정 O·V, 390px 와 넓은 화면) — (a) V 화면: 알림 띠, 모두 일정·장소·숙소·모임 돈의 고치기 칸 없음, "장소 넣기" 칸 없음, 여행 정보 "고치기" 링크 없음, `/trips/T/edit` 404. (b) V 가 나만 일정을 Google 검색 "서울역"으로 넣고 완료 체크, 내 돈 적기. (c) O 가 목록에서 V 를 고치기로 → V 새로 고침 뒤 모두 일정 고치기 가능 → 다시 보기만. (d) 재전송: O 의 모두 일정 고치기·순서 바꾸기 요청을 잡아 V 의 쿠키로 보내면 실패, DB 그대로. O 의 권한 바꾸기 요청을 V 의 쿠키로 보내면 404. (e) 예산 설정이 없는 여행에서 V 에게 통화 안내 문구. (f) 기록 여행 화면이 바뀌지 않음(장소 검색 꺼짐, 기록 띠). 시험 행은 끝나면 지운다.
- [ ] **Step 7: 확인과 커밋** — `npm run lint`, `npm run typecheck`, `npm test` → `git commit -m "보기만 화면·권한 고르기·초대 안내 (#104)"`.

---

### Task 6: 탈퇴 때 넘겨받는 사람 순서

**Files:**
- Modify: `src/db/queries/user-deletion.ts:11-23`
- scratchpad: `roles-104/run.mts`

**Interfaces:**
- Produces: `heirSql` 의 `ORDER BY (hm.role = 'editor') DESC, hm.joined_at, hm.user_id`. `#104` 를 가리키던 주석을 지금 규칙(고치기 먼저, 없으면 보기만 중 먼저 들어온 사람)으로 바꾼다.

- [ ] **Step 1: 실패하는 시나리오** — `heir-prefers-editor`: T 에 V(먼저 들어옴, viewer)와 E(나중, editor) → `getDeletionPreview(O).transferred` 의 새 주인 이름이 E. `deleteUserAccount(O)` 뒤 `trips.user_id = E`, V 는 멤버 그대로. `heir-viewer-only`: 멤버가 V 하나 → V 에게 넘어가고 여행·V 의 나만 일정이 남는다(지워지지 않음).
- [ ] **Step 2: 실패 확인** — `heir-prefers-editor` 가 V 를 고른다.
- [ ] **Step 3: 구현** — 순서 한 줄.
- [ ] **Step 4: 통과 확인** — 두 시나리오와 앞 Task 의 시나리오 모두 ok.
- [ ] **Step 5: 커밋** — `git commit -m "탈퇴 때 고치기인 사람에게 먼저 넘기기 (#104)"`.

---

### Task 7: 처리방침 새 판, 문서, 리뷰, PR

**Files:**
- Create: `src/app/privacy/policy-<시행일>.tsx`, `src/app/privacy/<시행일>/page.tsx`
- Modify: `src/app/privacy/bodies.tsx`, `src/lib/privacy-versions.ts`, `docs/status.md`, `.claude/rules/queries.md`

**Interfaces:**
- Consumes: 지금 판 `policy-2026-12-12.tsx`(그때 main 에 더 새 판이 있으면 그것 — #194 의 개정이 먼저 머지됐는지 `git fetch origin main` 뒤 본다).

- [ ] **Step 1: 처리방침 새 판** — `.claude/rules/privacy-policy.md` 절차대로. 시행일 = 머지하는 날(2026-12-12 이후, 한국 날짜). 앞 판을 복사해 "함께하기에서 생기는 정보" 칸의 "함께하는 사람 관계와 참여 일시" 를 "함께하는 사람 관계와 참여 일시, 권한(보기만/고치기)"으로. 앞 판에 `memberAccessLog` 표지가 있으면 새 판에도 단다(빼면 접속 기록이 멈춘다). 불리하지 않은 변경이라 시행 예정 공지는 없다. 머지가 미뤄져 날짜가 바뀌면 파일·폴더 이름과 목록을 함께 고친다.
- [ ] **Step 2: 문서** — `docs/status.md` '롤백 금지선' 에 한 줄: "권한 나누기(#104, 머지 커밋 `<sha>`): 옛 코드가 `trip_members.role` 을 몰라 보기만인 사람이 모두 고친다." (머지 커밋은 머지 뒤 docs PR 에서 채운다.) `.claude/rules/queries.md` 의 "기록 여행(#103)" 줄을 넓힌 조건(`editableTrips` = 고치기 이상 + 기록 아님, 내 몫 = `sharedReadOnlySql`)과 직접 순서 바꾸기(`direct`)로 고친다.
- [ ] **Step 3: 검사** — `npm run lint`, `npm run typecheck`, `npm test`, 하네스 전체 다시 ok. `git fetch origin main` 뒤 `node -e 'import("./.github/scripts/human-gate.mjs").then(m=>console.log(m.riskyFiles("origin/main","HEAD",".")))'` 가 `src/db/schema.ts`·`drizzle/…`·`.claude/rules/queries.md` 를 보인다.
- [ ] **Step 4: 리뷰** — `/code-review`, `/security-review`. 막는 지적을 고친 뒤 다시.
- [ ] **Step 5: PR 본문(#209 를 이 내용으로 고침)** — 맨 위 "사람 확인 필요"(스키마·마이그레이션·권한 규칙), `Refs #104`(이슈는 PR 2 가 닫는다), 마이그레이션 SQL 두 개 전문, 파괴적 아님, "옛 코드와 새 DB" ①(적용~READY: 그동안 들어온 사람은 잠시 고칠 수 있음, 손상 없음) ②(롤백: 보기만이 풀림 → 금지선), Task 3 의 쓰기 대조표, 사용자가 해 볼 확인(설계 §7 의 1–4), "2026-12-12 이후 머지". 쉬운 말 판정을 SQL 없이 읽히게.
- [ ] **Step 6: 머지 흐름** — draft 해제 → Codex 결과 → 사람 `human-approved` → 2026-12-12 이후 자동 머지(squash). 머지 뒤 빌드 로그 `migrate:` 줄 두 개·READY 확인, 운영자에게 런타임 오류 건수를 받아 PR 댓글. #117 에 확인 항목 추가.

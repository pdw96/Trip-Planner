# 함께하는 사람 권한 나누기 PR 1 (#104, 척추·잔뼈 위) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 함께하는 사람마다 보기만/고치기를 두고, 보기만은 모두의 것(척추·장소·숙소·모임 돈·예산 설정·여행 정보)을 못 바꾸되 내 잔뼈·내 돈·내 예산은 쓰게 한다. 척추·잔뼈의 둘째 마이그레이션(정리 + CHECK)을 함께 넣는다.

**Architecture:** `trip_members.role` 칸(마이그레이션 2개). 모두의 것을 쓰는 규칙이 지금 공통으로 쓰는 "기록 아님"(`isRecordTripSql`)을 새 조각 `tripWriterSql(userId, tripId)` = 기록 아님 AND (주인 OR 고치기)로 바꾼다 — `spineWritableSql`, `budget.ts` 의 모임 쪽 조건, `editableTrips`. 화면은 기록 여행의 "모두의 것은 보기만" 갈래를 `!trip.canEdit` 로 넓힌다. 첫 판(PR #209, 브랜치 `ccr-11eaf8e6-7cinv2`)의 화면·Action 코드 중 #211 이 건드리지 않은 파일은 그대로 가져온다.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle + `pg`, 로컬 Postgres 16(시험 하네스는 scratchpad, 커밋 안 함), node:test, Playwright(`browser-check` 스킬).

**Spec:** `docs/superpowers/specs/2026-12-04-member-roles-design.md`(2026-12-08 개정) — §5.1~§5.4, §5.6 의 PR 1 몫, §5.7~§5.10.

## Global Constraints

- 권한 값은 `'viewer'`(보기만) | `'editor'`(고치기). 이미 있는 멤버 행은 `'editor'`, 새 행 기본값 `'viewer'`.
- 권한 확인은 쓰기와 같은 SQL 문 안에. Server Action 의 `canEdit` 검사는 Google 호출을 아끼는 편의일 뿐.
- 권한 없음·남의 것·없는 것은 똑같이 "찾을 수 없음".
- 떼어 낸 기록의 동작은 바뀌지 않는다(기록 잔뼈는 Google 검색 없음 포함).
- 보기만: 척추 넣기·고치기·지우기·완료·순서 ×, 장소·숙소·예산 설정 모임 쪽·모임 돈·여행 정보 ×. 내 잔뼈(Google 장소 고르기, 같이 갈 사람 포함)·척추와 잔뼈의 내 돈·내 예산 ○.
- 화면 문구(그대로): `보기만 할 수 있는 여행이에요. 내 일정과 내 돈은 적을 수 있어요.` / `처음에는 보기만 할 수 있어요. 주인이 고치기로 바꿔 줄 수 있어요.` / `주인이나 고치기인 사람이 예산 통화를 먼저 정해야 내 돈을 적을 수 있어요.` / `· 보기만`.
- 생성된 마이그레이션은 손으로 고치지 않는다. custom 마이그레이션만 사용자 승인(2026-12-08) 아래 Task 5 의 절차로 쓴다.
- 위험 경로: `src/db/schema.ts`, `drizzle/`, `.claude/` → PR 맨 위 "사람 확인 필요". Claude 는 `human-approved` 를 붙이지 않는다.
- 처리방침: 2026-12-11(KST)까지 머지하면 `policy-2026-12-12.tsx` 를 고친다(Task 6). 늦어지면 새 판으로 바꾼다.
- 커밋 전 `npm run lint`(출력을 파일로, 종료 코드 따로), `npm run typecheck`, `npm test`.

## Review Focus

1. **보기만이 척추를 Google 장소로 넣거나 고쳐 보냄** — Google 을 부르기 전에 찾을 수 없음, 장소·일정 안 생김. Task 3 Step 1.
2. **양식을 연 채 보기만으로 내려간 뒤 저장** — 척추·모임 쪽 저장은 0행(찾을 수 없음), 잔뼈·내 돈 저장은 됨. Task 2 시나리오 `demoted-mid-edit`.
3. **보기만이 척추 위 내 돈을 적고, 고치기가 그 척추를 지움** — 보기만의 내 돈은 일정 밖으로 남음(지금 `deleteScheduleItem` 규칙). Task 2 시나리오 `viewer-money-survives`.
4. **주인 아닌 사람·기록·멤버 아닌 대상·주인 자신으로 권한 바꾸기** — 모두 false. Task 2 시나리오 `set-role-guards`.
5. **좌표 없는 잔뼈(받은 시각만), 장소 없는 잔뼈, 척추** — CHECK 통과, 정리 전후 금액 합계 같음. Task 5 Step 4.

---

## File Structure

- Modify `src/db/schema.ts` — `tripMembers.role`(Task 1), `scheduleItems` CHECK 넷(Task 5).
- Create `drizzle/0016_*`·`0017_*`(생성), `0018_*`(custom), `0019_*`(생성) + `meta/`.
- Modify `src/db/queries/trips.ts`(`tripWriterSql`, `editableTrips`, `getTrip.canEdit`), `item-access.ts`(`spineWritableSql`), `budget.ts`, `schedule-items.ts`(호출 인자), `trip-members.ts`(`role`, `setMemberRole`, `joinTrip`), `user-deletion.ts`(`heirSql`).
- Modify actions: `src/app/trips/member-actions.ts`, `place-actions.ts`, `budget-actions.ts`, `schedule-actions.ts`.
- Modify 화면: `src/app/trips/[id]/page.tsx`, `edit/page.tsx`, `members-section.tsx`, `member-buttons.tsx`, `place-row.tsx`, `budget-{area,card,data,dock,forms,section,sheet}.tsx|ts`, `schedule-section.tsx`, `schedule-editor.tsx`, `map-section.tsx`, `trip-map-panel.tsx`, `src/app/invite/join-button.tsx`.
- Modify `src/app/privacy/policy-2026-12-12.tsx`, `.claude/rules/queries.md`, `docs/status.md`.
- scratchpad `roles-104/run.mts` — 로컬 Postgres 시험 하네스(커밋 안 함).

---

### Task 1: 권한 칸과 마이그레이션 두 개

**Files:** Modify `src/db/schema.ts`(tripMembers); Create `drizzle/0016_*.sql`, `drizzle/0017_*.sql`, `drizzle/meta/*`(생성)

**Interfaces:**
- Produces: `export type MemberRole = "viewer" | "editor"`(schema.ts), `tripMembers.role: text("role").$type<MemberRole>().notNull()`, CHECK `trip_members_role_check` `role IN ('viewer', 'editor')`.

- [ ] **Step 1:** `.default("editor")` 로 칸과 CHECK 를 더하고 `npm run db:generate`. Expected: `0016_*.sql` = `ADD COLUMN "role" text DEFAULT 'editor' NOT NULL` + CHECK.
- [ ] **Step 2:** `.default("viewer")` 로 바꾸고 `npm run db:generate`. Expected: `0017_*.sql` = `ALTER COLUMN "role" SET DEFAULT 'viewer';` 한 문뿐.
- [ ] **Step 3:** `pg_ctlcluster 16 main start` → `npm run db:reset:dev` 뒤 `role` 없이 넣은 멤버 행 = `viewer`, `role='admin'` = CHECK 오류. 기존 행이 `editor` 로 채워지는 것은 0016 의 `ADD COLUMN … DEFAULT 'editor' NOT NULL`(Postgres 가 기존 행을 기본값으로 채움)로 판정하고 PR 본문에 적는다.
- [ ] **Step 4:** 커밋 `trip_members.role: 보기만/고치기 칸 (#104)`.

---

### Task 2: 권한 조각·쿼리 + 시험 하네스

**Files:** Modify `src/db/queries/trips.ts`, `item-access.ts`, `budget.ts`, `schedule-items.ts`, `trip-members.ts`, `user-deletion.ts`; scratchpad `roles-104/run.mts`

**Interfaces:**
- Consumes: Task 1 의 `MemberRole`.
- Produces:
  - `tripWriterSql(userId: string, tripId: string): SQL`(trips.ts) — `EXISTS (SELECT 1 FROM trips w WHERE w.id = $tripId::uuid AND w.detached_at IS NULL AND (w.user_id = $userId::text OR EXISTS (SELECT 1 FROM trip_members wm WHERE wm.trip_id = w.id AND wm.user_id = $userId::text AND wm.role = 'editor')))`. 주석: 모두의 것을 쓸 수 있음(기록 아님 + 주인 또는 고치기), tripId 는 검증된 값.
  - `editableTrips(userId)` = `accessibleTrips(userId) AND detached_at IS NULL AND (trips.user_id = userId OR EXISTS(멤버 role='editor'))`.
  - `spineWritableSql(userId: string, tripId: string): SQL` = `tripWriterSql(userId, tripId)`. `editableItem`·`editableItemSql` 은 이미 userId 를 받으므로 안에서 넘긴다. `schedule-items.ts`·`budget.ts` 의 직접 호출(`writeDayOrder`, 척추 넣기, 척추 새 장소, `scheduleMoneyWritableSql`, budget.ts:414)은 userId 를 더해 부른다.
  - `budget.ts`: `sideWritable(userId, owner, tripId)`·`rowWritableSql(alias, userId, tripId)`·일정 밖 지우기(budget.ts:614 근처)의 `NOT isRecordTripSql(tripId)` → `tripWriterSql(userId, tripId)`. 이로써 `isRecordTripSql` 을 import 하는 곳이 없으면 import 를 지운다(함수 자체는 다른 곳이 쓰면 남김).
  - `TripWithAccess = TripRow & { isOwner: boolean; canEdit: boolean }`, `canEdit` = `editableTrips(userId)` 를 boolean 칸으로.
  - `TripPerson.role: MemberRole | "owner"`.
  - `setMemberRole(ownerId: string, tripId: string, memberUserId: string, role: MemberRole): Promise<boolean>` — 한 문 UPDATE, 조건: 그 멤버 행 AND 여행이 `ownedTrips(ownerId)` AND 기록 아님. tripId 형식 틀리면 false.
  - `joinTrip`: INSERT 에 `role: 'viewer'` 명시(다시 참여해 기록이 붙는 경로 포함).
  - `heirSql`: `ORDER BY (hm.role = 'editor') DESC, hm.joined_at, hm.user_id`, 낡은 #104 주석을 지금 규칙으로 고침.
  - 주석의 "기록 여행(#103)에서는 …" 중 바뀐 조건을 말하는 것은 "기록이나 보기만이면 …"으로.

- [ ] **Step 1: 하네스** — `roles-104/run.mts`(저장소 루트에서 `node --conditions=react-server --import tsx <scratchpad>/roles-104/run.mts`, `.claude/rules/queries.md` 방식). 붙기 전에 `DATABASE_URL` 호스트가 로컬인지 확인. `e2e-test-` 사용자 O(주인)·E(고치기)·V(보기만)·X(남), 여행 T, 척추 S, V 의 잔뼈 Vb, 장소 P, 예산 설정(KRW)을 넣고 끝나면 지운다. 앱 쿼리 함수를 불러 `node:assert` 로 보고, 쓰기 뒤 DB 를 다시 읽어 확인한다.
- [ ] **Step 2: 실패하는 시나리오**
  - `get-trip-can-edit`: canEdit O true, E true, V false, X → null, 기록 R 주인 false.
  - `people-roles`: `listTripPeople(V,T)` 가 O `"owner"`, E `"editor"`, V `"viewer"`.
  - `set-role-guards`: `(O,T,V,"editor")` true → `"viewer"` true. `(E,T,V,…)`, `(O,T,X,…)`, `(O,R,…)`, `(O,T,O,…)`, `(O,"x",V,…)` 모두 false 이고 V 의 role 그대로.
  - `join-as-viewer`: 초대 해시로 `joinTrip(X)` 뒤 X `viewer`.
  - `viewer-shared-blocked`(V): `updateTrip` false, 척추 `updateScheduleItem(S)`·`setScheduleItemDone(S)`·`deleteScheduleItem(S)` false, 척추 `createScheduleItem` null, `writeDayOrder(T, S 의 날, [S])` false, `createPlace`·`updatePlace(P)`·`deletePlace(P)` 실패, `setTripBase` false, `upsertTripBudget` 실패, 모임 쪽 일정 밖 넣기 null, 모임 행 고치기·지우기 false, 척추의 모임 금액 쓰기 false. 각각 DB 변화 없음.
  - `viewer-mine-allowed`(V): 잔뼈 넣기(장소 칸 포함)·고치기·완료·같이 갈 사람 바꾸기·지우기 됨, 척추 S 의 내 돈 쓰기 됨, 내 돈 일정 밖 넣기·고치기·지우기 됨, `setPersonalBudget` 됨.
  - `editor-same`(E): `viewer-shared-blocked` 의 쓰기가 모두 됨.
  - `demoted-mid-edit`: E 를 `setMemberRole(O,T,E,"viewer")` 한 뒤 E 의 척추 고치기 false, E 의 잔뼈 고치기 됨.
  - `viewer-money-survives`: V 가 S 에 내 돈을 적고 E 가 S 를 지우면 V 의 행이 일정 밖(`schedule_item_id` NULL)으로 남고 금액 같음.
  - `record-same`: 기록 R 주인이 척추 사본 고치기 false, 잔뼈 넣기 됨, 내 돈 됨(전과 같음).
  - `heir-order`: O 주인, V(먼저 들어옴) viewer, E(나중) editor → `getDeletionPreview(O)` 의 넘겨받는 사람 = E. E 를 빼면 V(지워지지 않음).
- [ ] **Step 3:** 실행 → 실패 확인(canEdit·setMemberRole 없음, 보기만 쓰기가 통과함).
- [ ] **Step 4:** Interfaces 대로 구현.
- [ ] **Step 5:** 하네스 전부 ok, `npm run typecheck`, `npm test`.
- [ ] **Step 6:** 커밋 `보기만은 모두의 것을 못 쓰게: tripWriterSql·canEdit·setMemberRole·heirSql (#104)`.

---

### Task 3: Server Action

**Files:** Modify `src/app/trips/member-actions.ts`, `place-actions.ts`, `budget-actions.ts`, `schedule-actions.ts`

**Interfaces:**
- Consumes: Task 2 의 `canEdit`, `setMemberRole`, `MemberRole`.
- Produces: `setMemberRoleAction(tripId: string, memberUserId: string, role: string): Promise<{ error: string | null }>` — 첫 판 그대로(`git show ccr-11eaf8e6-7cinv2:src/app/trips/member-actions.ts`): 로그인 → memberUserId 1~200자 문자열, role 두 값 중 하나가 아니면 `notFound()` → 쿼리 false 면 `notFound()` → `revalidateTrip`.

- [ ] **Step 1: Google 전 막기** — `createScheduleItemAction` 은 잔뼈가 아니고(`!parsed.value.mine`) `!trip.canEdit` 이면 `parseMoney` 뒤, `writeWithPlace` 전에 `notFound()`(Google 을 부르지 않음). `updateScheduleItemAction` 은 척추(`item.forUserId === null`)이고 `!trip.canEdit` 이면 같은 자리에서 `notFound()`. `reorderScheduleItemsAction` 은 쿼리가 막으므로(`writeDayOrder` false) 그대로.
- [ ] **Step 2:** `place-actions.ts` 의 `createPlaceAction` 은 `trip.detachedAt !== null` 대신 `!trip.canEdit`(첫 판 diff 그대로). 같은 파일 244 줄 근처의 다른 Google 경로도 같은 검사인지 본다.
- [ ] **Step 3:** `budget-actions.ts` 의 `saveBudgetSettingsAction` 은 첫 판 diff 그대로(`!trip.canEdit && sharedDirty` → notFound, `writeShared = trip.canEdit && sharedDirty`).
- [ ] **Step 4:** `member-actions.ts` 에 `setMemberRoleAction`.
- [ ] **Step 5:** 하네스로는 Action 을 부르지 못하므로 Task 4 의 브라우저 확인에서 다시 보낸 요청으로 본다. `npm run typecheck`.
- [ ] **Step 6:** 커밋 `권한 바꾸기 Action, 보기만의 척추·장소·예산 설정은 Google·쓰기 전에 막기 (#104)`.

---

### Task 4: 화면

**Files:** 위 File Structure 의 화면 파일

**Interfaces:**
- Consumes: `trip.canEdit`, `TripPerson.role`, `setMemberRoleAction`.
- Produces: `ScheduleEditorProvider` 의 새 prop `spineReadOnly: boolean`(= 기록 OR 보기만). `record` 는 Google 검색 끄기(`searchEnabled`)와 기록 문구에만 남는다.

- [ ] **Step 1: 첫 판 파일 가져오기** — #211 이 건드리지 않은 파일은 첫 판 그대로: `git checkout origin/ccr-11eaf8e6-7cinv2 -- 'src/app/trips/[id]/budget-area.tsx' …budget-card.tsx …budget-data.ts …budget-dock.tsx …budget-forms.tsx …budget-section.tsx …budget-sheet.tsx …edit/page.tsx …member-buttons.tsx …members-section.tsx …page.tsx …place-row.tsx src/app/invite/join-button.tsx`. 그 전에 `git diff $(git merge-base origin/main origin/ccr-11eaf8e6-7cinv2) origin/main -- <각 파일>` 이 비어 있는지 확인한다(비어 있지 않으면 그 파일은 손으로 옮긴다). 가져온 `page.tsx` 가 `canEdit`·`viewerOnly` 를 쓰는지, `budget-actions.ts` 와 맞는지 본다.
- [ ] **Step 2: 일정 칸** — `schedule-section.tsx` 가 `spineReadOnly={!trip.canEdit}` 를 넘긴다. `schedule-editor.tsx` 에서 지금 `record` 로 척추를 막는 자리(새 일정은 `fixedWho="mine"`, `readOnly = (record && bone === null) || guest`, 금액 쪽 `MINE_SIDES`, 빠른 금액의 `record || mineOnly`)를 `spineReadOnly` 로 바꾼다. `searchEnabled: browserKey !== null && !record` 는 그대로(보기만은 잔뼈 장소를 Google 로 고른다). 척추 끌어 옮기기 손잡이·완료 체크가 `spineReadOnly` 에서 숨는지 확인하고, 숨지 않으면 같은 값으로 숨긴다. `schedule-section.tsx:260` 의 기록 문구 갈래는 `record` 그대로.
- [ ] **Step 3: 지도 칸** — `map-section.tsx` 가 `trip-map-panel.tsx` 에 `readOnly={!trip.canEdit}`(기존 `record` prop 의 쓰임 — 숙소 고르기, `PlaceAddForm`, `PlaceRow readOnly` — 을 이 값으로). 기록에만 맞는 쓰임이 있으면 나눈다.
- [ ] **Step 4: 브라우저 확인** — `browser-check` 스킬로 390px, 주인·보기만 두 계정: 보기만 알림, 척추의 고치기·완료·끌기·"장소 넣기"·숙소·모임 돈 버튼 없음, "+ 일정 추가"는 내 일정 양식(장소 검색 됨), 예산 통화 없는 여행의 안내, 주인 화면의 권한 고르기와 `· 보기만`, 초대 화면 문구. 보기만 쿠키로 척추 고치기·순서·권한 바꾸기·장소 넣기·예산 설정(모임) 요청을 다시 보내 404 또는 `{ok:false}` 와 DB 변화 없음.
- [ ] **Step 5:** lint·typecheck·test 후 커밋 `보기만 화면·권한 고르기·초대 안내 (#104)`.

---

### Task 5: 척추·잔뼈 둘째 마이그레이션(정리 + CHECK)

**Files:** Modify `.claude/settings.json`(두 번), `src/db/schema.ts`; Create `drizzle/0018_*.sql`(custom), `drizzle/0019_*.sql`(생성)

- [ ] **Step 1:** `.claude/settings.json` 의 deny 에서 `"Edit(./drizzle/**)",` 한 줄만 지우고 커밋 `일시: drizzle 막기 풀기 — custom 마이그레이션 쓰기 (#104, 사용자 승인 2026-12-08)`. 이 세션이 새 설정을 읽는지 다음 Step 의 Edit 로 본다. 막히면 멈추고 사용자에게 알린다(셸로 쓰지 않음).
- [ ] **Step 2:** `npx drizzle-kit generate --custom --name spine_bones_cleanup` → 생긴 `0018_spine_bones_cleanup.sql` 에 `drizzle/0015_spine_bones_data.sql` 의 네 문을 그대로(첫 줄 주석은 "0015 를 다시 돈다 — #211 배포 사이 옛 코드가 만든 섞인 행 정리(#104 설계 §5.10)") Edit 로 쓴다.
- [ ] **Step 3:** deny 줄을 되돌리고 커밋 `drizzle 막기 되돌림 (#104)`. `git diff origin/main -- .claude/settings.json` 이 빈 것을 확인한다.
- [ ] **Step 4: CHECK** — `schema.ts` 의 `scheduleItems` 테이블 제약에 넷: `schedule_items_bone_no_place_id_check` `for_user_id IS NULL OR place_id IS NULL` / `schedule_items_spine_no_bone_place_check` `for_user_id IS NOT NULL OR (place_google_id IS NULL AND place_lat IS NULL AND place_lng IS NULL AND place_coords_fetched_at IS NULL)` / `schedule_items_place_coords_check` `(place_lat IS NULL) = (place_lng IS NULL) AND (place_lat IS NULL OR place_coords_fetched_at IS NOT NULL)` / `schedule_items_bone_no_position_check` `for_user_id IS NULL OR position IS NULL`. `npm run db:generate` → `0019_*.sql` 은 ADD CONSTRAINT 넷뿐인지 본다. 스키마 주석에 각 CHECK 의 뜻을 한 줄씩.
- [ ] **Step 5: 시험** — 하네스 시나리오 `cleanup-migration`: 리셋한 로컬 DB 에서 CHECK 넷을 잠시 떼고(로컬에서만 `DROP CONSTRAINT`) 섞인 행(잔뼈의 모임 돈·남의 내 돈, 잔뼈의 `place_id`·`position`, 좌표 없는 장소를 이은 잔뼈, 주인 없는 개인 일정)을 넣는다 → `0018` 파일의 SQL 을 그대로 실행 → `0019` 의 ADD CONSTRAINT 를 다시 실행해 통과, 여행별 모임 합계·사람별 내 돈 합계가 전후 같음. 좌표 없는 잔뼈(받은 시각만)·장소 없는 잔뼈·척추가 통과하고, 각 CHECK 를 어기는 행 하나씩은 거절됨. `scripts/migrate.mjs` 가 여러 마이그레이션을 한 트랜잭션으로 도는지 읽어 PR 본문용으로 적는다.
- [ ] **Step 6: #211 코드 대조** — 잔뼈·척추를 쓰는 모든 경로(`createBone`·`updateBone`·`setBoneCoords`·`boneMoveSet`·척추 넣기·고치기·새 장소 경로)가 CHECK 를 어기지 않는지 읽어 확인하고, 잔뼈의 장소를 지울 때 좌표 칸도 함께 비우는지 본다. 어기는 경로가 있으면 같은 Task 에서 고치고 하네스에 더한다.
- [ ] **Step 7:** 커밋 `척추·잔뼈 정리 마이그레이션과 CHECK (#104 §5.10)`.
- [ ] **Step 8: 운영자용 집계 SQL** — PR 본문에 넣을 읽기 전용 SQL: 0018 이 바꿀 행 수(0015 의 네 조건별 개수)와, 0018 뒤 기준으로 CHECK 넷 각각에 걸릴 행 수(0018 이 고치는 것을 뺀 조건: 좌표 CHECK 는 그대로, 척추 장소 칸 CHECK 는 `for_user_id IS NULL` 그대로, 나머지 둘은 0018 뒤 0이 됨을 근거와 함께). `PGOPTIONS='-c default_transaction_read_only=on' psql -X` 접속 명령과 함께.

---

### Task 6: 처리방침·규칙·status·PR

**Files:** Modify `src/app/privacy/policy-2026-12-12.tsx`, `.claude/rules/queries.md`, `docs/status.md`

- [ ] **Step 1:** 처리방침 "함께하기에서 생기는 정보" 칸에 `함께하는 사람의 권한(보기만/고치기)` 을 더하고 머리 주석의 고친 PR 목록에 #104 를 더한다(시행 전 판 예외). 12/11 을 넘기면 이 Step 을 새 판으로 바꾼다(`.claude/rules/privacy-policy.md`).
- [ ] **Step 2:** `.claude/rules/queries.md`: 기록 여행 줄의 "모두의 것을 쓰는 쿼리" 설명을 `editableTrips`(기록 아님 + 주인·고치기)·`tripWriterSql`(하위 쿼리, `spineWritableSql`·`budget.ts` 모임 쪽이 씀)로, 공유 줄에 `canEdit`·`role`·`joinTrip` 보기만을 더한다.
- [ ] **Step 3:** `docs/status.md` 롤백 금지선에 "권한 나누기(#104 PR 1, 머지 커밋은 머지 뒤 docs PR 에서)" 와 이유(옛 코드는 role 을 몰라 보기만이 모두 고침).
- [ ] **Step 4:** lint·typecheck·test, `node --test '.github/scripts/*.test.mjs'`, `npx drizzle-kit check`, `env -u DATABASE_URL VERCEL_ENV=preview npx next build`(빌드 확인).
- [ ] **Step 5:** `/code-review` → 고치기 → `/security-review`.
- [ ] **Step 6:** 커밋·push·draft PR(`Closes` 없음 — `Refs #104`, PR 2 가 닫는다). 본문 맨 위 "사람 확인 필요"(위험 경로, settings 두 커밋, 마이그레이션 넷 SQL 전문·파괴적 판정·옛 코드와 새 DB, 머지 기한 12/11, 운영자 집계 SQL), 쓰기 쿼리 대조표, 확인한 것, 사용자가 해 볼 것(설계 §7). 위험 경로는 `riskyFiles` 로 확인.

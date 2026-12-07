---
paths:
  - "src/db/queries/**"
  - "src/app/**/actions.ts"
  - "src/app/**/*-actions.ts"
  - "src/app/**/trip-lists.ts"
  - "src/app/**/route.ts"
  - "src/app/trips/day-route-loader.ts"
  - "src/app/trips/**/budget-data.ts"
---

# 쿼리와 Server Action

쿼리를 더하거나 쓰기 쿼리를 고칠 때 지킬 권한 조건. `docs/status.md` '알아 둘 것' 에서 옮겼다(공식 권고: 특정 파일에만 필요한 규칙은 경로 규칙으로).

- **여행 접근**: `trips.ts` 의 `accessibleTrips(userId)`(주인 또는 함께하는 사람) 하나, 주인만 하는 일은 `ownedTrips(userId)`. 하위 데이터 쿼리는 이 조건을 같은 SQL 문 안에 넣는다(하위 id 와 여행 id 를 함께 묶어 섞어 보내기를 막는다). `accessibleTrips` 는 `trips` 를 별칭 없이 FROM 에 둔 쿼리에서만 쓴다(안의 EXISTS 가 바깥 `trips.id` 를 가리킨다). 여러 테이블을 함께 바꾸는 일은 데이터를 바꾸는 CTE 한 문으로 한다(`updatePlace`, `createScheduleItemWithNewPlace`. 드라이버가 neon-http 이던 때의 방식이고 지금 `pg` 는 트랜잭션도 된다).
- **기록 여행(#103)·권한(#104)**: 기록 = `trips.detached_at IS NOT NULL`(주인 = 나간 사람). 떼기·붙이기는 `trip-records.ts` 의 CTE 한 문(`detachMembersCtes`·`reattachRecordCtes`). 함께하는 사람은 보기만(viewer)·고치기(editor)이고 주인은 늘 고친다. 모두의 것을 쓰는 쿼리는 `editableTrips(userId)`(= 주인 또는 고치기인 함께하는 사람 + 기록 아님). 내 몫을 쓰는 쿼리는 `sharedReadOnlySql(userId, tripId)`(기록이거나 주인·고치기가 아님 = 보기만)이면 "그 행이 내 것"만 허용하는 조건을 같은 문에 건다(`forUserAllowed`·`writableItemCondition`·`sideWritable`·`rowWritableSql`). 순서 바꾸기(`writeDayOrder`)는 기본이 기록이거나 주인·고치기(`ownerOrEditorSql`)일 때만이고, 이미 허락된 넣기·고치기·붙이기 뒤의 다시 매기기만 `{ system: true }` 로 이 검사를 뺀다. **새 쓰기 쿼리에는 이 둘 중 하나를 꼭 건다.** 새 장소를 함께 만드는 일정 쓰기(`createScheduleItemWithNewPlace`·`updateScheduleItemWithNewPlace`)는 일부러 `editableTrips` 가 아니라 `accessibleTrips` + `detached_at IS NULL` + 내 몫 조건을 건다(보기만도 내 나만 일정으로 장소를 만든다, 설계 §5.2). `deleteScheduleItem` 은 부르는 사람이 보기만·기록이면 모임 행도 cascade 로 지우지 않고 일정 밖으로 옮긴다. 권한 바꾸기는 `setMemberRole`(`trip-members.ts`, 주인만, 한 문).
- **지출 행(#89)**: 여행 접근 조건에 더해 `budget.ts` 의 `visibleToUser`/`visibleToUserSql`(모임 행 또는 본인 행)을 같은 문에 건다. 보이는 행 = 쓸 수 있는 행이고 주인도 예외가 없다. 예외는 통화 잠금 검사(모든 행)와 `deleteScheduleItem`·`removeMember`·`leaveTrip` 의 시스템 동작뿐. `owner_user_id` 는 입력으로 받지 않고 `side`(모임/내 돈)로 서버가 정한다. 화면 데이터(`budget-data.ts`)는 `splitByOwner` 로 한 번 더 거른다.
- **공유(#15)**: 여행 객체는 `TripRow`(초대 해시 칸 없음) + `isOwner`. `isOwner`·`canEdit` 는 버튼 고르기에만 쓰고 권한은 쿼리 조건이 정한다. 화면에는 이메일을 내지 않는다(이름·사진만). 참여는 `joinTrip` 한 문(해시 일치·주인 아님·20명 미만·`on conflict do nothing`).
- **탭 목록(#122)**: `loadTripLists`(= `listTrips` + `listTripCompanions` + `groupTrips`) 하나. 함께한 사람의 user id 는 그 안의 집계에서만 쓰고 화면에는 이름·횟수만 보낸다. 집합 연산(`unionAll`)의 `orderBy` 는 테이블 이름 없는 결과 칸 이름으로 쓴다.
- **일정 순서(#41)**: 정렬은 `date, position NULLS LAST, time NULLS LAST, created_at, id` 하나를 `listScheduleItems`(SQL)와 `compareScheduleItems`(`src/lib/schedule.ts`)가 같이 쓴다. 규칙은 `src/lib/schedule-order.ts` 하나. 순서에 영향을 주는 쓰기는 그날 전체 position 을 0..n-1 로 한 문(`writeDayOrder`)에 다시 쓰고, 넣기·고치기는 쓰기 **전에** `listDayOrder` 로 그날 순서를 읽어 둔다.
- **회원 탈퇴(#141)**: `user-deletion.ts` 의 `deleteUserAccount` 한 문(넘기기 → 남의 금액 일정 밖으로 → `user` 삭제, 나머지는 FK cascade). `user` 를 참조하는 칸이나 `for_user_id`·`owner_user_id` 같은 "누구 것" 칸을 더하면 cascade 로 남의 데이터가 함께 지워지지 않는지 이 문에서 다시 본다. `session.cookieCache` 를 켜면 지운 세션이 캐시 동안 살아 보이니 탈퇴 흐름을 다시 본다.
- **통계(#139, `stats.ts`)**: 한국 시간 그날 0시 이전에 생긴 행 기준, 날짜마다 한 번 계산(`'use cache: remote'`). 캐시는 배포마다 비워져 그날 다시 계산되므로 그날 지우거나 고친 행이 반영될 수 있다(사용자 결정 대기, #120). 활동한 사람 = 0시 전에 만든 세션이 그 기간에 쓰인 사람 수(Better Auth 가 `session.updated_at` 을 하루 한 번 늘림).

## 쿼리 동작을 직접 돌려 보기

데이터를 바꾸는 CTE·FK cascade·부분 색인 `ON CONFLICT` 는 로컬 개발 DB 에서 앱의 실제 쿼리 함수로 본다. `pg_ctlcluster 16 main start` → `npm run db:migrate` → 저장소 루트에서

```sh
node --conditions=react-server --import tsx --input-type=module -e '
const { listTrips } = await import("@/db/queries/trips");
console.log(await listTrips("e2e-test-nobody")); process.exit(0);'
```

(`react-server` 조건이라 `server-only` 가 빈 모듈, `@/` 는 tsx 가 tsconfig 로 푼다. 2026-12-03 확인). 시험 행은 `browser-check` 스킬의 테스트 계정 방식으로 넣고 지운다. 다 보면 `npm run db:reset:dev`. 코드 주석의 "PGlite 로 확인" 은 로컬 DB 가 없던 때의 방법이다. `tsx` 는 package.json 에 없는 전이 의존성(drizzle-kit 아래)이라 사라지면 이 방법이 깨진다.

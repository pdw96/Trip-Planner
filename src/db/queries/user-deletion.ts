// 회원 탈퇴(#141) 쿼리. 설계: docs/superpowers/specs/2026-12-02-account-deletion-design.md
// trips·trip_members·schedule_items·budget_items·user 를 가로지르는 기능 한 곳에서만 쓰여 테이블별 파일로 나누지 않았다
// (trip-records.ts 와 같은 까닭).
import "server-only";
import { type SQL, sql } from "drizzle-orm";
import { db } from "@/db";
import type { MemberRole } from "@/db/schema";
import type { HeirChoice } from "@/lib/account-deletion";
import { EXTRA_TITLE_MAX } from "@/lib/budget-input";

// 넘겨받을 사람(설계 §5.1-1, #104 §5.6): 그 여행의 고치기인 사람 중 가장 먼저 들어온 사람, 고치기가 없으면 보기만인
// 사람 중 가장 먼저 들어온 사람(여행과 남은 사람의 몫을 지우지 않는다). 같은 시각이면 user_id 순.
// tripAlias 는 바깥 질의에서 trips 행의 별칭. 미리 보기와 실제 탈퇴가 같은 조각을 써서 어긋나지 않는다.
export function heirSql(tripAlias: string): SQL {
  if (!/^[a-z_][a-z0-9_]*$/.test(tripAlias)) {
    throw new Error("heirSql: 별칭 형식이 틀렸어요.");
  }
  // 함께하는 사람이 하나도 없는 여행만 heir 가 NULL 이라 지운다.
  return sql`(
    SELECT hm.user_id FROM trip_members hm
    WHERE hm.trip_id = ${sql.raw(tripAlias)}.id
    ORDER BY (hm.role = 'editor') DESC, hm.joined_at, hm.user_id
    LIMIT 1
  )`;
}

export type HeirCandidate = {
  userId: string;
  name: string;
  role: MemberRole;
};

export type DeletionPreview = {
  deleted: { id: string; title: string; isRecord: boolean }[];
  // heirId = 고르지 않으면 넘겨받을 사람(heirSql). candidates = 그 여행의 지금 멤버 모두(heirSql 과 같은 순서, #104 §5.6).
  transferred: {
    id: string;
    title: string;
    heirId: string;
    candidates: HeirCandidate[];
  }[];
  left: { id: string; title: string; ownerName: string }[];
};

// 탈퇴 확인 화면(설계 §5.3). U 가 주인인 여행은 넘겨받을 사람이 있으면 transferred, 없으면 deleted.
// U 가 함께하는 사람인 여행은 left. 이메일은 고르지 않는다. user id 는 넘겨받을 사람 고르기(#104 §5.6)에 쓰도록
// U 가 주인인 여행의 지금 멤버 것만 돌려준다(여행 화면의 내보내기 버튼과 같은 범위).
// 기본 넘겨받을 사람은 deleteUserAccount 와 같은 heirSql 로 고른다. 미리 보기와 실행 사이에 멤버가 바뀌면 실행 때를 따른다.
// 각 목록은 출발일 늦은 순, 같으면 제목 순.
export async function getDeletionPreview(
  userId: string,
): Promise<DeletionPreview> {
  const [owned, members, left] = await Promise.all([
    db.execute<{
      id: string;
      title: string;
      is_record: boolean;
      heir_id: string | null;
    }>(sql`
      SELECT t.id, t.title, t.detached_at IS NOT NULL AS is_record, ${heirSql("t")} AS heir_id
      FROM trips t
      WHERE t.user_id = ${userId}
      ORDER BY t.start_date DESC, t.title`),
    db.execute<{
      trip_id: string;
      user_id: string;
      name: string;
      role: MemberRole;
    }>(sql`
      SELECT m.trip_id, m.user_id, u.name, m.role
      FROM trip_members m
      JOIN trips t ON t.id = m.trip_id
      JOIN "user" u ON u.id = m.user_id
      WHERE t.user_id = ${userId}
      ORDER BY m.trip_id, (m.role = 'editor') DESC, m.joined_at, m.user_id`),
    db.execute<{ id: string; title: string; owner_name: string }>(sql`
      SELECT t.id, t.title, ou.name AS owner_name
      FROM trip_members m
      JOIN trips t ON t.id = m.trip_id
      JOIN "user" ou ON ou.id = t.user_id
      WHERE m.user_id = ${userId}
      ORDER BY t.start_date DESC, t.title`),
  ]);
  const candidatesByTrip = new Map<string, HeirCandidate[]>();
  for (const row of members.rows) {
    const list = candidatesByTrip.get(row.trip_id) ?? [];
    list.push({ userId: row.user_id, name: row.name, role: row.role });
    candidatesByTrip.set(row.trip_id, list);
  }
  const preview: DeletionPreview = { deleted: [], transferred: [], left: [] };
  for (const row of owned.rows) {
    const candidates = candidatesByTrip.get(row.id) ?? [];
    // 두 읽기 사이에 멤버가 바뀌어 기본 사람이 후보에 없으면 지워지는 쪽이 아니라 넘어가는 쪽으로 첫 후보를 보인다.
    const heirId =
      row.heir_id !== null &&
      candidates.some((candidate) => candidate.userId === row.heir_id)
        ? row.heir_id
        : candidates[0]?.userId;
    if (heirId === undefined) {
      preview.deleted.push({
        id: row.id,
        title: row.title,
        isRecord: row.is_record,
      });
    } else {
      preview.transferred.push({
        id: row.id,
        title: row.title,
        heirId,
        candidates,
      });
    }
  }
  preview.left = left.rows.map((row) => ({
    id: row.id,
    title: row.title,
    ownerName: row.owner_name,
  }));
  return preview;
}

// 고른 넘겨받을 사람(#104 §5.6)을 표처럼 읽는 조각. 값은 JSON 한 덩어리로 넘겨 칸마다 형을 정한다.
function choicesSql(choices: HeirChoice[]): SQL {
  const json = JSON.stringify(
    choices.map((choice) => ({
      trip_id: choice.tripId,
      user_id: choice.userId,
    })),
  );
  return sql`jsonb_to_recordset(${json}::jsonb) AS c(trip_id uuid, user_id text)`;
}

// 탈퇴 화면에서 고른 사람이 모두 "U 가 주인인 여행의 지금 멤버"인지(#104 §5.6). 탈퇴 기록(#164)을 쓰기 전에 부른다 —
// 아니면 아무것도 쓰지 않고 다시 고르게 한다(직접 고른 사람 대신 다른 사람에게 말없이 넘기지 않는다).
// choices 는 parseHeirChoices 를 거쳐 여행마다 하나다.
export async function heirChoicesValid(
  userId: string,
  choices: HeirChoice[],
): Promise<boolean> {
  if (choices.length === 0) return true;
  const result = await db.execute<{ n: number }>(sql`
    SELECT count(*)::int AS n
    FROM ${choicesSql(choices)}
    JOIN trips t ON t.id = c.trip_id AND t.user_id = ${userId}
    JOIN trip_members m ON m.trip_id = c.trip_id AND m.user_id = c.user_id`);
  return result.rows[0]?.n === choices.length;
}

// 탈퇴(설계 §5.1·§5.2). U(userId)의 user 행을 지우고, 그 전에 같은 문 안에서:
//  chosen     탈퇴 화면에서 여행마다 고른 넘겨받을 사람(#104 §5.6, 부르는 쪽이 heirChoicesValid 로 먼저 확인).
//  heirs      U 가 주인이고 함께하는 사람이 있는 여행마다 넘겨받을 사람(기록인지 따지지 않는다 — 옛 배포로 되돌린 동안
//             기록에 들어온 사람의 행을 cascade 로 지우지 않기 위해, 설계 §5.1-1). 고른 사람이 이 문의 스냅숏에서 그 여행의
//             멤버면 그 사람, 아니면(고르지 않음, 확인 뒤 그 사이에 나감) heirSql 의 규칙대로. U 가 주인이 아닌 여행을
//             고른 값은 t.user_id = U 조건에 걸리지 않아 쓰이지 않는다.
//  heir_rows  넘겨받는 사람의 멤버 행을 지운다(주인은 멤버 행이 없다).
//  handed     여행 주인을 넘겨받는 사람으로 바꾼다. 초대 링크·모두의 것은 그대로.
//  heir_companions  넘긴 것이 기록이면(옛 배포 잔여) 넘겨받는 사람을 그 기록의 동행에서 뺀다(자기 자신과 함께로 보이지 않게).
//  item_info  지워지지 않는 모든 여행(남의 여행, 넘기는 여행)에 있는 U 의 나만 일정. U 가 이미 나간 여행에 남은 것도
//             포함한다(설계 §5.1-3).
//  kept       그 일정에 붙은 U 의 것이 아닌 금액(모임 행, 남의 내 돈)을 일정 밖 지출로 바꾼다. 제목·날짜 규칙은
//             deleteScheduleItem·detachMembersCtes 의 kept_on_mine 과 같다.
//  gone       user 행을 지운다. 나머지(세션, Google 연결, U 혼자의 여행과 기록, U 의 나만 일정(잔뼈)·내 돈·내 예산·멤버 행,
//             남의 기록의 동행 행, U 잔뼈의 "같이 갈 사람" 행과 남의 잔뼈에 더해진 U 의 행(#104))는 FK cascade 가 지운다.
//             사람 행은 보기 권한일 뿐이라 cascade 로 남의 일정·돈이 지워지지 않는다. U 잔뼈에 붙은 남의 내 돈은 kept 가 먼저 뗀다.
//
// 한 문이어야 하는 까닭(트랜잭션 대신 한 문으로 원자성을 지킨다): 여행을 넘긴 뒤 계정 지우기가 실패하거나 그 반대인 반쯤 된 탈퇴를
// 막는다(설계 반목표).
// cascade 와 같은 문의 UPDATE 가 얽히지 않는 까닭(deleteScheduleItem 주석과 같은 논리): CTE 들은 같은 스냅숏을 보지만,
// ON DELETE CASCADE 는 RI 트리거(AFTER ROW)로 모든 CTE 가 끝난 뒤 문 끝에서 명령 카운터를 올린 새 스냅숏으로 돈다.
// 그래서 trips 의 cascade(`WHERE user_id = U`)는 handed 가 주인을 바꾼 여행을 보지 않고, schedule_items 의 cascade
// (`WHERE for_user_id = U` → budget_items `WHERE schedule_item_id = …`)는 kept 가 연결을 끊은 행을 보지 않는다.
// #141 구현 때 PGlite 하네스로 바깥 SELECT 를 바꿔 CTE 실행 순서를 달리해도 같은 결과인 것을 확인했다(다시 볼 때는
// 로컬 개발 DB 에서 — `.claude/rules/queries.md` '쿼리 동작을 직접 돌려 보기').
// 한 행을 두 CTE 가 쓰지 않는다: trip_members 는 heir_rows(넘겨받는 사람 행)만, trips 는 handed 만,
// trip_record_companions 는 heir_companions(넘겨받는 사람 행)만, budget_items 는 kept(U 의 것이 아닌 행)만 쓰고, cascade 는 U 의 행과 지워지는 여행의 행만 지운다.
//
// 동시성: 읽기는 문 시작 스냅숏이다.
// - 이 문과 동시에 누가 U 의 혼자 여행에 참여하면 스냅숏에 없어 "함께하는 사람 없는 여행"으로 보고 지운다. 참여한 사람의
//   멤버 행도 cascade 로 지워진다. 여행 지우기(deleteTrip)와 같은 창이라 받아들인다.
// - 넘겨받을 사람이 동시에 나가면(leaveTrip) heir_rows 는 이미 지워진 행을 건너뛰고 handed 는 그 사람에게 여행을 넘긴다.
//   그 사람은 나갔는데 주인이 된다(떼어 낸 기록도 따로 생긴다). 두 문이 같은 순간에 겹쳐야 하는 드문 경우라 받아들인다.
// - 동시에 누가 U 의 나만 일정에 금액을 새로 넣으면 그 행은 스냅숏에 없어 kept 에 걸리지 않고 cascade 로 지워진다.
//   deleteScheduleItem 과 같은 창이라 받아들인다.
// - 같은 탈퇴가 두 번 오면 두 번째는 gone 이 0행이고 heirs 도 비어 아무것도 바뀌지 않는다.
// 돌려주는 값: user 행을 지웠으면 true, 이미 없으면 false.
export async function deleteUserAccount(
  userId: string,
  choices: HeirChoice[] = [],
): Promise<boolean> {
  const result = await db.execute<{ id: string }>(sql`
    WITH chosen AS (
      SELECT c.trip_id, c.user_id FROM ${choicesSql(choices)}
    ),
    heirs AS (
      SELECT trip_id, heir_id FROM (
        SELECT t.id AS trip_id, COALESCE(
          (SELECT cm.user_id FROM chosen ch
            JOIN trip_members cm ON cm.trip_id = ch.trip_id AND cm.user_id = ch.user_id
            WHERE ch.trip_id = t.id),
          ${heirSql("t")}
        ) AS heir_id
        FROM trips t
        WHERE t.user_id = ${userId}
          AND EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = t.id)
      ) candidates
      WHERE heir_id IS NOT NULL
    ),
    heir_rows AS (
      DELETE FROM trip_members m
      USING heirs h
      WHERE m.trip_id = h.trip_id AND m.user_id = h.heir_id
      RETURNING m.trip_id
    ),
    handed AS (
      UPDATE trips SET user_id = h.heir_id, updated_at = now()
      FROM heirs h
      WHERE trips.id = h.trip_id
      RETURNING trips.id
    ),
    heir_companions AS (
      DELETE FROM trip_record_companions c
      USING heirs h
      WHERE c.trip_id = h.trip_id AND c.user_id = h.heir_id
      RETURNING c.trip_id
    ),
    item_info AS (
      SELECT s.id, s.date,
        LEFT(COALESCE(NULLIF(s.title, ''), p.label, NULLIF(s.place, ''), '지운 일정'), ${EXTRA_TITLE_MAX}::integer) AS title
      FROM schedule_items s
      JOIN trips t ON t.id = s.trip_id
      LEFT JOIN places p ON p.id = s.place_id
      WHERE s.for_user_id = ${userId}
        AND (t.user_id <> ${userId} OR t.id IN (SELECT trip_id FROM heirs))
    ),
    kept AS (
      UPDATE budget_items b
      SET schedule_item_id = NULL, title = ii.title, date = ii.date, updated_at = now()
      FROM item_info ii
      WHERE b.schedule_item_id = ii.id AND b.owner_user_id IS DISTINCT FROM ${userId}
      RETURNING b.id
    ),
    gone AS (
      DELETE FROM "user" WHERE id = ${userId} RETURNING id
    )
    SELECT id FROM gone`);
  return result.rows.length > 0;
}

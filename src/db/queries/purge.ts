// 만료 세션 정리(#194 설계 §5.2). 사람이 아닌 Vercel Cron 이 부르는 기계용이라 userId 를 받지 않는다
// (CLAUDE.md 의 내부 주소 예외). 위험 경로다(.github/scripts/human-gate.mjs) — 조건을 잘못 고치면 쓰던 세션이 지워진다.
// - expires_at 은 시간대 없는 칸(UTC 로 저장)이라 now() AT TIME ZONE 'UTC' 와 비교한다. 그냥 now() 와 비교하면
//   DB 접속 시간대가 Asia/Seoul 일 때 끝나기 9시간 전의 세션까지 지워진다.
// - IP·브라우저 정보를 비울 때 updated_at 을 건드리지 않는다. Drizzle 의 db.update(session) 은 $onUpdate 로
//   updated_at 을 지금으로 바꿔 "최근 7일 활동" 숫자가 부풀고 세션이 늦게 지워지므로 SQL 로 직접 쓴다.
// - 한 문장(데이터 변경 CTE)이라 지우기·비우기·기록이 함께 되거나 함께 안 된다. 같은 행을 두 CTE 가 건드리지 않게
//   비우기는 지우지 않는 행(expires_at >= 지금)만 고른다.
import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { PurgeSummary } from "@/lib/stats-shape";

export type PurgeResult = {
  sessionsDeleted: number;
  verificationsDeleted: number;
  sessionsCleared: number;
  inquiriesDeleted: number;
};

export async function runPurge(): Promise<PurgeResult> {
  const result = await db.execute<PurgeResult>(sql`
    WITH n AS (SELECT now() AT TIME ZONE 'UTC' AS t),
    ds AS (
      DELETE FROM session WHERE expires_at < (SELECT t FROM n) RETURNING 1
    ),
    dv AS (
      DELETE FROM verification WHERE expires_at < (SELECT t FROM n) RETURNING 1
    ),
    di AS (
      -- 답변 시각에 한국 달력으로 1년을 더한다. 2월 29일은 이듬해 2월 28일 같은 시각에 만료된다.
      DELETE FROM inquiries
      WHERE answered_at IS NOT NULL
        AND (answered_at AT TIME ZONE 'Asia/Seoul') + interval '1 year' <= (now() AT TIME ZONE 'Asia/Seoul')
      RETURNING 1
    ),
    cs AS (
      UPDATE session SET ip_address = NULL, user_agent = NULL
      WHERE expires_at >= (SELECT t FROM n)
        AND (ip_address IS NOT NULL OR user_agent IS NOT NULL)
      RETURNING 1
    )
    INSERT INTO purge_runs (sessions_deleted, verifications_deleted, sessions_cleared)
    SELECT (SELECT count(*) FROM ds), (SELECT count(*) FROM dv), (SELECT count(*) FROM cs)
    RETURNING sessions_deleted AS "sessionsDeleted",
      verifications_deleted AS "verificationsDeleted",
      sessions_cleared AS "sessionsCleared",
      (SELECT count(*)::int FROM di) AS "inquiriesDeleted"`);
  return result.rows[0];
}

// 통계 주소에 붙이는 정리 기록(설계 §5.4): 마지막 실행 시각(UTC, ISO)과 최근 7일(한국 시간 날짜)의 날짜별 합계.
// 통계 캐시 밖에서 부른다 — 마지막 실행 시각이 늘 최신이어야 멈춤을 알아본다.
export async function loadPurgeSummary(): Promise<PurgeSummary> {
  const result = await db.execute<{ summary: PurgeSummary }>(sql`
    SELECT json_build_object(
      'lastRunAt', (
        SELECT to_char(max(ran_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM purge_runs
      ),
      'daily', COALESCE((
        SELECT json_agg(json_build_object(
          'date', day, 'runs', runs, 'sessionsDeleted', sd,
          'verificationsDeleted', vd, 'sessionsCleared', sc
        ) ORDER BY day)
        FROM (
          SELECT to_char(ran_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day,
            count(*) AS runs, sum(sessions_deleted) AS sd,
            sum(verifications_deleted) AS vd, sum(sessions_cleared) AS sc
          FROM purge_runs
          WHERE ran_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') - interval '6 days') AT TIME ZONE 'Asia/Seoul'
          GROUP BY 1
        ) x
      ), '[]'::json)
    ) AS summary`);
  return result.rows[0].summary;
}

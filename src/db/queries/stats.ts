// 사용자 범위가 아닌 집계 전용이라 userId 를 받지 않는다(CLAUDE.md 예외, #139 설계 §5.2).
import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  KR_COUNTRY_PLACE_ID,
  regionCountryTables,
  sggRegionTables,
} from "@/lib/region-lookup";
import type { StatsRaw } from "@/lib/stats-shape";

// 통계 주소의 원재료. 집계는 이 SQL 안에서 끝나고 개수·분포만 나온다(사람별 행을 앱으로 가져오지 않는다).
// - 한국 시간 asOfDate 0시보다 먼저 생긴 행만 센다. 그날 안에 다시 계산돼도(배포로 캐시가 비워져도) 새로 생긴 행으로는
//   숫자가 바뀌지 않는다. 그날 지우거나 고친 행(여행 지우기, 나라·분류 바꾸기, 만료 세션 정리)은 다시 계산하면 반영된다.
// - 활동한 사람 = 0시 전에 만든 세션이 0시 - N일 뒤에 쓰인(updated_at, Better Auth 가 하루에 한 번 늘림) 서로 다른 사람.
//   한 세션을 몇 주씩 쓰므로 세션을 만든 날로는 셀 수 없다. 오래 쉬던 사람이 그날 돌아오면 다시 계산할 때 반영될 수 있고,
//   로그아웃·만료로 지워진 세션은 빠지는 근삿값이다. 끝난 세션은 매시간 정리로 지워지므로(#194) 7일만 센다
//   (30일은 사실상 7일 남짓이 되어 뺐다). 통계는 그날 처음 부를 때(배포로 캐시가 비면 다시) 계산하므로,
//   '0시 - 7일'과 '계산 시각 - 7일' 사이에 마지막으로 쓰인 세션은 이미 지워져 빠진다(최대 하루 분).
// - 여행 = 기록이 아닌 여행(detached_at IS NULL). 장소·일정·지출·멤버 등은 그 여행들에 딸린 것만 센다.
// - 여행 나라 = 여행 한 줄(src/db/queries/places.ts 의 listCountedPlaces)이 세는 장소의 나라. 세는 장소 = 모두의 일정
//   (for_user_id IS NULL, 장소 있음, 날짜가 여행 기간 안) + 밤 숙소(기간 안에서 시작하거나 첫날에 걸리는 행, 장소 있음; 효력 날짜가 여행 끝날 이상이면 밤이 아니라 뺀다).
//   한국 규칙(src/lib/regions.ts 의 countsKorea): 나라를 아는 세는 장소가 모두 한국이거나, 한국 숙소가 있거나, 어느 날
//   (숙소 아닌 장소, 같은 장소 한 번) 모두 한국이고 2곳 이상이면 한국을 세고, 아니면 한국 장소를 뺀다. 나라를 아는 장소가 없는
//   여행은 null 로 한 번. 장소의 나라는 regionLabel 처럼 정한다: country_place_id 가 표의 나라 ID 면 그것, 아니면 region_place_id 가 표의 도·광역시면 그 나라,
//   아니면 모름(무시). 코드가 같은 나라 ID 는 shapeStats 가 합친다. 카카오 장소(#287 ③, kakao_place_id 있음)는 Google 지역 칸이
//   비어 있어 나라 = 한국, 도 = 시군구 코드(kr_sgg_code)를 시군구 표(src/lib/region-sgg.ts)로 바꾼 도·광역시다(여행 한 줄과 같다).
// - 숙소 = 장소가 정해진 trip_bases 행(place_id NULL 은 "이날부터 숙소 없음" 표시라 세지 않는다).
// - 주는 월요일 시작(한국 시간), 퍼널은 가입한 달(한국 시간) 코호트.
// - user.created_at·session.created_at·session.updated_at 은 시간대 없는 칸이라 UTC 로 읽는다.
export async function loadStatsRaw(asOfDate: string): Promise<StatsRaw> {
  // 배열은 드라이버가 목록으로 펼치므로 JSON 하나로 넘겨 SQL 에서 푼다.
  const tables = regionCountryTables();
  const countryIds = JSON.stringify(tables.countryIds);
  const regionIds = JSON.stringify(tables.regionIds);
  const regionCountryIds = JSON.stringify(tables.regionCountryIds);
  const sgg = sggRegionTables();
  const sggCodes = JSON.stringify(sgg.codes);
  const sggRegionIds = JSON.stringify(sgg.regionIds);
  const result = await db.execute<{ stats: StatsRaw }>(sql`
    WITH c AS (
      SELECT (${asOfDate}::date::timestamp AT TIME ZONE 'Asia/Seoul') AS cutoff
    ),
    u AS (
      SELECT id, created_at AT TIME ZONE 'UTC' AS created FROM "user"
      WHERE created_at AT TIME ZONE 'UTC' < (SELECT cutoff FROM c)
    ),
    lt AS (
      SELECT id, user_id, start_date, end_date, invite_token_hash FROM trips
      WHERE detached_at IS NULL AND created_at < (SELECT cutoff FROM c)
    ),
    rc AS (
      SELECT r.value AS region_id, c.value AS country_id
      FROM jsonb_array_elements_text(${regionIds}::jsonb) WITH ORDINALITY AS r(value, n)
      JOIN jsonb_array_elements_text(${regionCountryIds}::jsonb) WITH ORDINALITY AS c(value, n) USING (n)
    ),
    sr AS (
      SELECT s.value AS sgg_code, r.value AS region_id
      FROM jsonb_array_elements_text(${sggCodes}::jsonb) WITH ORDINALITY AS s(value, n)
      JOIN jsonb_array_elements_text(${sggRegionIds}::jsonb) WITH ORDINALITY AS r(value, n) USING (n)
    ),
    ep AS (
      SELECT places.id, places.trip_id, places.category, places.created_at,
        CASE WHEN places.kakao_place_id IS NULL THEN places.country_place_id
          ELSE ${KR_COUNTRY_PLACE_ID} END AS country_place_id,
        CASE WHEN places.kakao_place_id IS NULL THEN places.region_place_id
          ELSE (SELECT sr.region_id FROM sr WHERE sr.sgg_code = places.kr_sgg_code) END AS region_place_id
      FROM places
    ),
    counted AS (
      SELECT lt.id AS trip_id, si.date, false AS lodging, p.id AS place_id,
        p.country_place_id, p.region_place_id
      FROM lt
      JOIN schedule_items si ON si.trip_id = lt.id
        AND si.for_user_id IS NULL AND si.place_id IS NOT NULL
        AND si.date BETWEEN lt.start_date AND lt.end_date
        AND si.created_at < (SELECT cutoff FROM c)
      JOIN ep p ON p.id = si.place_id AND p.trip_id = lt.id
        AND p.created_at < (SELECT cutoff FROM c)
      UNION ALL
      SELECT lt.id, greatest(tb.start_date, lt.start_date), true, p.id, p.country_place_id, p.region_place_id
      FROM lt
      JOIN trip_bases tb ON tb.trip_id = lt.id AND tb.created_at < (SELECT cutoff FROM c)
        AND (tb.start_date BETWEEN lt.start_date AND lt.end_date
          OR tb.start_date = (SELECT max(b.start_date) FROM trip_bases b
            WHERE b.trip_id = lt.id AND b.start_date <= lt.start_date
              AND b.created_at < (SELECT cutoff FROM c)))
        AND greatest(tb.start_date, lt.start_date) < lt.end_date
      JOIN ep p ON p.id = tb.place_id AND p.trip_id = lt.id
        AND p.created_at < (SELECT cutoff FROM c)
    ),
    known AS (
      SELECT trip_id, date, lodging, place_id, eff_country AS country_place_id,
        eff_country = ${KR_COUNTRY_PLACE_ID} AS is_kr
      FROM (
        SELECT counted.*, CASE
          WHEN country_place_id IN (SELECT jsonb_array_elements_text(${countryIds}::jsonb)) THEN country_place_id
          ELSE (SELECT rc.country_id FROM rc WHERE rc.region_id = counted.region_place_id)
        END AS eff_country
        FROM counted
      ) e WHERE eff_country IS NOT NULL
    ),
    keeps_kr AS (
      SELECT trip_id FROM known GROUP BY trip_id
      HAVING bool_and(is_kr) OR bool_or(lodging AND is_kr)
      UNION
      SELECT trip_id FROM (
        SELECT trip_id, date, count(DISTINCT place_id) AS n, bool_and(is_kr) AS all_kr
        FROM known WHERE NOT lodging GROUP BY trip_id, date
      ) d WHERE n >= 2 AND all_kr
    ),
    trip_countries AS (
      SELECT DISTINCT trip_id, country_place_id FROM known
      WHERE NOT is_kr OR trip_id IN (SELECT trip_id FROM keeps_kr)
      UNION ALL
      SELECT id, NULL FROM lt WHERE id NOT IN (SELECT trip_id FROM known)
    ),
    p AS (
      SELECT trip_id, category, country_place_id, region_place_id FROM ep
      WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
    ),
    s AS (
      SELECT trip_id, for_user_id FROM schedule_items
      WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
    ),
    b AS (
      SELECT trip_id, actual_amount IS NOT NULL AS spent FROM budget_items
      WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
    ),
    m AS (
      SELECT trip_id FROM trip_members
      WHERE trip_id IN (SELECT id FROM lt) AND joined_at < (SELECT cutoff FROM c)
    ),
    tb AS (
      SELECT trip_id, mode, currency FROM trip_budgets
      WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
    ),
    lengths AS (
      SELECT CASE
        WHEN d = 1 THEN '1' WHEN d <= 3 THEN '2-3' WHEN d <= 7 THEN '4-7'
        WHEN d <= 14 THEN '8-14' ELSE '15+' END AS days
      FROM (SELECT end_date - start_date + 1 AS d FROM lt) x
    ),
    cohorts AS (
      SELECT
        to_char(date_trunc('month', u.created AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM') AS month,
        EXISTS (SELECT 1 FROM lt WHERE lt.user_id = u.id) AS created_trip,
        EXISTS (SELECT 1 FROM lt JOIN p ON p.trip_id = lt.id WHERE lt.user_id = u.id) AS added_place,
        EXISTS (SELECT 1 FROM lt JOIN m ON m.trip_id = lt.id WHERE lt.user_id = u.id) AS added_member
      FROM u
    )
    SELECT json_build_object(
      'totals', json_build_object(
        'users', (SELECT count(*) FROM u),
        'trips', (SELECT count(*) FROM lt),
        'records', (SELECT count(*) FROM trips WHERE detached_at < (SELECT cutoff FROM c)),
        'places', (SELECT count(*) FROM p),
        'scheduleItems', (SELECT count(*) FROM s),
        'budgetItems', (SELECT count(*) FROM b),
        'members', (SELECT count(*) FROM m)
      ),
      'weeklySignups', COALESCE((
        SELECT json_agg(json_build_object('week', week, 'users', n) ORDER BY week)
        FROM (
          SELECT to_char(date_trunc('week', created AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM-DD') AS week, count(*) AS n
          FROM u GROUP BY 1
        ) x
      ), '[]'::json),
      'activeUsers', json_build_object(
        'last7Days', (
          SELECT count(DISTINCT user_id) FROM session
          WHERE created_at AT TIME ZONE 'UTC' < (SELECT cutoff FROM c)
            AND updated_at AT TIME ZONE 'UTC' >= (SELECT cutoff FROM c) - interval '7 days'
        )
      ),
      'featureUsage', json_build_object(
        'members', (SELECT count(DISTINCT trip_id) FROM m),
        'inviteLink', (SELECT count(*) FROM lt WHERE invite_token_hash IS NOT NULL),
        'budget', (SELECT count(*) FROM tb),
        'personalBudget', (
          SELECT count(DISTINCT trip_id) FROM trip_personal_budgets
          WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
        ),
        'privateSchedule', (SELECT count(DISTINCT trip_id) FROM s WHERE for_user_id IS NOT NULL),
        'expenses', (SELECT count(DISTINCT trip_id) FROM b WHERE spent),
        'lodging', (
          SELECT count(DISTINCT trip_id) FROM trip_bases
          WHERE trip_id IN (SELECT id FROM lt) AND created_at < (SELECT cutoff FROM c)
            AND place_id IS NOT NULL
        )
      ),
      'tripLength', (
        SELECT json_agg(json_build_object('days', k.days, 'trips', COALESCE(x.n, 0)) ORDER BY k.ord)
        FROM (VALUES (1, '1'), (2, '2-3'), (3, '4-7'), (4, '8-14'), (5, '15+')) AS k(ord, days)
        LEFT JOIN (SELECT days, count(*) AS n FROM lengths GROUP BY days) x ON x.days = k.days
      ),
      'tripCountries', COALESCE((
        SELECT json_agg(json_build_object('countryPlaceId', country_place_id, 'trips', n) ORDER BY n DESC, country_place_id NULLS LAST)
        FROM (SELECT country_place_id, count(*) AS n FROM trip_countries GROUP BY country_place_id) x
      ), '[]'::json),
      'placeRegions', COALESCE((
        SELECT json_agg(json_build_object('countryPlaceId', country_place_id, 'regionPlaceId', region_place_id, 'places', n))
        FROM (SELECT country_place_id, region_place_id, count(*) AS n FROM p GROUP BY 1, 2) x
      ), '[]'::json),
      'placeCategories', COALESCE((
        SELECT json_agg(json_build_object('category', category, 'places', n) ORDER BY n DESC, category)
        FROM (SELECT category, count(*) AS n FROM p GROUP BY category) x
      ), '[]'::json),
      'budgetSetup', COALESCE((
        SELECT json_agg(json_build_object('mode', mode, 'currency', currency, 'trips', n) ORDER BY n DESC, mode, currency)
        FROM (SELECT mode, currency, count(*) AS n FROM tb GROUP BY mode, currency) x
      ), '[]'::json),
      'funnel', COALESCE((
        SELECT json_agg(json_build_object(
          'month', month, 'signedUp', signed_up, 'createdTrip', created_trip,
          'addedPlace', added_place, 'addedMember', added_member
        ) ORDER BY month)
        FROM (
          SELECT month, count(*) AS signed_up,
            count(*) FILTER (WHERE created_trip) AS created_trip,
            count(*) FILTER (WHERE added_place) AS added_place,
            count(*) FILTER (WHERE added_member) AS added_member
          FROM cohorts GROUP BY month
        ) x
      ), '[]'::json)
    ) AS stats`);
  return result.rows[0].stats;
}

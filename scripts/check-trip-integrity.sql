-- 최신 마이그레이션을 적용한 DB의 독립된 세션에서 파일 전체를 실행한다.
-- 항목마다 의심되는 행 수만 반환한다. 한 행이 여러 항목에 잡힐 수 있다.
-- 개인 예산은 통화가 바뀌어도 옛 통화를 보존하므로 지출 통화 검사에서 제외한다.
BEGIN READ ONLY;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

WITH participants AS (
  SELECT id AS trip_id, user_id FROM trips
  UNION ALL
  SELECT trip_id, user_id FROM trip_members
),
money AS (
  SELECT
    count(*) FILTER (WHERE b.trip_id <> s.trip_id) AS expense_other_trip,
    count(*) FILTER (WHERE t.trip_id IS NULL) AS expense_without_budget,
    count(*) FILTER (WHERE
      (b.estimate_amount IS NULL) <> (b.estimate_currency IS NULL)
      OR (b.actual_amount IS NULL) <> (b.actual_currency IS NULL)
      OR (t.trip_id IS NOT NULL AND (
        (b.estimate_currency IS NOT NULL
          AND b.estimate_currency IS DISTINCT FROM t.currency
          AND b.estimate_currency IS DISTINCT FROM t.local_currency)
        OR (b.actual_currency IS NOT NULL
          AND b.actual_currency IS DISTINCT FROM t.currency
          AND b.actual_currency IS DISTINCT FROM t.local_currency)
      ))
    ) AS expense_invalid_currency,
    count(*) FILTER (WHERE b.owner_user_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM participants p
      WHERE p.trip_id = b.trip_id AND p.user_id = b.owner_user_id
    )) AS expense_owner_outside_trip,
    count(*) FILTER (WHERE b.owner_user_id IS NULL AND s.for_user_id IS NOT NULL)
      AS shared_expense_on_private_schedule,
    count(*) FILTER (WHERE b.owner_user_id <> s.for_user_id AND NOT EXISTS (
      SELECT 1 FROM schedule_item_people p
      WHERE p.schedule_item_id = s.id AND p.user_id = b.owner_user_id
    )) AS expense_on_hidden_schedule
  FROM budget_items b
  LEFT JOIN schedule_items s ON s.id = b.schedule_item_id
  LEFT JOIN trip_budgets t ON t.trip_id = b.trip_id
)
SELECT money.*,
  (SELECT count(*) FROM trips t JOIN trip_members m
    ON m.trip_id = t.id AND m.user_id = t.user_id) AS owner_also_member,
  (SELECT count(*) FROM trip_personal_budgets b WHERE NOT EXISTS (
    SELECT 1 FROM participants p
    WHERE p.trip_id = b.trip_id AND p.user_id = b.user_id
  )) AS personal_budget_owner_outside_trip,
  (SELECT count(*) FROM schedule_items s
    WHERE s.for_user_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM participants p
      WHERE p.trip_id = s.trip_id AND p.user_id = s.for_user_id
    )) AS schedule_owner_outside_trip,
  (SELECT count(*) FROM schedule_items s JOIN places p ON p.id = s.place_id
    WHERE p.trip_id <> s.trip_id) AS schedule_place_other_trip,
  (SELECT count(*) FROM trip_bases b JOIN places p ON p.id = b.place_id
    WHERE p.trip_id <> b.trip_id) AS base_place_other_trip
FROM money;

ROLLBACK;

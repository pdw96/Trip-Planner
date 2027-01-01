-- 첫 정리 작업 전에 독립 세션에서 실행한다. 문의 내용과 사용자 식별자는 반환하지 않는다.
BEGIN READ ONLY;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

SELECT count(*) AS expired_inquiries
FROM public.inquiries
WHERE answered_at IS NOT NULL
  AND (answered_at AT TIME ZONE 'Asia/Seoul') + interval '1 year'
    <= (now() AT TIME ZONE 'Asia/Seoul');

ROLLBACK;

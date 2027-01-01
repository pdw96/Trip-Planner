-- 새 인스턴스에 Cloud SQL Auth Proxy로 접속해 postgres로 실행한다.
-- psql -X -v ON_ERROR_STOP=1 -v project_id=... -d trip_planner_staging -f bootstrap.sql
BEGIN;
SELECT set_config('trip.bootstrap_project', :'project_id', true);
DO $bootstrap$
DECLARE
  project text := current_setting('trip.bootstrap_project');
  app text := 'trip-isolated-staging@' || project || '.iam';
BEGIN
  IF current_user <> 'postgres' OR current_database() <> 'trip_planner_staging'
     OR current_setting('server_version_num')::int / 10000 <> 18
     OR project !~ '^[a-z][a-z0-9-]{4,28}[a-z0-9]$'
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app AND rolcanlogin)
     OR EXISTS (SELECT 1 FROM pg_database WHERE datname = 'trip_planner')
     OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle')
     OR EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public')
     OR pg_has_role('postgres', app, 'MEMBER') AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = 'postgres')
  THEN
    RAISE EXCEPTION 'Expected empty isolated staging database and matching IAM role';
  END IF;
  EXECUTE format('GRANT %I TO postgres', app);
  EXECUTE format('ALTER DATABASE trip_planner_staging OWNER TO %I', app);
  EXECUTE format('ALTER SCHEMA public OWNER TO %I', app);
  GRANT CONNECT ON DATABASE trip_planner_staging TO cloudsqlsuperuser;
  REVOKE CONNECT ON DATABASE trip_planner_staging FROM PUBLIC;
  EXECUTE format('ALTER ROLE %I CONNECTION LIMIT 5', app);
  EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', app, '15s');
  EXECUTE format('REVOKE %I FROM postgres', app);
END
$bootstrap$;
COMMIT;

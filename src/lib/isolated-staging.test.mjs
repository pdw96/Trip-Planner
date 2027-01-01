import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDbConnection } from "./db-connect.ts";
import { resolveMigrationTarget } from "./db-target.ts";

const env = {
  VERCEL_ENV: "preview",
  VERCEL_TARGET_ENV: "staging",
  DB_CONNECTION: "cloudsql",
  STAGING_DB_TARGET: "fixture-stage:123456789",
  CLOUD_SQL_INSTANCE: "fixture-stage:asia-northeast3:trip-planner-staging",
  CLOUD_SQL_DATABASE: "trip_planner_staging",
  CLOUD_SQL_IAM_USER: "trip-isolated-staging@fixture-stage.iam",
  GCP_SERVICE_ACCOUNT_EMAIL:
    "trip-isolated-staging@fixture-stage.iam.gserviceaccount.com",
  GCP_WIF_AUDIENCE:
    "//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/trip-staging/providers/vercel-staging",
};

test("독립 시험 DB의 빌드와 런타임은 같은 대상을 사용한다", () => {
  const target = resolveMigrationTarget(env, "deploy");
  assert.equal(target.staging, true);
  assert.deepEqual(target.connection, resolveDbConnection(env, "runtime"));
});

test("일부만 전환된 시험 DB와 운영 환경·공유 인스턴스·URL 연결은 거절한다", () => {
  for (const change of [
    { VERCEL_ENV: "production" },
    { VERCEL_TARGET_ENV: "preview" },
    { DB_CONNECTION: "url", DATABASE_URL: "postgres://localhost/test" },
    { CLOUD_SQL_INSTANCE: "fixture-stage:asia-northeast3:trip-planner" },
    { CLOUD_SQL_DATABASE: "other_staging" },
    { CLOUD_SQL_IAM_USER: "other@fixture-stage.iam" },
    {
      GCP_SERVICE_ACCOUNT_EMAIL: "other@fixture-stage.iam.gserviceaccount.com",
    },
    {
      GCP_WIF_AUDIENCE: env.GCP_WIF_AUDIENCE.replace("123456789", "123456788"),
    },
    { STAGING_DB_TARGET: "other-stage:123456789" },
    ...Object.keys(env).map((key) => ({ [key]: undefined })),
  ]) {
    const mixed = { ...env, ...change };
    for (const purpose of ["runtime", "deploy"])
      assert.throws(() => resolveDbConnection(mixed, purpose), /독립 시험 DB/);
    if (mixed.VERCEL_ENV === "preview" && mixed.VERCEL_TARGET_ENV === "staging")
      assert.throws(() => resolveMigrationTarget(mixed, "deploy"));
  }
});

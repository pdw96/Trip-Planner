// 시험 DB 용 보조 함수(#292). pg client 를 받는다. 트랜잭션·잠금은 부르는 쪽이 잡는다.
import { STAGING_ACCOUNTS } from "../src/lib/staging.ts";

// 스키마 초기화나 마이그레이션보다 먼저 실제 연결의 대상과 소유권을 확인한다.
export async function verifyIsolatedStaging(client, user) {
  const { rows } = await client.query(
    `SELECT current_database() = 'trip_planner_staging'
      AND current_user = $1
      AND current_setting('server_version_num')::int / 10000 = 18
      AND pg_get_userbyid(datdba) = current_user
      AND NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'trip_planner')
      AS isolated
     FROM pg_database WHERE datname = current_database()`,
    [user],
  );
  if (rows[0]?.isolated !== true)
    throw new Error("독립 시험 DB의 대상 또는 소유권이 다릅니다.");
}

// 시험 DB 와 로컬 개발 DB 를 빈 스키마로 되돌린다(db-reset-dev.mjs 와 같은 네 문장).
export async function resetSchemas(client) {
  await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
  await client.query("DROP SCHEMA IF EXISTS public CASCADE");
  await client.query("CREATE SCHEMA public AUTHORIZATION pg_database_owner");
  await client.query("GRANT USAGE ON SCHEMA public TO PUBLIC");
}

// 시험 계정 A·B 를 넣는다(이미 있으면 그대로 둔다).
export async function seedStagingAccounts(client) {
  for (const account of STAGING_ACCOUNTS) {
    await client.query(
      'insert into "user" (id, name, email, email_verified) values ($1, $2, $3, true) on conflict (id) do nothing',
      [account.id, account.name, account.email],
    );
  }
}

// 시험 DB 용 보조 함수(#292). pg client 를 받는다. 트랜잭션·잠금은 부르는 쪽이 잡는다.
import { STAGING_ACCOUNTS } from "../src/lib/staging.ts";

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

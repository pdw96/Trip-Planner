import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { createPool, resolveDbConnection } from "@/lib/db-connect";
import { lazyProxy } from "@/lib/lazy-proxy";
import * as schema from "./schema";

// 프로덕션은 연결 설정이 없으면 빌드에서 멈춘다. 그래야 옛 배포가 계속 돈다.
// 연결은 DB_CONNECTION(url 기본 = DATABASE_URL, cloudsql = Cloud SQL 커넥터)으로 고른다(#146, src/lib/db-connect.ts).
if (process.env.VERCEL_ENV === "production") {
  resolveDbConnection(process.env, "runtime");
}

// 서버리스라 함수 인스턴스당 연결을 작게 두고 쉬는 연결은 닫는다.
const POOL = {
  max: 2,
  idleTimeoutMillis: 5000,
  connectionTimeoutMillis: 10000,
};

function createDb() {
  const pool = createPool(resolveDbConnection(process.env, "runtime"), POOL);
  // Vercel 함수가 멈추기 전에 쉬는 연결을 정리하게 한다(Fluid compute).
  if (process.env.VERCEL) attachDatabasePool(pool);
  return drizzle({ client: pool, schema });
}

// 그 밖(프리뷰 빌드 등)은 처음 쿼리할 때 확인한다. 프리뷰는 DB 연결 설정을 받지 않는다(#154).
export const db = lazyProxy(createDb);

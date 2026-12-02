import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { lazyProxy } from "@/lib/lazy-proxy";
import * as schema from "./schema";

const MISSING = "DATABASE_URL is not set";

// 프로덕션은 접속 정보가 없으면 빌드에서 멈춘다. 그래야 옛 배포가 계속 돈다.
if (process.env.VERCEL_ENV === "production" && !process.env.DATABASE_URL) {
  throw new Error(MISSING);
}

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(MISSING);
  }
  return drizzle({ client: neon(url), schema });
}

// 그 밖(프리뷰 빌드 등)은 처음 쿼리할 때 확인한다. 프리뷰는 DATABASE_URL 을 받지 않는다(#154).
export const db = lazyProxy(createDb);

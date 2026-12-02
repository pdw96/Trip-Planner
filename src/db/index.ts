import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { lazyProxy } from "@/lib/lazy-proxy";
import * as schema from "./schema";

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return drizzle({ client: neon(url), schema });
}

// 접속 정보 확인은 처음 쿼리할 때 한다. 프리뷰 빌드는 DATABASE_URL 을 받지 않는다(#154).
export const db = lazyProxy(createDb);

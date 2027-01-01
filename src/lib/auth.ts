import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { isStaging, stagingLoginEnabled } from "@/lib/staging";
import { stagingLogin } from "@/lib/staging-login-plugin";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  // 세션과 회원을 한 문장에서 읽는다. 요청 간 세션 캐시는 사용하지 않는다.
  advanced: { database: { joins: true } },
  socialProviders: {
    google: {
      // 시험 서버는 Google 열쇠 없이 시험 계정만 쓴다. 등록하면 "missing clientId" 경고가 계속 남는다(#343).
      // 그 밖의 환경은 열쇠가 빠지면 경고가 보여야 하므로 그대로 등록한다.
      enabled: !isStaging(process.env),
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  // 새 로그인 세션에 IP 주소·브라우저 정보(User-Agent)를 저장하지 않는다(#194 설계 §5.1). 앱은 이 값을 읽지 않는다.
  // - Better Auth 는 create.before 가 { data } 모양을 돌려줄 때만 반영하고 다른 모양은 오류 없이 무시한다(db/with-hooks).
  //   기본값이 빈 문자열이라 null 로 비운다 — 정리 기록의 "비운 수"가 0 이 되어야 저장 중단을 확인할 수 있다.
  // - advanced.ipAddress.disableIpTracking 은 쓰지 않는다. 로그인 시도 제한(rate limit)까지 꺼진다.
  // - 이미 저장된 값과 배포가 바뀌는 몇 분 동안 옛 코드가 넣은 값은 매시간 정리(/api/internal/purge)가 비운다.
  //   이 변경 이전 배포로 되돌리면(Instant Rollback) 훅·정리 예약·정리 주소가 모두 사라져 다시 저장되니 되돌리지 않는다
  //   (처리방침 새 판 시행 때 docs/status.md 롤백 금지선에 적는다).
  databaseHooks: {
    session: {
      create: {
        before: async () => ({ data: { ipAddress: null, userAgent: null } }),
      },
    },
  },
  // 시험 계정 로그인(#292)은 시험 서버 + 긴 비밀번호 + 시험 DB 일 때만 등록한다. 프로덕션에서는 등록되지 않는다(staging.ts).
  // nextCookies 는 항상 마지막 플러그인이어야 합니다.
  plugins: [
    ...(stagingLoginEnabled(process.env) ? [stagingLogin()] : []),
    nextCookies(),
  ],
});

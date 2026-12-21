import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { stagingAccount, stagingLoginEnabled } from "@/lib/staging";
import { keyMatches } from "@/lib/stats-guard";

// 시험 서버 전용 시험 계정 로그인(#292). POST /api/auth/staging-login, 본문 { account: "a" | "b", password }.
// 세션의 curl 은 본문 대신 머리글 x-staging-login-key 로 비밀번호를 줄 수 있다(있으면 머리글이 이긴다).
// auth.ts 는 stagingLoginEnabled 일 때만 이 플러그인을 등록하고, 핸들러도 부를 때마다 다시 확인한다(프로덕션에서는 404).
// 출처 검사·쿠키 서명은 Better Auth 가 맡는다. 비밀번호는 어디에도 기록하지 않는다.
export function stagingLogin() {
  return {
    id: "staging-login",
    endpoints: {
      stagingLogin: createAuthEndpoint(
        "/staging-login",
        // 다른 사이트에서 이 서버로 로그인시키는 요청을 막는다(Better Auth 로그인 엔드포인트와 같은 검사).
        { method: "POST", use: [formCsrfMiddleware] },
        async (ctx) => {
          if (!stagingLoginEnabled(process.env)) {
            throw new APIError("NOT_FOUND");
          }
          const body: unknown = ctx.body;
          const fields =
            typeof body === "object" && body !== null
              ? (body as Record<string, unknown>)
              : {};
          const headerKey = ctx.headers?.get("x-staging-login-key") ?? null;
          const given =
            headerKey ??
            (typeof fields.password === "string" ? fields.password : null);
          if (!keyMatches(given, process.env.STAGING_LOGIN_PASSWORD)) {
            throw new APIError("UNAUTHORIZED", {
              message: "시험 비밀번호가 맞지 않습니다.",
            });
          }
          const account = stagingAccount(fields.account);
          if (!account) {
            throw new APIError("BAD_REQUEST", {
              message: "시험 계정을 고르세요.",
            });
          }
          const user = await ctx.context.internalAdapter.findUserById(
            account.id,
          );
          if (!user) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              message:
                "시험 계정이 없습니다. 시험 서버 빌드 기록의 migrate: 줄을 확인하세요.",
            });
          }
          // auth.ts 의 databaseHooks.session.create.before 를 지나 IP·User-Agent 는 저장되지 않는다.
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
          );
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

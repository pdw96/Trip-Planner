import "server-only";
import { createHash } from "node:crypto";
import { checkRateLimit } from "@vercel/firewall";
import { headers } from "next/headers";
import {
  EXTERNAL_CALL_IDS,
  type ExternalCallKind,
  type LimitAnswer,
  limitDecision,
  limitHeaders,
} from "./external-call-rule";
import { logServerError } from "./server-error";
import { isStaging } from "./staging";

const TIMEOUT_MS = 1000;

// 이 회원이 외부 서비스를 더 불러도 되는지 Vercel 방화벽에 묻고 한 번 센다(#332). 던지지 않는다.
// 권한을 모두 확인한 뒤, 외부 서비스를 부르기 바로 전에 한 번만 부른다(부르지 않을 길에서는 세지 않게).
// 회원 번호는 되돌릴 수 없게 바꾼 값으로만 보내고 로그에는 어느 쪽도 쓰지 않는다. Vercel 밖(로컬·CI)에서는 묻지 않는다.
export async function allowExternalCall(
  kind: ExternalCallKind,
  userId: string,
): Promise<boolean> {
  if (!process.env.VERCEL) return true;
  let answer: LimitAnswer;
  try {
    const cookie = isStaging(process.env)
      ? (await headers()).get("cookie")
      : null;
    const sent = limitHeaders(process.env.BETTER_AUTH_URL, cookie);
    answer = sent
      ? await checkRateLimit(EXTERNAL_CALL_IDS[kind], {
          rateLimitKey: createHash("sha256").update(userId).digest("hex"),
          headers: sent,
          timeout: TIMEOUT_MS,
        })
      : { rateLimited: false, error: "no-base-url" };
  } catch (thrown) {
    answer = { thrown };
  }
  const { allow, log, note } = limitDecision(answer);
  const line = `[limit] ${EXTERNAL_CALL_IDS[kind]} ${note}`;
  if (log === "error") logServerError(line);
  else if (log === "warn") console.warn(line);
  return allow;
}

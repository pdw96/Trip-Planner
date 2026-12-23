// 외부 서비스 호출 횟수 제한(#332)의 규칙. 부르는 곳은 external-call-limit.ts 하나다. 설계 2026-12-23-external-call-limit-design.md.
// 막는 것은 방화벽이 "넘었다"(429)고 답할 때뿐이다. 그 밖(시간 초과·규칙 없음·차단·예외)은 모두 통과시킨다 —
// 제한 장치가 고장 나서 여행 중에 앱이 멈추는 쪽이 더 나쁘다.

// Vercel 방화벽 규칙의 Rate limit ID. 상한은 Vercel 화면에 있다(infra/README.md '외부 호출 횟수 제한').
export const EXTERNAL_CALL_IDS = {
  search: "external-search",
  route: "external-route",
} as const;

export type ExternalCallKind = keyof typeof EXTERNAL_CALL_IDS;

export type LimitAnswer =
  { rateLimited: boolean; error?: string } | { thrown: unknown };

// log 가 "error" 인 것은 고쳐야 할 것(규칙 없음, 보호에 막힘)이라 오류 알림에 잡히게 남긴다.
// note 에는 오류의 이름만 담는다(메시지에는 주소 등이 들어갈 수 있다).
export function limitDecision(answer: LimitAnswer): {
  allow: boolean;
  log: "none" | "warn" | "error";
  note: string;
} {
  if ("thrown" in answer) {
    const { thrown } = answer;
    const name = thrown instanceof Error ? thrown.name : "unknown";
    // 패키지는 뜻밖의 답을 "... status '<id>': 302" 로 던진다. 메시지에서는 이 상태 숫자만 남긴다.
    const status =
      thrown instanceof Error
        ? (/status '[^']*': (\d{3})$/.exec(thrown.message)?.[1] ?? null)
        : null;
    return {
      allow: true,
      log: name === "TimeoutError" ? "warn" : "error",
      note: `확인 실패, 통과 ${status === null ? name : `HTTP ${status}`}`,
    };
  }
  if (answer.error !== undefined) {
    return {
      allow: true,
      log: "error",
      note: `확인 실패, 통과 ${answer.error}`,
    };
  }
  return answer.rateLimited
    ? { allow: false, log: "warn", note: "상한을 넘어 막음" }
    : { allow: true, log: "none", note: "" };
}

// 방화벽에 물을 때 넘기는 머리글. 패키지는 받은 머리글을 모두 다시 보내므로 요청의 머리글을 넘기지 않고 직접 만든다:
// 호스트는 요청이 보낸 값이 아니라 앱 주소에서, 쿠키는 Vercel 로그인 보호를 지나는 _vercel_jwt 하나만(시험 서버).
export function limitHeaders(
  baseUrl: string | undefined,
  cookie: string | null,
): { host: string; cookie?: string } | null {
  if (!baseUrl || !URL.canParse(baseUrl)) return null;
  const { host } = new URL(baseUrl);
  const jwt = cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("_vercel_jwt="));
  return jwt ? { host, cookie: jwt } : { host };
}

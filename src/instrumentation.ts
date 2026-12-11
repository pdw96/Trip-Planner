// 서버 로그에 회원 데이터가 섞이지 않게 console 거르개를 설치한다(#149). 설계: docs/superpowers/specs/2026-12-02-runtime-log-privacy-design.md
// 오류 알림 지표(#263): 처리되지 않은 요청 오류는 onRequestError 가, 우리 코드가 잡은 오류는 logServerError 가 센다
// (src/lib/server-error.ts). 오류 내용은 Next 가 따로 로그에 남기므로 여기서는 세기만 한다.
import type { Instrumentation } from "next";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installLogScrub } = await import("@/lib/log-scrub");
    installLogScrub(console);
    // 지표 모듈을 미리 불러 둔다. 실패해도 거르개는 이미 설치됐고, 세기만 빠진다.
    const { loadErrorMetric } = await import("@/lib/server-error");
    await loadErrorMetric();
  }
}

export const onRequestError: Instrumentation.onRequestError = async () => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { countServerError } = await import("@/lib/server-error");
  countServerError();
};

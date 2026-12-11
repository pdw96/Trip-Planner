// 서버 로그에 회원 데이터가 섞이지 않게 console 거르개를 설치한다(#149). 설계: docs/superpowers/specs/2026-12-02-runtime-log-privacy-design.md
// console.error 마다 Vercel 사용자 지정 지표 app.server_error 에 1을 남긴다(속성 없음). 운영자가 이 지표와 5xx 에 건
// 모니터가 배포 뒤 오류 알림을 보낸다(#263, docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md).
// Vercel 밖(로컬·CI)에서는 metric 이 아무것도 하지 않는다.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ installLogScrub }, { metric }] = await Promise.all([
      import("@/lib/log-scrub"),
      import("@vercel/functions"),
    ]);
    installLogScrub(console, {
      onError: () => metric("app.server_error", 1),
    });
  }
}

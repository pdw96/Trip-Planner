// 서버 로그에 회원 데이터가 섞이지 않게 console 거르개를 설치한다(#149). 설계: docs/superpowers/specs/2026-12-02-runtime-log-privacy-design.md
import { installLogScrub } from "@/lib/log-scrub";

export function register(): void {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    installLogScrub(console);
  }
}

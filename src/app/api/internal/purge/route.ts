import { runPurge } from "@/db/queries/purge";
import { bearerToken, keyMatches } from "@/lib/stats-guard";

// 만료 세션 정리(#194 설계 §5.2). Vercel Cron 이 매시간 17분(vercel.json "17 * * * *", 식은 UTC 기준이지만 매시간이라
// 시간대와 상관없다)에 GET 으로 부르고, 프로젝트에 CRON_SECRET 이 있으면 Authorization: Bearer <CRON_SECRET> 를 붙인다.
// 로그인한 사람이 아니라 기계가 부르는 주소라 getCurrentUser() 대신 그 열쇠를 비교한다(CLAUDE.md 예외).
// 틀리거나 열쇠가 설정되지 않았으면 DB 에 닿기 전에 404 로 주소가 있는지도 알리지 않는다.
// 응답에는 지운·비운 개수만 있다(회원 내용 없음). 같은 실행이 두 번 와도 두 번째는 0건과 기록 한 행뿐이다.
export async function GET(request: Request) {
  if (
    !keyMatches(
      bearerToken(request.headers.get("authorization")),
      process.env.CRON_SECRET,
    )
  ) {
    return new Response(null, { status: 404 });
  }
  const result = await runPurge();
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

// Next 가 만드는 기본 OPTIONS(204, Allow 머리글)로 주소가 드러나지 않게 한다.
export function OPTIONS() {
  return new Response(null, { status: 404 });
}

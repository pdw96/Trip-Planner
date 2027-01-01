import { projectSnapshot } from "@/app/trips/[id]/saved-data";
import { getTripPatch } from "@/db/queries/trip-detail";
import { getCurrentUser } from "@/lib/session";

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
// 이미 열려 있는 여행의 일정 상태와 지갑만 갱신한다. 접근과 개인별 공개 범위는 매번 DB가 판단한다.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return json(null, 401);
  const { id } = await params;
  const detail = await getTripPatch(user.id, id);
  if (!detail) return json(null, 404);
  return json(projectSnapshot(user.id, detail));
}

import "server-only";
import { createHash } from "node:crypto";
import { getTripPatch } from "@/db/queries/trip-detail";
import type { BudgetLine } from "@/lib/budget";
import { loadBudget, toPanelBudget } from "./budget-data";

type Detail = NonNullable<Awaited<ReturnType<typeof getTripPatch>>>;

// 화면에 남겨 두는 부분의 식별자. 인증·인가에는 사용하지 않는다.
export function viewScope(userId: string, detail: Detail) {
  const { trip, people, inviteCreatedAt, itemPeople, bases, structure } =
    detail;
  return createHash("sha256")
    .update(
      JSON.stringify([
        userId,
        trip,
        people,
        inviteCreatedAt,
        itemPeople,
        bases,
        structure,
      ]),
    )
    .digest("base64url");
}

function money(line?: BudgetLine | null) {
  return line ? { estimate: line.estimate, actual: line.actual } : null;
}

// 저장은 이미 커밋됐다. 재조회 실패를 저장 실패로 돌려 재시도시키지 않는다.
export async function savedData(userId: string, tripId: string) {
  try {
    const detail = await getTripPatch(userId, tripId);
    if (!detail) return null;
    return projectSnapshot(userId, detail);
  } catch {
    return null;
  }
}
export type SavedData = Awaited<ReturnType<typeof savedData>>;

export function projectSnapshot(userId: string, detail: Detail) {
  const loaded = loadBudget(detail, userId);
  const budget = toPanelBudget(
    loaded,
    detail.trip,
    detail.people.some((p) => p.userId !== userId),
  );
  const rows = Object.fromEntries(
    detail.items.map(({ id, done }) => {
      const lines = loaded?.bySchedule.get(id);
      return [
        id,
        {
          done,
          money: { shared: money(lines?.shared), mine: money(lines?.mine) },
        },
      ] as const;
    }),
  );
  return { scope: viewScope(userId, detail), budget, rows };
}

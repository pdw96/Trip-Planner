import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { cardClass, emptyStateClass, subTitleClass } from "@/app/ui/styles";
import { type Spent, sumSpent } from "@/lib/budget";
import { getCurrentUser } from "@/lib/session";
import { formatShortRange, todayInSeoul } from "@/lib/trip-dates";
import { withNames } from "@/lib/trip-people";
import { type ListedTrip, loadTripLists } from "../../trip-lists";
import { isSolo, loadSpent } from "../spent";
import { SpentLines } from "../spent-lines";

// 내가 쓴 돈(#127 설계 §5): 다녀온 여행(추억)의 실제 지출을 연도별·여행별로, 내 돈과 모임 돈을 나눠 보인다.
export default function SpentPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2">
        <Link href="/mine" className="w-fit text-sm text-sub">
          ‹ 내 여행
        </Link>
        <h1 className="text-2xl font-bold">내가 쓴 돈</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <SpentContent />
      </Suspense>
    </main>
  );
}

async function SpentContent() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const today = todayInSeoul();
  const { memories } = await loadTripLists(user.id, today);

  if (memories.length === 0) {
    return (
      <p className="text-sm text-sub">
        다녀온 여행이 아직 없어요. 여행이 끝나면 여기에 모여요.
      </p>
    );
  }

  const { byTrip, forTotals, skippedCopies } = await loadSpent(
    user.id,
    memories.flatMap((group) => group.trips),
  );
  if (byTrip.size === 0) {
    return (
      <div className={emptyStateClass}>
        <p className="font-semibold">적은 실제 지출이 아직 없어요</p>
        <p className="text-sm text-sub">
          다녀온 여행의 예산에 실제로 쓴 금액을 적으면 여기에 모여요.
        </p>
        <div className="flex flex-col gap-1 text-[12.5px] text-sub">
          <HowToEnter />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <section className={`${cardClass} flex flex-col gap-1.5`}>
        <h2 className={subTitleClass}>모두</h2>
        <SpentLines totals={sumSpent(forTotals.values())} />
      </section>
      {memories.map((group) => (
        <section key={group.year} className="flex flex-col gap-2">
          <h2 className={subTitleClass}>{group.year}년</h2>
          <SpentLines
            totals={sumSpent(
              group.trips.flatMap((trip) => forTotals.get(trip.id) ?? []),
            )}
          />
          <ul className="flex flex-col border-b border-rule">
            {group.trips.map((trip) => (
              <SpentRow
                key={trip.id}
                trip={trip}
                today={today}
                spent={byTrip.get(trip.id) ?? null}
              />
            ))}
          </ul>
        </section>
      ))}
      <footer className="flex flex-col gap-1 text-[12.5px] text-sub">
        <HowToEnter />
        <p>
          다녀온 여행에 적은 실제 지출만 세요. 혼자 간 여행은 모두 내 돈으로
          세요.
        </p>
        <p>모임 돈은 함께 쓴 금액 전체예요. 내 몫으로 나눈 금액이 아니에요.</p>
        {skippedCopies && (
          <p>
            같은 여행의 떼어 낸 기록이 따로 있으면 모임 돈은 합계에 한 번만
            더해요.
          </p>
        )}
      </footer>
    </div>
  );
}

// 이 화면은 모아 보이기만 해서 어디서 적는지 알린다. 새 여행의 방식(모임 통장)에는 내 돈 칸이 없고, 방식은 주인만 바꾼다.
function HowToEnter() {
  return (
    <>
      <p>
        금액은 여행 화면 맨 아래의 [+ 지출]에서 &lsquo;실제 지출&rsquo; 칸에
        적어요. 예산을 먼저 정해야 보여요.
      </p>
      <p>
        함께 간 여행에서 내 돈을 따로 적으려면 여행 주인이 예산 설정에서 방식을
        &lsquo;둘 다&rsquo;나 &lsquo;각자&rsquo;로 바꿔요.
      </p>
    </>
  );
}

function SpentRow({
  trip,
  today,
  spent,
}: {
  trip: ListedTrip;
  today: string;
  spent: Spent | null;
}) {
  const who = isSolo(trip) ? "혼자" : withNames(trip.people);
  return (
    <li className="border-t border-rule">
      <Link
        href={`/trips/${trip.id}`}
        className="-mx-2 flex flex-col gap-1 rounded-[10px] px-2 py-3 transition-colors hover:bg-surface"
      >
        <span className="font-semibold break-words">{trip.title}</span>
        <span className="text-[12.5px] text-sub break-words">
          {formatShortRange(trip.startDate, trip.endDate, today)}
          {who && ` · ${who}`}
        </span>
        {spent ? (
          <SpentLines totals={[spent]} />
        ) : (
          <span className="text-[12.5px] text-sub">
            {/* 떼어 낸 기록은 예산이 없으면 적을 곳이 없다(budget-area). */}
            실제 지출 없음{trip.detachedAt === null && " · 여행을 열어 적기"}
          </span>
        )}
      </Link>
    </li>
  );
}

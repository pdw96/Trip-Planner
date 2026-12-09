import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { emptyStateClass } from "@/app/ui/styles";
import type { VisitedBig, VisitedSummary } from "@/lib/regions";
import { getCurrentUser } from "@/lib/session";
import { todayInSeoul } from "@/lib/trip-dates";
import { pickSelection, type Scope } from "@/lib/visited-select";
import { type ListedTrip, loadTripLists } from "../../trip-lists";
import { Stat } from "../stat";
import { mapLabel, UnitMap } from "./unit-map";
import { UnitPicker } from "./unit-picker";
import { unitMap } from "./visited-view";

// 다녀온 곳(#126 설계 §6.1): 다녀온 여행(추억)의 장소를 국내 시·군 / 해외 나라로 모아 지도와 목록으로 보인다.
// 지역 이름·여행 id 는 이 서버 화면 안에서만 쓰고, 고르기 상자에는 보일 글자만 넘긴다.
type Params = Promise<{
  scope?: string | string[];
  unit?: string | string[];
}>;

export default function VisitedPlacesPage({
  searchParams,
}: {
  searchParams: Params;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2">
        <Link href="/mine" className="w-fit text-sm text-sub">
          ‹ 내 여행
        </Link>
        <h1 className="text-2xl font-bold">다녀온 곳</h1>
      </div>
      <Suspense fallback={<p className="text-sub">불러오는 중…</p>}>
        <VisitedContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const firstOf = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

// 주소의 unit 값: 국내는 큰 단위의 지역 Place ID, 해외는 나라 코드(설계 §6.5).
const unitKey = (scope: Scope, big: VisitedBig) =>
  scope === "kr" ? big.id : big.countryCode;

async function VisitedContent({ searchParams }: { searchParams: Params }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const today = todayInSeoul();
  const [lists, params] = await Promise.all([
    loadTripLists(user.id, today, { visited: true }),
    searchParams,
  ]);

  if (lists.memoryCount === 0) {
    return (
      <p className="text-sm text-sub">
        다녀온 여행이 아직 없어요. 여행이 끝나면 여기에 모여요.
      </p>
    );
  }

  const { visited } = lists;
  const trips = new Map(
    lists.memories.flatMap((g) => g.trips).map((t) => [t.id, t]),
  );
  const { scope, unit } = pickSelection(
    { scope: firstOf(params.scope), unit: firstOf(params.unit) },
    visited.domestic.map((b) => unitKey("kr", b)),
    visited.abroad.map((b) => unitKey("abroad", b)),
  );
  const bigs = scope === "kr" ? visited.domestic : visited.abroad;
  const big = bigs.find((b) => unitKey(scope, b) === unit) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-3 gap-2">
        <Stat label="해외 나라" value={`${visited.abroadCount}곳`} />
        <Stat label="국내 시·군" value={`${visited.domesticCount}곳`} />
        <Stat label="여행" value={`${visited.tripCount}번`} />
      </dl>
      <ScopeSwitch scope={scope} visited={visited} />
      {big ? (
        <BigUnit
          key={big.id}
          big={big}
          bigs={bigs}
          scope={scope}
          trips={trips}
        />
      ) : (
        <div className={emptyStateClass}>
          <p className="text-sm text-sub">
            {scope === "kr"
              ? "국내에서 다녀온 곳이 아직 없어요"
              : "해외에서 다녀온 곳이 아직 없어요"}
          </p>
        </div>
      )}
      <Notes visited={visited} />
    </div>
  );
}

function ScopeSwitch({
  scope,
  visited,
}: {
  scope: Scope;
  visited: VisitedSummary;
}) {
  const tabs: { scope: Scope; text: string }[] = [
    { scope: "kr", text: `국내 ${visited.domesticCount}곳` },
    { scope: "abroad", text: `해외 ${visited.abroadCount}곳` },
  ];
  return (
    <nav
      aria-label="국내·해외"
      className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1"
    >
      {tabs.map((tab) => {
        const current = tab.scope === scope;
        return (
          <Link
            key={tab.scope}
            href={`?scope=${tab.scope}`}
            replace
            scroll={false}
            aria-current={current ? "page" : undefined}
            className={`rounded-[10px] px-3 py-2 text-center text-sm transition-colors ${
              current
                ? "bg-background font-semibold"
                : "text-sub hover:text-foreground"
            }`}
          >
            {tab.text}
          </Link>
        );
      })}
    </nav>
  );
}

async function BigUnit({
  big,
  bigs,
  scope,
  trips,
}: {
  big: VisitedBig;
  bigs: VisitedBig[];
  scope: Scope;
  trips: Map<string, ListedTrip>;
}) {
  const drawing = await unitMap(big);
  const known = big.smalls.filter((s) => s.id !== null);
  const tripCount = big.tripIds.length;
  const summary = big.divisible
    ? `${scope === "kr" ? "시·군" : "광역 지역"} ${known.length}곳 · 여행 ${tripCount}번`
    : `여행 ${tripCount}번`;
  const painted = big.divisible ? known.map((s) => s.name) : [big.name];
  return (
    <section className="flex flex-col gap-4">
      <UnitPicker
        value={unitKey(scope, big)}
        label={scope === "kr" ? "도·광역시" : "나라"}
        options={bigs.map((b) => ({
          value: unitKey(scope, b),
          text: `${b.name} · ${b.tripIds.length}번`,
        }))}
        scope={scope}
      />
      <p className="text-[13.5px] font-semibold">{summary}</p>
      {drawing ? (
        <div className="flex flex-col gap-2">
          <UnitMap drawing={drawing} label={mapLabel(big.name, painted)} />
          <Legend />
        </div>
      ) : (
        // 경계 데이터가 없는 곳: 목록만 보인다(서버 로그는 unitMap 이 남겼다).
        <p className="text-[13px] text-sub">이곳은 아직 지도가 없어요.</p>
      )}
      <ul className="flex flex-col border-b border-rule">
        {big.divisible ? (
          big.smalls.map((small) => (
            <li
              key={`${big.id}:${small.id ?? "unknown"}`}
              className="border-t border-rule"
            >
              {/* 하이드레이션 전에 눌러 펼치면 open 속성이 서버 HTML 과 달라진다. React 는 open 을 다루지 않으니 경고만 끈다. */}
              <details className="group" suppressHydrationWarning>
                <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
                  <UnitRowText name={small.name} count={small.tripIds.length} />
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-sub transition-transform group-open:rotate-90"
                  >
                    ›
                  </span>
                </summary>
                <TripLinks ids={small.tripIds} trips={trips} />
              </details>
            </li>
          ))
        ) : (
          // 안을 못 나누는 큰 단위: 줄 하나를 펼친 모양으로 여행 목록을 바로 보인다.
          <li className="border-t border-rule">
            <div className="flex items-center gap-3 py-3">
              <UnitRowText name={big.name} count={tripCount} />
            </div>
            <TripLinks ids={big.tripIds} trips={trips} />
          </li>
        )}
      </ul>
    </section>
  );
}

function UnitRowText({ name, count }: { name: string; count: number }) {
  return (
    <>
      <span className="min-w-0 flex-1 font-semibold break-words">{name}</span>
      <span className="shrink-0 text-[13.5px] text-sub">{count}번</span>
    </>
  );
}

// "2026. 3." 꼴(여행 시작 달).
function yearMonth(date: string): string {
  const [y, m] = date.split("-");
  return `${y}. ${Number(m)}.`;
}

function TripLinks({
  ids,
  trips,
}: {
  ids: readonly string[];
  trips: Map<string, ListedTrip>;
}) {
  const rows = ids
    .map((id) => trips.get(id))
    .filter((t): t is ListedTrip => t !== undefined)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  return (
    <ul className="flex flex-col pb-2 pl-3">
      {rows.map((trip) => (
        <li key={trip.id}>
          <Link
            href={`/trips/${trip.id}`}
            className="-mx-2 flex flex-col gap-0.5 rounded-[10px] px-2 py-2 transition-colors hover:bg-surface"
          >
            <span className="text-[15px] break-words">{trip.title}</span>
            <span className="text-[12.5px] text-sub">
              {yearMonth(trip.startDate)} ·{" "}
              {trip.people.length > 0 ? `${trip.people.length}명` : "혼자"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// 범례 칸 색은 지도와 같이 땅 색 위에 겹친다(--map-visit-1 이 반투명). Tailwind 가 찾도록 클래스를 그대로 적는다.
function Legend() {
  const items = [
    { text: "1번", fill: "bg-(--map-visit-1)" },
    { text: "2번 넘게", fill: "bg-(--map-visit-2)" },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-4 text-[12.5px] text-sub">
      {items.map((item) => (
        <li key={item.text} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="relative inline-block size-3 overflow-hidden rounded-[3px] bg-(--map-land)"
          >
            <span className={`absolute inset-0 ${item.fill}`} />
          </span>
          {item.text}
        </li>
      ))}
    </ul>
  );
}

function Notes({ visited }: { visited: VisitedSummary }) {
  const { noPlaceTripCount: trips, unknownPlaceCount: places } = visited;
  const skipped =
    trips > 0 && places > 0
      ? `장소가 없는 여행 ${trips}개와 지역을 모르는 장소 ${places}곳은 세지 않았어요.`
      : trips > 0
        ? `장소가 없는 여행 ${trips}개는 세지 않았어요.`
        : places > 0
          ? `지역을 모르는 장소 ${places}곳은 세지 않았어요.`
          : null;
  return (
    <footer className="flex flex-col gap-2 text-[12px] text-sub">
      {skipped && <p className="text-[12.5px]">{skipped}</p>}
      <p>
        지도 데이터: Natural Earth · 통계청 SGIS 행정동 경계(공공누리 제1유형,
        가공: vuski/admdongkor, CC BY 4.0)
      </p>
    </footer>
  );
}

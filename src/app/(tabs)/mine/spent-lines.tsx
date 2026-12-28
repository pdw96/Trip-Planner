import { formatMoney, type Spent } from "@/lib/budget";

// 내 돈·모임 돈 줄(#127). 통화마다 한 묶음, 적은 것이 없는 쪽은 줄을 두지 않는다. 링크 안에도 쓰므로 span 만 쓴다.
export function SpentLines({ totals }: { totals: readonly Spent[] }) {
  const lines = totals.flatMap(({ currency, mine, shared }) => [
    { key: `${currency}-mine`, label: "내 돈", amount: mine, currency },
    { key: `${currency}-shared`, label: "모임 돈", amount: shared, currency },
  ]);
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      {lines.map(
        ({ key, label, amount, currency }) =>
          amount !== null && (
            <span
              key={key}
              className="flex flex-wrap items-baseline gap-x-1.5 text-[12.5px]"
            >
              <span className="text-sub">{label}</span>{" "}
              <span className="font-semibold tabular-nums">
                {formatMoney(amount, currency)}
              </span>
            </span>
          ),
      )}
    </span>
  );
}

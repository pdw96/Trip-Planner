import { Fragment } from "react";
import { lineClass, miniLineDots } from "@/lib/day-line";

// 여행 목록의 짧은 노선(#53 설계 §5.4): 날 수만큼 역, 역 테두리 = 그날 노선 색. 꾸밈이라 화면 읽기에서는 숨긴다.
// 선은 역 사이 토막으로 그린다. 역 안쪽을 비워 두어야 줄에 마우스를 올려 바탕이 바뀌어도 역 안이 같은 색이 된다.
const MAX_DOTS = 14;
// 큰 노선(홈 '다음 여행' 카드)은 하루에 34px 라, 휴대폰 폭(Tailwind sm 640px 미만)에서는 8일까지만 카드 안에 든다
// (360px 화면의 카드 안 폭 290px, "+N" 자리 포함, #281). 넓은 화면은 MAX_DOTS 그대로.
const NARROW_MAX_DOTS_LG = 8;

export function MiniLine({
  dayCount,
  dim = false,
  size = "sm",
}: {
  dayCount: number;
  dim?: boolean;
  size?: "sm" | "lg";
}) {
  const lg = size === "lg";
  const wide = miniLineDots(dayCount, MAX_DOTS);
  // 작은 노선은 폭에 따라 나누지 않는다(360px 목록 줄에 13개 + "+N" 이 들어간다).
  const narrow = lg ? miniLineDots(dayCount, NARROW_MAX_DOTS_LG) : wide;
  const narrowShown = narrow.shown.length;
  const dot = lg ? "size-[18px] border-4" : "size-3 border-[3px]";
  const segment = `shrink-0 bg-rule ${lg ? "h-1.5 w-4" : "h-1 w-2.5"}`;
  return (
    <span
      aria-hidden
      className={`flex w-fit items-center ${dim ? "opacity-55" : ""}`}
    >
      {wide.shown.map((n, i) => {
        // 좁은 화면에서 빠지는 역은 앞 토막과 함께 감춘다.
        const narrowOnly = i >= narrowShown ? "max-sm:hidden" : "";
        return (
          <Fragment key={n}>
            {i > 0 && <span className={`${segment} ${narrowOnly}`} />}
            <span
              className={`shrink-0 rounded-full ${dot} ${lineClass(n, "border")} ${narrowOnly}`}
            />
          </Fragment>
        );
      })}
      {narrow === wide ? (
        <Rest hidden={wide.hidden} segment={segment} />
      ) : (
        <>
          <Rest
            hidden={narrow.hidden}
            segment={segment}
            className="sm:hidden"
          />
          <Rest
            hidden={wide.hidden}
            segment={segment}
            className="max-sm:hidden"
          />
        </>
      )}
    </span>
  );
}

// 그리지 않은 날 수 "+N". className 으로 화면 폭에 따라 하나만 보인다.
function Rest({
  hidden,
  segment,
  className = "",
}: {
  hidden: number;
  segment: string;
  className?: string;
}) {
  if (hidden === 0) return null;
  return (
    <>
      <span className={`${segment} ${className}`} />
      <span className={`pl-1 text-xs text-sub ${className}`}>+{hidden}</span>
    </>
  );
}

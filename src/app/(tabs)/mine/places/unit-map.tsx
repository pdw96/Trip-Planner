import type { MapDrawing, MapFrame, Tone } from "@/lib/geo-svg";

// 다녀온 곳 지도(#126 설계 §6.4): 서버에서 그린 path 글자를 <svg> 로 옮긴다. 클라이언트 JS 없음, 누를 수 없다.
// 색은 globals.css 의 --map-* 변수(다크 모드는 변수만 바뀐다). Tailwind 가 찾도록 클래스 이름을 표로 적는다.
const TONE_FILL: Record<Tone, string> = {
  0: "fill-(--map-land)",
  1: "fill-(--map-visit-1)",
  2: "fill-(--map-visit-2)",
};

// --map-visit-1 은 반투명이라 늘 땅 색 위에 겹쳐 그린다(범례와 같은 색이 되게).
function Fill({ tone, d }: { tone: Tone; d: string }) {
  if (!d) return null;
  return (
    <>
      <path d={d} fillRule="evenodd" className={TONE_FILL[0]} />
      {tone > 0 && (
        <path d={d} fillRule="evenodd" className={TONE_FILL[tone]} />
      )}
      <path
        d={d}
        fillRule="evenodd"
        className="fill-none stroke-(--map-edge)"
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
    </>
  );
}

function Frame({ frame }: { frame: MapFrame }) {
  return (
    <>
      <Fill tone={frame.outline.tone} d={frame.outline.d} />
      {frame.layers.map((layer) => (
        <Fill key={layer.tone} tone={layer.tone} d={layer.d} />
      ))}
      {frame.dots.map((dot, i) => (
        <g
          // 칸 가장자리로 민 점은 좌표가 같을 수 있어 순서를 키에 더한다. 서버에서 한 번 그리는 목록이다.
          // biome-ignore lint/suspicious/noArrayIndexKey: 위 주석
          key={`${i}:${dot.x},${dot.y}`}
        >
          <circle cx={dot.x} cy={dot.y} r={2.5} className={TONE_FILL[0]} />
          {dot.tone > 0 && (
            <circle
              cx={dot.x}
              cy={dot.y}
              r={2.5}
              className={TONE_FILL[dot.tone]}
            />
          )}
        </g>
      ))}
      {frame.labels.map((label) => (
        <text
          key={`${label.x},${label.y},${label.text}`}
          x={label.x}
          y={label.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={12}
          fontWeight={600}
          paintOrder="stroke"
          strokeWidth={2}
          strokeOpacity={0.7}
          strokeLinejoin="round"
          className="fill-foreground stroke-background"
        >
          {label.text}
        </text>
      ))}
    </>
  );
}

// "강릉·속초를 칠함": 마지막 글자에 받침이 있으면 "을", 없으면 "를".
function objectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "을";
  return code % 28 === 0 ? "를" : "을";
}

export function mapLabel(name: string, painted: readonly string[]): string {
  if (painted.length === 0) return `${name} 지도`;
  const names = painted.join("·");
  return `${name} 지도, ${names}${objectParticle(names)} 칠함`;
}

export function UnitMap({
  drawing,
  label,
}: {
  drawing: MapDrawing;
  label: string;
}) {
  const { main, inset } = drawing;
  return (
    <div className="overflow-hidden rounded-[14px] bg-(--map-sea)">
      <svg
        role="img"
        aria-label={label}
        viewBox={`${main.x} ${main.y} ${main.w} ${main.h}`}
        className="block h-auto w-full"
      >
        <Frame frame={main} />
        {inset && (
          <>
            <rect
              x={inset.x}
              y={inset.y}
              width={inset.w}
              height={inset.h}
              className="fill-(--map-sea) stroke-(--map-edge)"
              strokeWidth={1.5}
            />
            <Frame frame={inset} />
          </>
        )}
      </svg>
    </div>
  );
}

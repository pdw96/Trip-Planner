import { lineClass } from "@/lib/day-line";

// 지도 칸이 그리는 핀·선의 모양과 핀 그림. Google 지도(trip-map-canvas)와 카카오 지도(kakao-map-canvas, #287)가 같이 쓴다.
// 지도 라이브러리를 import 하지 않는다(국내 여행 화면이 Google 지도 모듈을 끌어오지 않게).

export type LatLngLiteral = { lat: number; lng: number };

export type MapPin = {
  key: string;
  placeId: string;
  position: LatLngLiteral;
  // 핀 안 글자: 번호("1", "1·3") 또는 종류 그림(🏨 등).
  text: string;
  kind: "base" | "stop" | "place";
  title: string;
  // 번호 핀(stop)의 N일차. 핀 바탕이 그날 노선 색이다(#53 §5.6).
  dayNumber: number | null;
};

// route: 경로 선(실선). 인코딩 폴리라인(encodedPath)을 그린다(Google 은 Routes 의 것, 카카오는 대중교통 좌표를 인코딩한 것, #287 ③). straight: 직선 점선(직선 구간·실패·기다리는 중).
// faint: 전체 보기에서 기준점 → 각 장소의 옅은 직선.
export type MapLine = {
  key: string;
  style: "route" | "straight" | "faint";
  path: LatLngLiteral[];
  encodedPath?: string;
  // route·straight 선의 N일차(선 색 = 그날 노선 색).
  dayNumber: number | null;
};

// 지도가 처음 보일 곳(핀이 없을 때). 서울 시청.
export const FALLBACK_CENTER: LatLngLiteral = { lat: 37.5665, lng: 126.978 };

// 핀이 겹칠 때 위에 오는 순서: 강조한 핀 > 숙소 핀 > 나머지.
export function pinZIndex(pin: MapPin, highlighted: boolean): number {
  return highlighted ? 1000 : pin.kind === "base" ? 500 : 1;
}

export function PinBody({
  pin,
  highlighted,
}: {
  pin: MapPin;
  highlighted: boolean;
}) {
  const ring = highlighted
    ? "ring-4 ring-foreground scale-125"
    : "ring-2 ring-background";
  if (pin.kind === "stop") {
    return (
      <span
        className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-sm font-bold text-on-line shadow ${lineClass(pin.dayNumber ?? 1, "bg")} ${ring}`}
      >
        {pin.text}
      </span>
    );
  }
  return (
    <span
      className={`flex size-8 items-center justify-center rounded-full bg-background text-base shadow ${ring}`}
    >
      {pin.text}
    </span>
  );
}

// 카카오 대중교통 경로 응답(#287 ③)을 하루 동선의 구간 결과(leg-display.ts 의 LegResult 와 같은 모양)로 바꾼다.
// 공식 문서: https://developers.kakao.com/docs/latest/ko/kakaomap/rest-api (대중교통 경로 조회).
// 출발 시각 인자가 없는 API 라 시각과 상관없는 결과다. 경로 좌표는 encode(인코딩 폴리라인)로 짧게 싣는다.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다(타입도 되풀이한다. 시험이 legText 로 모양을 확인한다).

type Point = { lat: number; lng: number };

export type KakaoLegResult =
  | {
      kind: "transit";
      transit: {
        durationSeconds: number;
        lineName: string | null;
        vehicle: string | null;
        transfers: number;
        polyline: string | null;
      };
    }
  | {
      kind: "walk";
      walk: { durationSeconds: number; polyline: string | null };
      notice: null;
    }
  | { kind: "straight"; notice: null }
  | { kind: "failed" };

// 경로가 없다는 답(출발·도착 근처 정류장 없음, 같은 곳, 결과 없음)은 직선 거리로 둔다.
const NO_ROUTE = new Set([
  "NO_RESULTS",
  "EQUAL_POINTS",
  "STARTNODES_NULL",
  "ENDNODES_NULL",
]);
const TRANSIT_STEP = new Set(["BUS", "SUBWAY"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function seconds(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

// points 는 [x(경도), y(위도)] 쌍. 한국 밖이거나 숫자가 아니면 버리고, 단계 경계에서 겹치는 점은 하나로.
function stepPoints(step: Record<string, unknown>, into: Point[]): void {
  const path = isRecord(step.path) ? step.path.points : null;
  if (!Array.isArray(path)) return;
  for (const pair of path) {
    if (!Array.isArray(pair) || pair.length < 2) continue;
    const [lng, lat] = pair;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) continue;
    const last = into[into.length - 1];
    if (last && last.lat === lat && last.lng === lng) continue;
    into.push({ lat, lng });
  }
}

export function parseKakaoTransit(
  body: unknown,
  encode: (points: readonly Point[]) => string,
): KakaoLegResult {
  if (!isRecord(body)) return { kind: "failed" };
  const status = body.status;
  if (typeof status === "string" && NO_ROUTE.has(status)) {
    return { kind: "straight", notice: null };
  }
  if (status !== "OK" || !Array.isArray(body.routes)) return { kind: "failed" };
  const route = body.routes[0];
  if (!isRecord(route) || !isRecord(route.properties)) {
    return { kind: "straight", notice: null };
  }
  const durationSeconds = seconds(route.properties.totalTime);
  if (durationSeconds === null || !Array.isArray(route.steps)) {
    return { kind: "failed" };
  }
  const points: Point[] = [];
  const rides: { lineName: string | null; vehicle: string }[] = [];
  for (const step of route.steps) {
    if (!isRecord(step)) continue;
    stepPoints(step, points);
    const props = isRecord(step.properties) ? step.properties : {};
    const type = typeof props.type === "string" ? props.type : "";
    if (!TRANSIT_STEP.has(type)) continue;
    const vehicles = Array.isArray(props.vehicles) ? props.vehicles : [];
    const first = isRecord(vehicles[0]) ? vehicles[0] : {};
    rides.push({ lineName: str(first.name), vehicle: type });
  }
  const polyline = points.length >= 2 ? encode(points) : null;
  if (rides.length === 0) {
    return { kind: "walk", walk: { durationSeconds, polyline }, notice: null };
  }
  const reported = route.properties.transfers;
  const transfers =
    typeof reported === "number" && Number.isInteger(reported) && reported >= 0
      ? reported
      : rides.length - 1;
  return {
    kind: "transit",
    transit: {
      durationSeconds,
      lineName: rides[0].lineName,
      vehicle: rides[0].vehicle,
      transfers,
      polyline,
    },
  };
}

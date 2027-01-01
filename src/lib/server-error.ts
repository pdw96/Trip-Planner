// 배포 뒤 오류 알림용 지표(#263, docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md).
// 우리 코드가 남기는 서버 오류만 Vercel 사용자 지정 지표 app.server_error 에 1씩 센다. 처리되지 않은 요청 오류는
// instrumentation.ts 의 onRequestError 가 센다. console 을 가로채 세지 않는다: Vercel 런타임 안에서는 라이브러리
// 경고(console.warn)도 그 방식에 오류로 세졌다(#266 배포 뒤 확인).
// 서버 오류 지표에는 속성을 붙이지 않는다. 지도 지표에는 고정된 서비스 이름·결과만 쓴다.
// scripts/migrate.mjs 가 db-connect.ts 를 거쳐 이 파일을 불러오므로 "@/" 별칭과 "server-only" 를 쓰지 않는다.

type Metric = typeof import("@vercel/functions").metric;
type Loader = () => Promise<{ metric: Metric }>;

export const SERVER_ERROR_METRIC = "app.server_error";

let metric: Metric | null | undefined;
let loading: Promise<void> | undefined;

/** 지표 모듈을 불러 둔다. 실패하면 세지 않는다(로그는 그대로 남는다). */
export function loadErrorMetric(
  load: Loader = () => import("@vercel/functions"),
): Promise<void> {
  loading ??= load().then(
    (m) => {
      metric = m.metric;
    },
    () => {
      metric = null;
    },
  );
  return loading;
}

function withMetric(record: (send: Metric) => void): void {
  const send = () => {
    try {
      if (metric) record(metric);
    } catch {
      // 지표 때문에 요청 처리가 깨지면 안 된다.
    }
  };
  if (metric === undefined) {
    void loadErrorMetric().then(send);
  } else {
    send();
  }
}

/** 서버 오류 한 건을 센다. 지표가 실패해도 부른 코드는 깨지지 않는다. */
export function countServerError(): void {
  withMetric((send) => send(SERVER_ERROR_METRIC, 1));
}

type MapService =
  | "google.places"
  | "google.routes"
  | "google.geocoding"
  | "kakao.local"
  | "kakao.transit"
  | "naver.search";

// 호출당 지표 이벤트 한 건. 값은 응답 시간(ms), 개수는 count, 오류 수는 outcome=error의 count다.
export function startMapCall(service: MapService): (ok: boolean) => void {
  if (process.env.MAP_API_METRICS !== "1") return () => {};
  const started = performance.now();
  return (ok) => {
    const elapsed = performance.now() - started;
    withMetric((send) =>
      send("app.map_api_ms", elapsed, {
        service,
        outcome: ok ? "ok" : "error",
      }),
    );
  };
}

/** console.error 로 남기고(거르개가 회원 데이터를 지운다, #149) 서버 오류로 센다. 서버 코드의 오류 로그는 이것으로 남긴다. */
export function logServerError(...args: unknown[]): void {
  console.error(...args);
  countServerError();
}

/** 시험용: 모듈 상태를 처음으로 돌린다. */
export function resetErrorMetricForTest(): void {
  metric = undefined;
  loading = undefined;
}

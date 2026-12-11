// 배포 뒤 오류 알림용 지표(#263, docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md).
// 우리 코드가 남기는 서버 오류만 Vercel 사용자 지정 지표 app.server_error 에 1씩 센다. 처리되지 않은 요청 오류는
// instrumentation.ts 의 onRequestError 가 센다. console 을 가로채 세지 않는다: Vercel 런타임 안에서는 라이브러리
// 경고(console.warn)도 그 방식에 오류로 세졌다(#266 배포 뒤 확인).
// 지표에는 속성을 붙이지 않는다 — 오류 글자의 값은 회원 데이터일 수 있다. Vercel 밖(로컬·CI)에서 metric 은 아무것도 하지 않는다.
// scripts/migrate.mjs 가 db-connect.ts 를 거쳐 이 파일을 불러오므로 "@/" 별칭과 "server-only" 를 쓰지 않는다.

type Metric = (name: string, value: number) => void;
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

/** 서버 오류 한 건을 센다. 지표가 실패해도 부른 코드는 깨지지 않는다. */
export function countServerError(): void {
  const send = () => {
    try {
      metric?.(SERVER_ERROR_METRIC, 1);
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

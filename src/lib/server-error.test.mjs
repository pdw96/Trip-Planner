import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  countServerError,
  loadErrorMetric,
  logServerError,
  resetErrorMetricForTest,
  SERVER_ERROR_METRIC,
} from "./server-error.ts";

afterEach(() => resetErrorMetricForTest());

function fakeMetric() {
  const calls = [];
  return { calls, load: async () => ({ metric: (...a) => calls.push(a) }) };
}

test("countServerError: 불러 둔 지표에 1을 속성 없이 남긴다", async () => {
  const m = fakeMetric();
  await loadErrorMetric(m.load);
  countServerError();
  assert.deepEqual(m.calls, [[SERVER_ERROR_METRIC, 1]]);
});

test("loadErrorMetric 실패: 세지 않고 던지지 않는다", async () => {
  await loadErrorMetric(async () => {
    throw new Error("no module");
  });
  assert.doesNotThrow(() => countServerError());
});

test("metric 이 던져도 countServerError 는 던지지 않는다", async () => {
  await loadErrorMetric(async () => ({
    metric: () => {
      throw new Error("ipc");
    },
  }));
  assert.doesNotThrow(() => countServerError());
});

test("logServerError: console.error 로 그대로 남기고 한 번 센다", async (t) => {
  const m = fakeMetric();
  await loadErrorMetric(m.load);
  const logged = [];
  t.mock.method(console, "error", (...a) => logged.push(a));
  logServerError("[x] 실패", 3);
  assert.deepEqual(logged, [["[x] 실패", 3]]);
  assert.equal(m.calls.length, 1);
});

test("console.warn·console.error 를 직접 부르면 세지 않는다", async (t) => {
  const m = fakeMetric();
  await loadErrorMetric(m.load);
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
  console.warn("library warning");
  console.error("library error");
  assert.equal(m.calls.length, 0);
});

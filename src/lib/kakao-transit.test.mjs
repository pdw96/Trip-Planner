import assert from "node:assert/strict";
import { test } from "node:test";
import { parseKakaoTransit } from "./kakao-transit.ts";
import { legText } from "./leg-display.ts";
import { decodePolyline, encodePolyline } from "./polyline.ts";

const step = (type, points, vehicles = []) => ({
  properties: { type, guidance: "안내", vehicles, stops: [] },
  path: { points },
});

const ok = (steps, props = {}) => ({
  status: "OK",
  properties: {
    total: 1,
    landingURL: "https://map.kakao.com/link/by/traffic/x",
  },
  routes: [
    {
      properties: { type: "BUS", totalTime: 2115, transfers: 0, ...props },
      steps,
    },
  ],
});

const parse = (body) => parseKakaoTransit(body, encodePolyline);

test("버스 한 번: 시간·노선·선", () => {
  const result = parse(
    ok([
      step("WALKING", [
        [127.111, 37.394],
        [127.113, 37.3948],
      ]),
      step(
        "BUS",
        [
          [127.113, 37.3948],
          [127.126, 37.419],
        ],
        [{ name: "76", type: "마을" }],
      ),
    ]),
  );
  assert.equal(result.kind, "transit");
  assert.equal(result.transit.durationSeconds, 2115);
  assert.equal(result.transit.lineName, "76");
  assert.equal(result.transit.vehicle, "BUS");
  assert.equal(result.transit.transfers, 0);
  // 단계 경계에서 겹치는 점은 하나로, 위도·경도 순서로 푼다.
  assert.deepEqual(decodePolyline(result.transit.polyline), [
    { lat: 37.394, lng: 127.111 },
    { lat: 37.3948, lng: 127.113 },
    { lat: 37.419, lng: 127.126 },
  ]);
  assert.equal(legText(result), "🚌 35분 · 76");
});

test("지하철 + 환승: 응답의 환승 횟수", () => {
  const result = parse(
    ok(
      [
        step("SUBWAY", [[129.0, 35.1]], [{ name: "2호선", type: "일반" }]),
        step("BUS", [[129.1, 35.2]], [{ name: "1003", type: "급행" }]),
      ],
      { type: "BUS_AND_SUBWAY", totalTime: 1500, transfers: 1 },
    ),
  );
  assert.equal(result.transit.vehicle, "SUBWAY");
  assert.equal(result.transit.transfers, 1);
  assert.equal(legText(result), "🚇 25분 · 2호선 · 환승 1회");
});

test("환승 횟수가 없으면 탄 횟수 - 1", () => {
  const result = parse(
    ok([step("BUS", [], [{ name: "1" }]), step("BUS", [], [{ name: "2" }])], {
      transfers: undefined,
    }),
  );
  assert.equal(result.transit.transfers, 1);
  assert.equal(result.transit.polyline, null);
});

test("걷기 단계만이면 도보 줄", () => {
  const result = parse(
    ok(
      [
        step("WALKING", [
          [129.0, 35.1],
          [129.001, 35.101],
        ]),
      ],
      { totalTime: 420 },
    ),
  );
  assert.equal(result.kind, "walk");
  assert.equal(result.notice, null);
  assert.equal(result.walk.durationSeconds, 420);
  assert.equal(legText(result), "🚶 7분 (대중교통 정보 없음)");
});

test("경로 없음 답은 직선", () => {
  for (const status of [
    "NO_RESULTS",
    "EQUAL_POINTS",
    "STARTNODES_NULL",
    "ENDNODES_NULL",
  ]) {
    assert.deepEqual(parse({ status }), { kind: "straight", notice: null });
  }
});

test("잘못된 요청·모양 틀림은 실패", () => {
  assert.deepEqual(parse({ status: "INVALID_REQUEST" }), { kind: "failed" });
  assert.deepEqual(parse(null), { kind: "failed" });
  assert.deepEqual(parse({ status: "OK" }), { kind: "failed" });
  assert.deepEqual(parse(ok([], { totalTime: "12" })), { kind: "failed" });
});

test("정상 상태에 경로가 없으면 직선, 경로 시간이나 단계가 잘못되면 실패", () => {
  assert.deepEqual(parse({ status: "OK", routes: [] }), {
    kind: "straight",
    notice: null,
  });
  assert.deepEqual(parse(ok(null)), { kind: "failed" });
  for (const totalTime of [-1, Number.POSITIVE_INFINITY, Number.NaN]) {
    assert.deepEqual(parse(ok([], { totalTime })), { kind: "failed" });
  }
});

test("첫 경로의 첫 승차를 표시하고 잘못된 환승 수와 한 점짜리 선을 버린다", () => {
  const body = ok(
    [
      null,
      step("SUBWAY", [[127.1, 37.4], [127.1], [127.1, 37.4]], [{ name: "  " }]),
      step("BUS", [], [{ name: "다음 노선" }]),
      step("WALKING", [], []),
    ],
    { totalTime: 600, transfers: 1.5 },
  );
  body.routes.push(
    ...ok([step("BUS", [], [{ name: "대안 노선" }])], { totalTime: 240 })
      .routes,
  );
  assert.deepEqual(parse(body), {
    kind: "transit",
    transit: {
      durationSeconds: 600,
      lineName: null,
      vehicle: "SUBWAY",
      transfers: 1,
      polyline: null,
    },
  });
});

test("한국 밖·숫자 아닌 점은 버린다", () => {
  const result = parse(
    ok([
      step(
        "BUS",
        [
          [127.1, 37.4],
          ["x", 37.5],
          [0, 0],
          [127.2, 37.5],
        ],
        [{ name: "9" }],
      ),
    ]),
  );
  assert.deepEqual(decodePolyline(result.transit.polyline), [
    { lat: 37.4, lng: 127.1 },
    { lat: 37.5, lng: 127.2 },
  ]);
});

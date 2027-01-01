import assert from "node:assert/strict";
import { test } from "node:test";
import { refreshFlight } from "./refresh-flight.ts";
import { createCalendar } from "./shared-calendar.ts";

test("날짜 계산은 불변이며 범위가 바뀌면 기존 결과를 쓰지 않는다", () => {
  const days = createCalendar(1);
  const first = days("2026-01-01", "2026-01-02");
  assert.equal(first, days("2026-01-01", "2026-01-02"));
  assert.throws(() => (first[0].date = "bad"));
  assert.throws(() => first.pop());
  assert.equal(days("2026-01-01", "2026-01-03").length, 3);
  assert.notEqual(first, days("2026-01-01", "2026-01-02"));
});
test("중복 조회를 합치고 쓰기 뒤 늦은 응답이 새 조회를 덮지 않는다", async () => {
  const flight = refreshFlight();
  const a = Promise.withResolvers(),
    b = Promise.withResolvers();
  let count = 0;
  const read = async (signal) => {
    count++;
    await a.promise;
    assert.ok(signal.aborted);
  };
  const old = flight.run(read);
  await flight.run(read);
  assert.equal(count, 1);
  flight.invalidate();
  const current = flight.run(async () => {
    count++;
    await b.promise;
  });
  a.resolve();
  await old;
  await flight.run(read);
  assert.equal(count, 2);
  b.resolve();
  await current;
  await assert.rejects(
    flight.run(async () => {
      throw Error("failed");
    }),
  );
  await flight.run(async () => {
    count++;
  });
  assert.equal(count, 3);
});

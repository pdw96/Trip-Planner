import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccessDedupe,
  accessRecordBody,
  pickClientIp,
  recordObjectName,
  withdrawnRecordBody,
} from "./member-access-record.ts";

test("pickClientIp", () => {
  const h = (o) => (n) => o[n] ?? null;
  assert.equal(pickClientIp(h({ "x-real-ip": "203.0.113.7" })), "203.0.113.7");
  assert.equal(
    pickClientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })),
    "203.0.113.7",
  );
  assert.equal(
    pickClientIp(h({ "x-forwarded-for": "2001:db8::1" })),
    "2001:db8::1",
  );
  assert.equal(pickClientIp(h({ "x-real-ip": "not-an-ip" })), null);
  assert.equal(pickClientIp(h({})), null);
});

test("pickClientIp: x-real-ip 가 비었거나 IP 가 아니면 x-forwarded-for 첫 값", () => {
  const h = (o) => (n) => o[n] ?? null;
  const xff = { "x-forwarded-for": " 198.51.100.9 , 10.0.0.1" };
  assert.equal(pickClientIp(h({ "x-real-ip": "", ...xff })), "198.51.100.9");
  assert.equal(pickClientIp(h({ "x-real-ip": "   ", ...xff })), "198.51.100.9");
  assert.equal(
    pickClientIp(h({ "x-real-ip": "garbage", ...xff })),
    "198.51.100.9",
  );
  assert.equal(
    pickClientIp(h({ "x-real-ip": "1.2.3.4:5678", ...xff })),
    "198.51.100.9",
  );
  assert.equal(
    pickClientIp(
      h({ "x-real-ip": "garbage", "x-forwarded-for": "also-garbage, 1.2.3.4" }),
    ),
    null,
  );
  assert.equal(pickClientIp(h({ "x-real-ip": "1.2.3.4:5678" })), null);
});
test("이름에는 시간 폴더와 id 만", () => {
  assert.equal(
    recordObjectName("access", new Date("2026-12-20T13:05:00Z"), "abc"),
    "access/2026/12/20/13/abc.json",
  );
});
test("내용은 정한 칸만", () => {
  const at = new Date("2026-12-20T13:05:00Z");
  assert.deepEqual(JSON.parse(accessRecordBody("u1", "203.0.113.7", at)), {
    type: "access",
    userId: "u1",
    ip: "203.0.113.7",
    at: "2026-12-20T13:05:00.000Z",
  });
  assert.deepEqual(JSON.parse(withdrawnRecordBody("u1", "a@example.com", at)), {
    type: "withdrawn",
    userId: "u1",
    email: "a@example.com",
    at: "2026-12-20T13:05:00.000Z",
  });
});
test("10분 묶음, 실패하면 다시", () => {
  const d = new AccessDedupe(600_000, 3);
  assert.equal(d.claim("u", "1.1.1.1", 0), true);
  assert.equal(d.claim("u", "1.1.1.1", 599_999), false);
  assert.equal(d.claim("u", "1.1.1.1", 600_000), true);
  assert.equal(d.claim("u", "2.2.2.2", 600_001), true);
  d.release("u", "2.2.2.2");
  assert.equal(d.claim("u", "2.2.2.2", 600_002), true);
});
test("상한을 넘으면 오래된 것부터 지운다", () => {
  const d = new AccessDedupe(600_000, 2);
  d.claim("a", "1.1.1.1", 0);
  d.claim("b", "1.1.1.1", 0);
  d.claim("c", "1.1.1.1", 0);
  assert.equal(d.claim("a", "1.1.1.1", 1), true);
});

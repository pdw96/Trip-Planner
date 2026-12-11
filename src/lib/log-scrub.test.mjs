import assert from "node:assert/strict";
import { test } from "node:test";
import { format, inspect } from "node:util";
import {
  installLogScrub,
  LoggableError,
  scrubArg,
  scrubBetterAuthText,
  scrubError,
} from "./log-scrub.ts";

test("drizzle error: 쿼리는 남기고 값은 버린다", () => {
  const err = Object.assign(
    new Error("Failed query: insert into t values ($1)\nparams: SECRET"),
    {
      query: "insert into t values ($1)",
      params: ["SECRET"],
      cause: pgError(),
    },
  );
  const out = scrubError(err);
  assert.ok(out.includes("insert into t values ($1)"));
  assert.ok(!out.includes("SECRET"));
  assert.ok(!out.includes("a@b.c"));
  assert.ok(out.includes("code=23505"));
});

function pgError() {
  // pg(pg-protocol) 의 DatabaseError 모양: name 이 "error", severity 와 SQLSTATE code 가 있다.
  return Object.assign(
    new Error("duplicate key value violates unique constraint a@b.c"),
    {
      name: "error",
      severity: "ERROR",
      code: "23505",
      detail: "Key (email)=(a@b.c) already exists.",
      where: "SQL function a@b.c",
      hint: "a@b.c",
      schema: "public",
      table: "user",
      constraint: "user_email_unique",
    },
  );
}

test("pg DatabaseError keeps only allowed fields", () => {
  for (const err of [
    pgError(),
    Object.assign(new Error('Failed query: insert into "user" values ($1)'), {
      query: 'insert into "user" values ($1)',
      params: ["a@b.c"],
      cause: pgError(),
    }),
  ]) {
    const out = scrubError(err);
    for (const kept of [
      "code=23505",
      "table=user",
      "constraint=user_email_unique",
      "schema=public",
    ]) {
      assert.ok(out.includes(kept), `${kept}\n${out}`);
    }
    assert.ok(!out.includes("a@b.c"), out);
    assert.ok(!out.includes("detail"), out);
    assert.ok(!out.includes("already exists"), out);
  }
});

test("url input: 입력값이 새지 않는다", () => {
  let caught;
  try {
    new URL("SECRET");
  } catch (e) {
    caught = e;
  }
  const out = scrubError(caught);
  assert.ok(out.includes("TypeError"));
  assert.ok(out.includes("ERR_INVALID_URL"));
  assert.ok(!out.includes("SECRET"));
});

test("aggregate: 안쪽 오류도 거른다", () => {
  const out = scrubError(new AggregateError([new Error("SECRET")], "SECRET"));
  assert.ok(out.includes("AggregateError"));
  assert.ok(out.includes("errors[0]: Error"));
  assert.ok(!out.includes("SECRET"));
});

test("circular: 순환이어도 끝난다", () => {
  const e = new Error("SECRET");
  e.cause = e;
  assert.ok(!scrubError(e).includes("SECRET"));
  const o = { e: new Error("SECRET") };
  o.self = o;
  const result = scrubArg(o);
  assert.ok(!inspect(result, { depth: 10 }).includes("SECRET"));
});

test("nested object: 안의 오류만 바꾼다", () => {
  const out = scrubArg({ error: new Error("SECRET"), tripId: "t1" });
  assert.equal(out.tripId, "t1");
  assert.equal(typeof out.error, "string");
  assert.ok(!out.error.includes("SECRET"));
});

test("loggable: 메시지가 남는다", () => {
  assert.ok(
    scrubError(new LoggableError("DB 연결 없음")).includes("DB 연결 없음"),
  );
});

test("digest: 숫자는 그대로, 그 밖은 첫 ; 앞", () => {
  const a = scrubError(Object.assign(new Error("x"), { digest: "2903418908" }));
  assert.ok(a.includes("digest=2903418908"));
  const b = scrubError(
    Object.assign(new Error("x"), {
      digest: "NEXT_REDIRECT;replace;/invite#SECRET;307;",
    }),
  );
  assert.ok(b.includes("digest=NEXT_REDIRECT"));
  assert.ok(!b.includes("SECRET"));
});

test("bad name: 이름이 이상하면 Error", () => {
  const out = scrubError(
    Object.assign(new Error("x"), { name: "SECRET value!" }),
  );
  assert.ok(out.startsWith("Error"));
  assert.ok(!out.includes("SECRET"));
});

test("better auth: 값 자리를 지운다", () => {
  const a = scrubBetterAuthText(
    "2026-12-02T00:00:00Z ERROR [Better Auth]: Invalid callbackURL: /invite#SECRET",
  );
  assert.ok(a.includes("Invalid callbackURL"));
  assert.ok(!a.includes("SECRET"));
  const b = scrubBetterAuthText(
    '2026-12-02T00:00:00Z ERROR [Better Auth]: Provider "SECRET" skipped',
  );
  assert.ok(!b.includes("SECRET"));
  const q = scrubBetterAuthText(
    '2026-12-02T00:00:00Z ERROR [Better Auth]: Provider "a"SECRET" skipped',
  );
  assert.ok(!q.includes("SECRET"));
  assert.ok(q.includes("Provider"));
  const u = scrubBetterAuthText('x [Better Auth]: Provider "a" bad "SECRET');
  assert.ok(!u.includes("SECRET"));
  assert.ok(u.includes("Provider"));
  const c = "2026-12-02T00:00:00Z ERROR [Better Auth]: Failed to create user";
  assert.equal(scrubBetterAuthText(c), c);
});

function fakeTarget(calls) {
  const rec = (...a) => calls.push(a);
  return { error: rec, warn: rec, log: rec, info: rec, debug: rec };
}

test("format string: 자리 표시 글자는 그대로, 오류는 글자로", () => {
  const calls = [];
  const target = fakeTarget(calls);
  installLogScrub(target);
  target.error("%s 실패", new Error("SECRET"));
  assert.equal(calls[0][0], "%s 실패");
  assert.equal(typeof calls[0][1], "string");
  assert.ok(!calls[0][1].includes("SECRET"));
});

test("install once: 두 번 설치해도 한 번만 감싼다", () => {
  const calls = [];
  const target = fakeTarget(calls);
  installLogScrub(target);
  installLogScrub(target);
  target.error("x");
  assert.equal(calls.length, 1);
});

test("scrub failure: 실패하면 한 줄만 찍는다", () => {
  const calls = [];
  const target = fakeTarget(calls);
  installLogScrub(target);
  const bad = Object.defineProperty(new Error(), "stack", {
    get() {
      throw new Error("SECRET");
    },
  });
  target.error(bad);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["[log-scrub] 거르기 실패"]);
});

test("class instance, Map, Set 안의 오류도 새지 않는다", () => {
  class Ctx {
    constructor() {
      this.error = new Error("SECRET");
    }
  }
  const show = (v) => inspect(scrubArg(v), { depth: 10 });
  assert.ok(!show(new Ctx()).includes("SECRET"));
  assert.ok(!show(new Map([["e", new Error("SECRET")]])).includes("SECRET"));
  assert.ok(!show(new Set([new Error("SECRET")])).includes("SECRET"));
});

test("깊이 상한 너머의 오류도 새지 않는다", () => {
  const deep = { a: { b: { c: { d: new Error("SECRET") } } } };
  assert.ok(!inspect(scrubArg(deep), { depth: 10 }).includes("SECRET"));
  assert.ok(!format("%o", scrubArg(deep)).includes("SECRET"));
});

test("메시지 속 `\n  at` 줄은 프레임으로 남지 않는다", () => {
  const err = new Error("Failed query: x\nparams: hello\n  at SECRET station");
  assert.ok(!scrubError(err).includes("SECRET"));
  assert.ok(scrubError(err).includes("    at "));
});

test("digest: 값 같은 것은 버리고 표지는 남긴다", () => {
  const a = scrubError(Object.assign(new Error("x"), { digest: "SECRET" }));
  assert.ok(!a.includes("SECRET"));
  const b = scrubError(
    Object.assign(new Error("x"), { digest: "NEXT_REDIRECT;replace;/x;307;" }),
  );
  assert.ok(b.includes("digest=NEXT_REDIRECT"));
  const c = scrubError(
    Object.assign(new Error("x"), { digest: "has space;a" }),
  );
  assert.ok(!c.includes("digest="));
});

test("메시지가 스택을 만든 뒤 바뀌어도 옛 메시지 줄이 프레임으로 새지 않는다", () => {
  const e = new Error("orig\n  at 회원메모");
  void e.stack;
  e.message = "short";
  const out = scrubError(e);
  assert.ok(!out.includes("회원메모"));
  assert.ok(/\n {4}at /.test(out));
});

test("console.assert: 조건은 그대로, 나머지는 거른다", () => {
  const calls = [];
  const target = {
    error() {},
    warn() {},
    log() {},
    info() {},
    debug() {},
    assert: (...a) => calls.push(a),
  };
  installLogScrub(target);
  target.assert(false, new Error("SECRET"));
  assert.equal(calls[0][0], false);
  assert.equal(typeof calls[0][1], "string");
  assert.ok(!calls[0][1].includes("SECRET"));
});

test("scrubError: 오류가 아닌 입력도 던지지 않는다", () => {
  assert.doesNotThrow(() => scrubError("SECRET"));
  assert.ok(!scrubError("SECRET").includes("SECRET"));
  assert.equal(scrubError(null), "<null>");
});

test("Better Auth 줄의 뒷 인자 글자는 지운다", () => {
  const calls = [];
  const target = {
    error: (...a) => calls.push(a),
    warn() {},
    log() {},
    info() {},
    debug() {},
    assert() {},
  };
  installLogScrub(target);
  target.error(
    "… [Better Auth]: [Adapter Factory] Failed to convert string to date",
    { value: "SECRET", field: "startDate" },
  );
  assert.ok(!inspect(calls).includes("SECRET"));
});

// #263: console.error 마다 오류 지표 콜백(onError)을 한 번 부른다.
function countingTarget() {
  const calls = [];
  const target = { ...fakeTarget(calls), assert: (...a) => calls.push(a) };
  const counter = { n: 0 };
  return { calls, target, counter, onError: () => counter.n++ };
}

test("onError: error 한 번에 한 번", () => {
  const { calls, target, counter, onError } = countingTarget();
  installLogScrub(target, { onError });
  target.error("x");
  assert.equal(counter.n, 1);
  assert.equal(calls.length, 1);
});

test("warn not counted: warn·log·info·debug·assert 는 세지 않는다", () => {
  const { calls, target, counter, onError } = countingTarget();
  installLogScrub(target, { onError });
  target.warn("w");
  target.log("l");
  target.info("i");
  target.debug("d");
  target.assert(false, "a");
  assert.equal(counter.n, 0);
  assert.equal(calls.length, 5);
});

test("onError throws: 던져도 로그는 찍히고 예외는 새지 않는다", () => {
  const calls = [];
  const target = fakeTarget(calls);
  installLogScrub(target, {
    onError: () => {
      throw new RangeError("x");
    },
  });
  assert.doesNotThrow(() => target.error("y"));
  assert.equal(calls.length, 1);
});

test("scrub failure counts: 거르기 실패도 한 번 센다", () => {
  const { calls, target, counter, onError } = countingTarget();
  installLogScrub(target, { onError });
  const bad = Object.defineProperty(new Error(), "stack", {
    get() {
      throw new Error("SECRET");
    },
  });
  target.error(bad);
  assert.equal(counter.n, 1);
  assert.deepEqual(calls[0], ["[log-scrub] 거르기 실패"]);
});

test("install once counts once: 두 번 설치해도 한 번", () => {
  const { target, counter, onError } = countingTarget();
  installLogScrub(target, { onError });
  installLogScrub(target, { onError });
  target.error("x");
  assert.equal(counter.n, 1);
});

test("nested error not counted: 다른 console 메서드 안에서 불린 error 는 세지 않는다", () => {
  // Vercel 런타임처럼 warn 이 안에서 console.error 를 다시 부르는 경우(#263 배포 뒤 확인).
  const calls = [];
  const counter = { n: 0 };
  const target = {
    error: (...a) => calls.push(["error", ...a]),
    warn: (...a) => target.error(...a),
    log: (...a) => calls.push(["log", ...a]),
    info: (...a) => calls.push(["info", ...a]),
    debug: (...a) => calls.push(["debug", ...a]),
  };
  installLogScrub(target, { onError: () => counter.n++ });
  target.warn("w");
  assert.equal(counter.n, 0);
  assert.equal(calls.length, 1);
  target.error("e");
  assert.equal(counter.n, 1);
});

test("nested error inside error: error 안에서 다시 불린 error 는 한 번만 센다", () => {
  const counter = { n: 0 };
  let inner = false;
  const target = {
    error: () => {
      if (!inner) {
        inner = true;
        target.error("again");
      }
    },
    warn: () => {},
    log: () => {},
    info: () => {},
    debug: () => {},
  };
  installLogScrub(target, { onError: () => counter.n++ });
  target.error("x");
  assert.equal(counter.n, 1);
});

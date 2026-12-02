import assert from "node:assert/strict";
import { test } from "node:test";
import { lazyProxy } from "./lazy-proxy.ts";

test("lazyProxy does not create the target until first use", () => {
  let calls = 0;
  lazyProxy(() => {
    calls++;
    return {};
  });
  assert.equal(calls, 0);
});

test("lazyProxy creates the target once and reuses it", () => {
  let calls = 0;
  const proxy = lazyProxy(() => {
    calls++;
    return { a: 1, b: 2 };
  });
  assert.equal(proxy.a, 1);
  assert.equal(proxy.b, 2);
  assert.equal(calls, 1);
});

test("lazyProxy binds methods to the real target", () => {
  class Counter {
    count = 0;
    inc() {
      this.count++;
      return this;
    }
  }
  const real = new Counter();
  const proxy = lazyProxy(() => real);
  const { inc } = proxy;
  assert.equal(inc(), real);
  assert.equal(proxy.inc(), real);
  assert.equal(real.count, 2);
});

test("lazyProxy keeps constructor and prototype of the real target", () => {
  class Db {
    static kind = "PgDatabase";
    ready = true;
  }
  const proxy = lazyProxy(() => new Db());
  assert.equal(proxy.constructor, Db);
  assert.equal(proxy.constructor.kind, "PgDatabase");
  assert.equal(proxy instanceof Db, true);
});

test("lazyProxy supports the in operator", () => {
  const proxy = lazyProxy(() => ({ query: {} }));
  assert.equal("query" in proxy, true);
  assert.equal("missing" in proxy, false);
});

test("lazyProxy throws on use, not on creation, and retries after failure", () => {
  let ready = false;
  const proxy = lazyProxy(() => {
    if (!ready) throw new Error("DATABASE_URL is not set");
    return { ok: true };
  });
  assert.throws(() => proxy.ok, /DATABASE_URL is not set/);
  ready = true;
  assert.equal(proxy.ok, true);
});

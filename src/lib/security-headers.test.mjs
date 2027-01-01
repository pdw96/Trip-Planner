import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config.ts";

// 보안 헤더(#370). 값의 이유는 docs/superpowers/specs/2026-12-28-security-headers-design.md.
const rules = (await nextConfig.headers?.()) ?? [];
const all = rules.find((rule) => rule.source === "/:path*");
const value = (key) =>
  all?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

test("모든 경로에 거는 규칙 하나만 둔다", () => {
  assert.equal(rules.length, 1);
  assert.ok(all);
  assert.equal(all.has, undefined);
  assert.equal(all.missing, undefined);
});

test("CSP: 끼워 넣기·기준 주소·양식·플러그인을 막는다", () => {
  const directives = (value("Content-Security-Policy") ?? "").split("; ");
  assert.deepEqual(directives.toSorted(), [
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ]);
});

test("파일 종류·주소 노출·기기 기능", () => {
  assert.equal(value("X-Content-Type-Options"), "nosniff");
  assert.equal(value("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(
    value("Permissions-Policy"),
    "camera=(), microphone=(), geolocation=()",
  );
});

test("화면 정책은 기본 제약을 유지하며 nonce 없는 인라인 스크립트를 허용하지 않는다", async () => {
  const { pagePolicy } = await import("./csp.ts");
  const policy = pagePolicy("fixture");
  const directives = policy.split("; ");
  for (const rule of value("Content-Security-Policy").split("; "))
    assert.ok(directives.includes(rule));
  assert.ok(
    directives.includes("script-src 'self' 'nonce-fixture' 'strict-dynamic'"),
  );
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  for (const type of ["connect-src", "img-src"]) {
    const rule = directives.find((s) => s.startsWith(type));
    assert.ok(rule.includes("https://*.googleapis.com"));
    assert.ok(rule.includes("https://*.kakao.com"));
    assert.ok(!rule.split(" ").includes("*"));
  }
});

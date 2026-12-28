import type { NextConfig } from "next";

// 모든 응답에 붙이는 보안 헤더(#370, docs/superpowers/specs/2026-12-28-security-headers-design.md).
// 스크립트·지도 주소는 제한하지 않는다(그 일은 #374). HTTPS 강제(HSTS)는 Vercel 이 붙인다.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; "),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // 초대 화면은 metadata 의 no-referrer 가 이 값보다 우선한다.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // 앱이 쓰지 않는 기능만 끈다. '내 위치' 를 만들면 geolocation 을 푼다.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default nextConfig;

// 모든 응답에서 강제하는 기본 정책. 화면의 추가 규칙은 proxy.ts에서 설정한다.
export const basePolicy = [
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export function pagePolicy(nonce: string) {
  const maps =
    "https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.kakao.com https://*.kakaocdn.net https://*.daum.net https://*.daumcdn.net";
  return [
    basePolicy,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `connect-src 'self' ${maps}`,
    `img-src 'self' data: blob: ${maps} https://*.googleusercontent.com`,
  ].join("; ");
}

// 모든 응답에 붙이는 보안 헤더(#370, docs/superpowers/specs/2026-12-28-security-headers-design.md).
// 화면의 추가 CSP는 proxy.ts에서 설정한다. HTTPS 강제(HSTS)는 Vercel 이 붙인다.
export const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: basePolicy,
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

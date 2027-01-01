import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { pagePolicy, securityHeaders } from "@/lib/csp";

export function proxy(request: NextRequest) {
  // 스트리밍을 시작하기 전에 옛 목록 주소를 307로 이동한다.
  if (request.nextUrl.pathname === "/trips") {
    const redirect = NextResponse.redirect(new URL("/", request.url));
    for (const { key, value } of securityHeaders)
      redirect.headers.set(key, value);
    return redirect;
  }
  if (process.env.NODE_ENV === "development") return NextResponse.next();
  const policy = pagePolicy(randomBytes(18).toString("base64"));
  const headers = new Headers(request.headers);
  // Next는 요청 헤더에서 nonce를 읽어 스트리밍되는 스크립트에도 붙인다.
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  if (process.env.TRIP_CSP_MODE === "enforce") {
    response.headers.set("Content-Security-Policy", policy);
  } else {
    // 보고서 전송 주소를 등록하지 않는다. 브라우저에서 위반을 확인한다.
    response.headers.set(
      "Content-Security-Policy-Report-Only",
      `${policy}; report-to local-csp`,
    );
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/|favicon.ico|.*\\/(?:day-route|kakao-places|naver-places)$).*)",
  ],
};

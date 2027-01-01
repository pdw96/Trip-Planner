// Origin은 Host와 정확히 같아야 한다. 외부 프록시가 붙인 전달 헤더는 신뢰하지 않는다.
export function sameOrigin(request: Pick<Request, "headers">) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!host || !origin || (site && site !== "same-origin")) return false;
  return (
    origin === `https://${host}` ||
    (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
      origin === `http://${host}`)
  );
}

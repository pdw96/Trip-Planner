// 네이버 길찾기 바로 열기(#109, 설계 docs/superpowers/specs/2026-12-10-naver-directions-design.md).
// 네이버 지역 검색 응답을 후보로 다듬고, 고른 후보로 네이버 지도 앱의 대중교통 길찾기 링크를 만든다.
// 좌표·이름은 모두 네이버 값이다(Google 값은 네이버 쪽에 쓰지 않는다, 서비스별 약관 6.2·15.2).
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export type NaverPlace = {
  name: string;
  address: string;
  lat: number;
  lng: number;
};

export const NAVER_LOCAL_MAX = 5;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function codePoint(original: string, n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff
    ? String.fromCodePoint(n)
    : original;
}

// 네이버 검색 결과의 이름은 검색어를 <b> 로 감싸고 HTML 엔터티를 쓴다. 화면 글자로 바꾼다(React 가 다시 이스케이프한다).
export function plainText(html: string): string {
  return (
    html
      // 네이버가 넣는 강조 태그(<b>)만 지운다. 결과는 HTML 이 아니라 글자로만 쓴다(React 가 이스케이프, 링크는 encodeURIComponent).
      .replace(/<\/?b>/gi, "")
      // 한 번에 푼다(차례로 풀면 "&amp;lt;" 가 "<" 까지 두 번 풀린다).
      .replace(
        /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
        (m, ref: string) => {
          const lower = ref.toLowerCase();
          if (lower.startsWith("#x")) {
            return codePoint(m, Number.parseInt(lower.slice(2), 16));
          }
          if (lower.startsWith("#"))
            return codePoint(m, Number(lower.slice(1)));
          return ENTITIES[lower] ?? m;
        },
      )
      .trim()
  );
}

// mapx/mapy 는 WGS84(공식 문서). 실제 응답은 도에 10^7 을 곱한 정수 문자열로 알려져 있다(2차 자료).
// 소수 도 값으로 와도 받도록 크기로 가른다. 한국 범위 밖이면 null — 단위가 틀려 엉뚱한 곳을 열지 않게.
function degrees(raw: unknown, min: number, max: number): number | null {
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const deg = Math.abs(n) > 1000 ? n / 1e7 : n;
  return deg >= min && deg <= max ? deg : null;
}

function text(raw: unknown): string {
  return typeof raw === "string" ? plainText(raw) : "";
}

// 응답의 항목 수(다듬기 전). 항목이 있는데 후보가 하나도 남지 않으면 좌표 단위 가정이 틀린 신호다.
export function naverLocalItemCount(body: unknown): number {
  if (typeof body !== "object" || body === null) return 0;
  const items = (body as { items?: unknown }).items;
  return Array.isArray(items) ? items.length : 0;
}

export function parseNaverLocal(body: unknown): NaverPlace[] {
  if (typeof body !== "object" || body === null) return [];
  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const out: NaverPlace[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const r = item as Record<string, unknown>;
    const name = text(r.title);
    const lat = degrees(r.mapy, 33, 39);
    const lng = degrees(r.mapx, 124, 132);
    if (!name || lat === null || lng === null) continue;
    out.push({
      name,
      address: text(r.roadAddress) || text(r.address),
      lat,
      lng,
    });
    if (out.length === NAVER_LOCAL_MAX) break;
  }
  return out;
}

export type MobilePlatform = "android" | "ios";

// 네이버 지도 앱을 여는 링크는 휴대폰 종류마다 다르다. PC 는 null(앱이 없어 검색 링크를 쓴다).
export function mobilePlatform(userAgent: string): MobilePlatform | null {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  return null;
}

// 공식 가이드(URL Scheme, route/public): 출발지 slat/slng/sname 을 주면 그곳에서, 비우면 휴대폰 현재 위치에서 출발한다.
// 출발지는 일정의 앞 장소를 네이버에서 고른 후보다(#109 뒤 사용자 결정 2026-12-11). 앞 장소가 없으면 null.
// appname 은 모바일 웹이면 웹 페이지 URL. 안드로이드는 intent:// 로 열어 앱이 없으면 Play 스토어로 간다(가이드).
export function naverRouteUrl(
  platform: MobilePlatform,
  dest: { lat: number; lng: number; name: string },
  appname: string,
  origin: { lat: number; lng: number; name: string } | null = null,
): string {
  // URLSearchParams 는 빈칸을 "+" 로 쓰는데, 앱이 "+" 를 글자로 보일 수 있어 %20 으로 쓴다.
  const query = [
    ...(origin
      ? [
          ["slat", String(origin.lat)],
          ["slng", String(origin.lng)],
          ["sname", origin.name],
        ]
      : []),
    ["dlat", String(dest.lat)],
    ["dlng", String(dest.lng)],
    ["dname", dest.name],
    ["appname", appname],
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  if (platform === "ios") return `nmap://route/public?${query}`;
  return `intent://route/public?${query}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end`;
}

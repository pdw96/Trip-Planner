// 구간 표시 결정. Google Routes computeRoutes 응답을 요약하고, 대중교통 → 도보 → 직선 순서의 대체를 나라별로 정한다.
// 서버와 화면이 함께 쓰고, node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export type TransitSummary = {
  durationSeconds: number;
  lineName: string | null;
  vehicle: string | null;
  transfers: number;
  polyline: string | null;
};

export type WalkSummary = {
  durationSeconds: number;
  polyline: string | null;
};

// kakao: 국내 여행(#287 ③)의 카카오 대중교통은 출발 시각을 받지 않는다는 안내.
export type Notice = "kr" | "jp" | "other" | "kakao";

export type FallbackRule = {
  askWalk: boolean;
  notice: Exclude<Notice, "kakao"> | null;
};

export type LegResult =
  | { kind: "transit"; transit: TransitSummary }
  | { kind: "walk"; walk: WalkSummary; notice: "jp" | "other" | null }
  | { kind: "straight"; notice: Notice | null }
  | { kind: "failed" };

// googlePlaceId 가 null 이면 카카오 장소(#287)라 Google 지도 링크를 만들지 않는다(null).
export type PlaceRef = { label: string; googlePlaceId: string | null };

export const WALK_MAX_SECONDS = 3600;

export const NOTICES: Record<Notice, string> = {
  kr: "국내에서는 대중교통 길찾기만 돼요. Google 지도의 국내 도보·자동차 길찾기는 지도 데이터 반출 규제로 막혀 있다가 2026년 11월 규제가 풀렸고, Google 이 아직 출시하지 않았어요.",
  jp: "일본은 Google 이 앱에 대중교통 정보를 주지 않아요. Google 지도에서는 볼 수 있어요.",
  other: "이 지역은 Google 이 대중교통 정보를 주지 않아요.",
  kakao: "카카오 대중교통 기준이에요. 출발 시각은 반영하지 않아요.",
};

const FAILED_TEXT = "이동 정보를 불러오지 못했어요.";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

// "2223s" → 2223. 모양이 틀리면 null.
function parseSeconds(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(v);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function firstRoute(response: unknown): Record<string, unknown> | null {
  if (!isRecord(response) || !Array.isArray(response.routes)) return null;
  const route = response.routes[0];
  return isRecord(route) ? route : null;
}

function polylineOf(route: Record<string, unknown>): string | null {
  return isRecord(route.polyline) ? str(route.polyline.encodedPolyline) : null;
}

export function summarizeTransit(response: unknown): TransitSummary | null {
  const route = firstRoute(response);
  if (!route) return null;
  const durationSeconds = parseSeconds(route.duration);
  if (durationSeconds === null) return null;
  if (!Array.isArray(route.legs)) return null;

  const lines: { lineName: string | null; vehicle: string | null }[] = [];
  for (const leg of route.legs) {
    if (!isRecord(leg) || !Array.isArray(leg.steps)) continue;
    for (const step of leg.steps) {
      if (!isRecord(step) || !isRecord(step.transitDetails)) continue;
      const line = step.transitDetails.transitLine;
      const lineRec = isRecord(line) ? line : {};
      lines.push({
        lineName: str(lineRec.nameShort) ?? str(lineRec.name),
        vehicle: isRecord(lineRec.vehicle) ? str(lineRec.vehicle.type) : null,
      });
    }
  }
  if (lines.length === 0) return null;
  return {
    durationSeconds,
    lineName: lines[0].lineName,
    vehicle: lines[0].vehicle,
    transfers: lines.length - 1,
    polyline: polylineOf(route),
  };
}

export function summarizeWalk(response: unknown): WalkSummary | null {
  const route = firstRoute(response);
  if (!route) return null;
  const durationSeconds = parseSeconds(route.duration);
  if (durationSeconds === null) return null;
  return { durationSeconds, polyline: polylineOf(route) };
}

export function fallbackRule(
  fromCountry: string | null,
  toCountry: string | null,
): FallbackRule {
  if (fromCountry === "KR" || toCountry === "KR") {
    return { askWalk: false, notice: "kr" };
  }
  if (fromCountry === "JP" || toCountry === "JP") {
    return { askWalk: true, notice: "jp" };
  }
  if (fromCountry && toCountry) return { askWalk: true, notice: "other" };
  return { askWalk: true, notice: null };
}

export function decideLeg(
  transit: TransitSummary | null,
  walk: WalkSummary | null,
  rule: FallbackRule,
): LegResult {
  if (transit) return { kind: "transit", transit };
  if (rule.askWalk && walk && walk.durationSeconds <= WALK_MAX_SECONDS) {
    return {
      kind: "walk",
      walk,
      notice: rule.notice === "kr" ? null : rule.notice,
    };
  }
  return { kind: "straight", notice: rule.notice };
}

function minutesText(seconds: number): string {
  const total = Math.max(1, Math.round(seconds / 60));
  if (total < 60) return `${total}분`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

const RAIL = new Set([
  "SUBWAY",
  "HEAVY_RAIL",
  "COMMUTER_TRAIN",
  "HIGH_SPEED_TRAIN",
  "RAIL",
  "TRAM",
  "MONORAIL",
  "LIGHT_RAIL",
]);
const BUS = new Set(["BUS", "INTERCITY_BUS", "TROLLEYBUS"]);

function vehicleIcon(vehicle: string | null): string {
  if (vehicle && RAIL.has(vehicle)) return "🚇";
  if (vehicle && BUS.has(vehicle)) return "🚌";
  return "🚆";
}

export function legText(result: LegResult): string {
  switch (result.kind) {
    case "transit": {
      const t = result.transit;
      let text = `${vehicleIcon(t.vehicle)} ${minutesText(t.durationSeconds)}`;
      if (t.lineName) text += ` · ${t.lineName}`;
      if (t.transfers > 0) text += ` · 환승 ${t.transfers}회`;
      return text;
    }
    case "walk":
      return `🚶 ${minutesText(result.walk.durationSeconds)} (대중교통 정보 없음)`;
    case "straight":
      return "";
    case "failed":
      return FAILED_TEXT;
  }
}

export function directionsUrl(from: PlaceRef, to: PlaceRef): string | null {
  if (from.googlePlaceId === null || to.googlePlaceId === null) return null;
  const params = new URLSearchParams({
    api: "1",
    origin: from.label,
    origin_place_id: from.googlePlaceId,
    destination: to.label,
    destination_place_id: to.googlePlaceId,
    travelmode: "transit",
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

// 이동 줄 링크의 끝점. 좌표는 카카오 링크에 쓴다(Google 링크는 장소 id 로 만든다).
export type LinkPlace = {
  label: string;
  googlePlaceId: string | null;
  lat: number | null;
  lng: number | null;
};

// 이동 줄의 길찾기 링크(#287). Google 은 directionsUrl, 카카오는 카카오맵 길찾기 링크(좌표가 있어야 한다).
// 도착 좌표가 없으면 null, 출발만 없거나 출발이 없으면(null) 도착 장소 하나만 보여 주는 링크.
// 카카오 링크 모양은 kakao-local.ts 의 kakaoRouteUrl 과 같다(순수 모듈끼리 import 하지 않아 여기에 되풀이한다. 시험이 같은 값인지 본다).
export function legDirectionsUrl(
  provider: "google" | "kakao",
  from: LinkPlace | null,
  to: LinkPlace,
): string | null {
  if (provider === "google") {
    return from === null ? null : directionsUrl(from, to);
  }
  if (to.lat === null || to.lng === null) return null;
  const pt = (p: { label: string; lat: number; lng: number }) =>
    `${encodeURIComponent(p.label)},${p.lat},${p.lng}`;
  const dest = pt({ label: to.label, lat: to.lat, lng: to.lng });
  if (from === null || from.lat === null || from.lng === null) {
    return `https://map.kakao.com/link/to/${dest}`;
  }
  return `https://map.kakao.com/link/by/traffic/${pt({ label: from.label, lat: from.lat, lng: from.lng })}/${dest}`;
}

export function placeUrl(p: PlaceRef): string | null {
  if (p.googlePlaceId === null) return null;
  const params = new URLSearchParams({
    api: "1",
    query: p.label,
    query_place_id: p.googlePlaceId,
  });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

// 장소마다 네이버 지도를 쓸지 정한다(#134). 나라를 아는 장소는 자기 나라로, 모르는 장소는 주 나라가 KR 일 때만 네이버다.
// hints: 장소 id → 네이버 검색어 앞에 붙일 지역 이름(#109). 사람이 고른 한국 지역만 있다.
// directionsTripId: 네이버 길찾기 바로 열기(#109)를 켤 때 그 여행 id(처리방침 판·키가 있을 때만). 아니면 null.
export type NaverRule = {
  krPlaceIds: readonly string[];
  otherPlaceIds: readonly string[];
  fallback: boolean;
  hints: Readonly<Record<string, string>>;
  directionsTripId: string | null;
};

export function naverRule(
  places: readonly {
    id: string;
    countryCode: string | null;
    naverHint?: string | null;
  }[],
  mainCountryCode: string | null,
  directionsTripId: string | null = null,
): NaverRule {
  const krPlaceIds: string[] = [];
  const otherPlaceIds: string[] = [];
  const hints: Record<string, string> = {};
  for (const p of places) {
    if (p.naverHint) hints[p.id] = p.naverHint;
    if (p.countryCode === null) continue;
    if (p.countryCode === "KR") krPlaceIds.push(p.id);
    else otherPlaceIds.push(p.id);
  }
  return {
    krPlaceIds,
    otherPlaceIds,
    fallback: mainCountryCode === "KR",
    hints,
    directionsTripId,
  };
}

export function opensNaver(rule: NaverRule, placeId: string | null): boolean {
  if (placeId === null) return rule.fallback;
  if (rule.krPlaceIds.includes(placeId)) return true;
  if (rule.otherPlaceIds.includes(placeId)) return false;
  return rule.fallback;
}

// 네이버 길찾기의 출발지(#109 뒤 사용자 결정 2026-12-11: 앞 장소 → 다음 장소). 앞 장소도 네이버로 열리는 곳이고
// 이름표가 있을 때만 준다. 아니면 null 이고 네이버 앱은 현재 위치에서 출발한다. 잔뼈(item:…)는 받는 쪽이 uuid 로 거른다.
export type NaverOrigin = { placeId: string; label: string };

export function naverOrigin(
  rule: NaverRule,
  placeId: string | null,
  label: string | null,
): NaverOrigin | null {
  if (placeId === null || !label || !opensNaver(rule, placeId)) return null;
  return { placeId, label };
}

// 네이버 지도 이름 검색. 이름표와 사람이 고른 지역의 이름(#109, 우리 표)만 넘긴다: Google 좌표·장소 id 는 Google 이 아닌 지도와 함께 쓰지 못한다(Google 약관).
// 네이버는 휴대폰 현재 위치 근처부터 찾으므로 지역 이름을 앞에 붙인다("부산 청춘회집"). 이름표가 이미 지역 이름으로 시작하면("부산 청춘회집") 붙이지 않는다.
// 이름표 속 낱말과 비교하지 않는다: "대구뽈찜"·"고성 막국수"(강원/경남)처럼 지역이 빠지면 안 되는 이름이 있다.
export function naverSearchQuery(
  label: string,
  regionHint: string | null,
): string {
  if (regionHint === null) return label;
  if (label === regionHint || label.startsWith(`${regionHint} `)) return label;
  return `${regionHint} ${label}`;
}

export function naverSearchUrl(
  label: string,
  regionHint: string | null = null,
): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(naverSearchQuery(label, regionHint))}`;
}

// 목록의 장소(placeId)면 규칙의 지역 이름을 붙인다. 잔뼈 장소·글자만 적은 장소는 placeId 가 null 이라 이름표만.
export function naverPlaceUrl(
  rule: NaverRule,
  placeId: string | null,
  label: string,
): string {
  return naverSearchUrl(
    label,
    placeId !== null ? (rule.hints[placeId] ?? null) : null,
  );
}

import { logServerError, startMapCall } from "@/lib/server-error";
import "server-only";
import type { LatLng } from "@/lib/geo";
import {
  summarizeTransit,
  summarizeWalk,
  type TransitSummary,
  type WalkSummary,
} from "@/lib/leg-display";
import {
  EMPTY_REGION_IDS,
  type FetchedRegion,
  NEARBY_OFFSETS,
  pickRegionIds,
  type RegionIds,
  withNearbyRegion,
} from "@/lib/region-ids";
import { regionIsMetroCounty } from "@/lib/region-lookup";

// Google Places API (New) Place Details, Routes API computeRoutes, Geocoding API v4 역지오코딩 호출.
// 서버 키는 머리글로만 보내고, 로그에는 태그·동작·HTTP 상태·Google 의 error.status 만 남긴다.
// 회원이 눌러서 부르는 새 길은 바로 앞에서 allowExternalCall(external-call-limit.ts, #332)로 회원별 횟수를 센다.

const PLACES_URL = "https://places.googleapis.com/v1/places";
const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const GEOCODE_URL = "https://geocode.googleapis.com/v4/geocode/location";
const TIMEOUT_MS = 5000;

const TRANSIT_FIELD_MASK = [
  "routes.duration",
  "routes.distanceMeters",
  "routes.polyline.encodedPolyline",
  "routes.legs.steps.transitDetails.transitLine.nameShort",
  "routes.legs.steps.transitDetails.transitLine.name",
  "routes.legs.steps.transitDetails.transitLine.vehicle.type",
].join(",");
const WALK_FIELD_MASK = "routes.duration,routes.polyline.encodedPolyline";

type Result = { ok: true; body: unknown } | { ok: false; status: number };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function serverKey(): string | null {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  return key ? key : null;
}

// Google 오류 본문의 error.status("NOT_FOUND" 등)만 꺼낸다. 본문 전체는 쓰지 않는다.
function errorStatus(body: unknown): string | null {
  if (!isRecord(body) || !isRecord(body.error)) return null;
  const s = body.error.status;
  return typeof s === "string" ? s : null;
}

async function call(
  tag: "places" | "routes" | "geocoding",
  operation: string,
  key: string,
  url: string,
  fieldMask: string,
  init: { method: "GET" | "POST"; body?: unknown },
): Promise<(Result & { googleStatus?: string | null }) | null> {
  const finish = startMapCall(`google.${tag}`);
  let ok = false;
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": fieldMask,
        ...(init.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    let body: unknown = null;
    try {
      body = await res.json();
      ok = res.ok;
    } catch {
      if (res.ok) {
        logServerError(`[${tag}] ${operation}: 응답 형식 오류`);
        return null;
      }
    }
    if (!res.ok) {
      const gs = errorStatus(body);
      logServerError(
        `[${tag}] ${operation}: HTTP ${res.status}${gs ? ` ${gs}` : ""}`,
      );
      return { ok: false, status: res.status, googleStatus: gs };
    }
    return { ok: true, body };
  } catch (error) {
    const name = error instanceof Error ? error.name : "unknown";
    logServerError(`[${tag}] ${operation}: 요청 실패 ${name}`);
    return null;
  } finally {
    finish(ok);
  }
}

function placeUrl(googlePlaceId: string): string {
  return `${PLACES_URL}/${encodeURIComponent(googlePlaceId)}`;
}

export async function fetchPlaceCoords(
  googlePlaceId: string,
): Promise<
  { ok: true; lat: number; lng: number } | { ok: false; notFound: boolean }
> {
  const key = serverKey();
  if (!key) return { ok: false, notFound: false };
  const res = await call(
    "places",
    "coords",
    key,
    placeUrl(googlePlaceId),
    "location",
    { method: "GET" },
  );
  if (!res) return { ok: false, notFound: false };
  if (!res.ok) {
    // Google 은 풀 수 없는 id 에 404 가 아니라 400 INVALID_ARGUMENT 를 준다(2026-11-18 확인).
    return {
      ok: false,
      notFound:
        res.status === 404 ||
        res.googleStatus === "NOT_FOUND" ||
        (res.status === 400 && res.googleStatus === "INVALID_ARGUMENT"),
    };
  }
  const loc = isRecord(res.body) ? res.body.location : null;
  if (
    isRecord(loc) &&
    typeof loc.latitude === "number" &&
    typeof loc.longitude === "number" &&
    Number.isFinite(loc.latitude) &&
    Number.isFinite(loc.longitude)
  ) {
    return { ok: true, lat: loc.latitude, lng: loc.longitude };
  }
  logServerError("[places] coords: 응답 형식 오류");
  return { ok: false, notFound: false };
}

// 나라 코드와 시간대. 어떤 실패든 null 이다(호출한 쪽은 안내와 시간 계산을 건너뛴다).
export async function fetchPlaceRegion(
  googlePlaceId: string,
): Promise<{ countryCode: string | null; timeZone: string | null } | null> {
  const key = serverKey();
  if (!key) return null;
  const res = await call(
    "places",
    "region",
    key,
    placeUrl(googlePlaceId),
    "addressComponents,timeZone",
    { method: "GET" },
  );
  if (!res?.ok || !isRecord(res.body)) return null;

  let countryCode: string | null = null;
  if (Array.isArray(res.body.addressComponents)) {
    for (const c of res.body.addressComponents) {
      if (
        isRecord(c) &&
        Array.isArray(c.types) &&
        c.types.includes("country") &&
        typeof c.shortText === "string" &&
        c.shortText !== ""
      ) {
        countryCode = c.shortText;
        break;
      }
    }
  }
  const tz = res.body.timeZone;
  const timeZone =
    isRecord(tz) && typeof tz.id === "string" && tz.id !== "" ? tz.id : null;
  return { countryCode, timeZone };
}

// 좌표가 속한 나라·도·시군의 Google 지역 Place ID(#133). 이름·주소는 받지 않는다(필드 마스크 placeId·types).
// 어떤 실패든 checked=false(일시적 실패)로 돌려 장소 저장은 계속하고, 지도 칸 로더가 나중에 다시 묻는다.
export async function fetchRegionIds(coords: LatLng): Promise<FetchedRegion> {
  const failed: FetchedRegion = { ids: EMPTY_REGION_IDS, checked: false };
  const key = serverKey();
  if (!key) return failed;
  const first = await askRegion(key, coords);
  if (first === null) return failed;
  // 해안 끝 장소는 나라만 온다. 주변 점(약 300m) 넷을 한꺼번에 물어 순서(북·서·남·동)대로 처음 나온 도를 쓴다
  // (NEARBY_OFFSETS). 장소 넣기가 기다리는 시간은 한 번 묻는 것과 같다. 주변 점 묻기가 실패해도 첫 답(나라만)으로 저장한다.
  if (first.regionPlaceId === null && first.countryPlaceId !== null) {
    const answers = await Promise.all(
      NEARBY_OFFSETS.map(([dLat, dLng]) =>
        askRegion(key, { lat: coords.lat + dLat, lng: coords.lng + dLng }),
      ),
    );
    for (const nearby of answers) {
      const merged = nearby ? withNearbyRegion(first, nearby) : null;
      if (merged) return { ids: merged, checked: true };
    }
  }
  return { ids: first, checked: true };
}

// 역지오코딩 한 번. 실패하면 null. 분당 한도에 순간적으로 걸리면(429) 잠깐 쉬고 한 번만 다시 묻는다.
async function askRegion(
  key: string,
  coords: LatLng,
): Promise<RegionIds | null> {
  const url = `${GEOCODE_URL}?${new URLSearchParams({
    "location.latitude": String(coords.lat),
    "location.longitude": String(coords.lng),
  })}`;
  const ask = () =>
    call("geocoding", "region", key, url, "results.placeId,results.types", {
      method: "GET",
    });
  let res = await ask();
  if (res && !res.ok && res.status === 429) {
    await new Promise((r) => setTimeout(r, 800));
    res = await ask();
  }
  if (!res?.ok) return null;
  const picked = pickRegionIds(res.body, regionIsMetroCounty);
  if (!picked.ok) {
    logServerError("[geocoding] region: 응답 형식 오류");
    return null;
  }
  return picked.ids;
}

function waypoint(p: LatLng) {
  return { location: { latLng: { latitude: p.lat, longitude: p.lng } } };
}

export async function fetchTransit(
  from: LatLng,
  to: LatLng,
  at: { kind: "arrival" | "departure"; instant: Date } | null,
): Promise<{ ok: true; summary: TransitSummary | null } | { ok: false }> {
  const key = serverKey();
  if (!key) return { ok: false };
  const body: Record<string, unknown> = {
    origin: waypoint(from),
    destination: waypoint(to),
    travelMode: "TRANSIT",
    languageCode: "ko",
  };
  if (at) {
    body[at.kind === "arrival" ? "arrivalTime" : "departureTime"] =
      at.instant.toISOString();
  }
  const res = await call(
    "routes",
    "transit",
    key,
    ROUTES_URL,
    TRANSIT_FIELD_MASK,
    { method: "POST", body },
  );
  if (!res?.ok) return { ok: false };
  return { ok: true, summary: summarizeTransit(res.body) };
}

export async function fetchWalk(
  from: LatLng,
  to: LatLng,
): Promise<{ ok: true; summary: WalkSummary | null } | { ok: false }> {
  const key = serverKey();
  if (!key) return { ok: false };
  const res = await call("routes", "walk", key, ROUTES_URL, WALK_FIELD_MASK, {
    method: "POST",
    body: {
      origin: waypoint(from),
      destination: waypoint(to),
      travelMode: "WALK",
      languageCode: "ko",
    },
  });
  if (!res?.ok) return { ok: false };
  return { ok: true, summary: summarizeWalk(res.body) };
}

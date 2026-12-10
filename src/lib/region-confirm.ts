// 자동으로 정해진 지역(region_source='google')을 사람이 한 번에 확인하기(#109, 사용자 결정 2026-12-10).
// 확인한 지역만 네이버 검색어에 붙는다(trip-regions.ts loadNaverRule). node --test 로 시험하므로 값 import 는 ids.ts 만.
import { isUuid } from "./ids.ts";
import type { RegionIds } from "./region-ids.ts";

// 화면이 보여 준 장소별 지역. 서버는 DB 값이 이것과 그대로일 때만 확인으로 바꾼다(그 사이 바뀐 값은 확인하지 않음).
export type SeenRegion = { placeId: string } & RegionIds;

// 한 여행의 장소 상한(MAX_PLACES_PER_TRIP)과 같다.
export const MAX_SEEN_REGIONS = 100;
const MAX_ID_LENGTH = 300;

function idOrNull(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  if (value.length < 1 || value.length > MAX_ID_LENGTH) return undefined;
  return value;
}

// 클라이언트가 보낸 값은 믿지 않는다. 형식이 하나라도 틀리면 null(아무것도 바꾸지 않음).
export function parseSeenRegions(value: unknown): SeenRegion[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length < 1 || value.length > MAX_SEEN_REGIONS) return null;
  const out: SeenRegion[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return null;
    const e = entry as Record<string, unknown>;
    if (typeof e.placeId !== "string" || !isUuid(e.placeId)) return null;
    if (seen.has(e.placeId)) return null;
    seen.add(e.placeId);
    const countryPlaceId = idOrNull(e.countryPlaceId);
    const regionPlaceId = idOrNull(e.regionPlaceId);
    const cityPlaceId = idOrNull(e.cityPlaceId);
    if (
      countryPlaceId === undefined ||
      regionPlaceId === undefined ||
      cityPlaceId === undefined ||
      regionPlaceId === null
    ) {
      return null;
    }
    out.push({
      placeId: e.placeId,
      countryPlaceId,
      regionPlaceId,
      cityPlaceId,
    });
  }
  return out;
}

// "부산 5곳 · 부산 기장 1곳": 많은 지역부터, 같으면 먼저 나온 순서.
export function summarizeHints(hints: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const hint of hints) counts.set(hint, (counts.get(hint) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([hint, n]) => `${hint} ${n}곳`)
    .join(" · ");
}

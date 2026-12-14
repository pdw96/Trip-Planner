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

// 지역마다 그 지역으로 정해진 장소 이름표: "부산 기장 (아난티 코브)"(#277, 사용자 결정 2026-12-14).
// 장소가 많은 지역부터, 같으면 먼저 나온 순서. 이름표는 지역마다 처음 MAX_LABELS_SHOWN 개만 쓰고 나머지는 "외 N곳".
export const MAX_LABELS_SHOWN = 3;

export function regionLines(
  entries: readonly { hint: string; label: string }[],
): string[] {
  const groups = new Map<string, string[]>();
  for (const { hint, label } of entries) {
    const labels = groups.get(hint);
    if (labels) labels.push(label);
    else groups.set(hint, [label]);
  }
  return [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([hint, labels]) => {
      const shown = labels.slice(0, MAX_LABELS_SHOWN).join(", ");
      const rest = labels.length - MAX_LABELS_SHOWN;
      return `${hint} (${rest > 0 ? `${shown} 외 ${rest}곳` : shown})`;
    });
}

// [닫기]로 접은 장소 목록(이 브라우저의 localStorage, #277). 접을 때 보이던 장소를 모두 덮으면 접힌 채 둔다.
// 확인할 장소가 새로 생기면 덮지 못하므로 다시 보인다. 저장 값이 깨졌으면 접지 않은 것으로 본다.
export function closedValue(placeIds: readonly string[]): string {
  return JSON.stringify([...placeIds]);
}

export function closedCovers(
  stored: string | null,
  placeIds: readonly string[],
): boolean {
  if (stored === null) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return false;
  }
  if (!Array.isArray(parsed)) return false;
  const closed = new Set(parsed.filter((x) => typeof x === "string"));
  return placeIds.every((id) => closed.has(id));
}

import "server-only";
import { drawMap, type MapDrawing, type MapShape, toneOf } from "@/lib/geo-svg";
import { loadCountryGeo, logMissingGeo } from "@/lib/region-geo-lookup";
import { regionChildren } from "@/lib/region-lookup";
import type { VisitedBig } from "@/lib/regions";

// 다녀온 곳 지도 입력을 만들어 그린다(#126). 경계는 서버에서만 쓰고 path 글자만 돌려준다.
export async function unitMap(big: VisitedBig): Promise<MapDrawing | null> {
  const logged = new Set<string>(); // 요청(= 이 호출)마다 한 번
  const geo = await loadCountryGeo(
    big.countryCode === "KR" ? "KR" : big.countryCode,
  );
  if (!geo) {
    logMissingGeo(big.id, logged);
    return null;
  }
  const outline = geo.units[big.id];
  if (!outline) {
    logMissingGeo(big.id, logged);
    return null;
  }
  const shapes: MapShape[] = [];
  if (big.divisible) {
    const visited = new Map<string, number>();
    for (const s of big.smalls) {
      if (s.id !== null) visited.set(s.id, s.tripIds.length);
    }
    for (const child of regionChildren(big.id)) {
      const rings = geo.parts[child.id];
      const count = visited.get(child.id);
      if (!rings) {
        if (count !== undefined) logMissingGeo(child.id, logged);
        continue;
      }
      shapes.push({
        id: child.id,
        rings,
        tone: count === undefined ? 0 : toneOf(count),
        label: count === undefined ? null : child.name,
      });
    }
  }
  return drawMap({
    outline,
    outlineTone: big.divisible ? 0 : toneOf(big.tripIds.length),
    shapes,
    keepFarIslands: big.countryCode === "KR",
    width: 358,
    height: 300,
  });
}

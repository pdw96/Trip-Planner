import "server-only";
import { GEO_LOADERS, type RegionGeo } from "./region-geo";

// 나라 하나의 경계 파일만 불러온다(#126). 로더가 없는 나라는 null. 경계는 브라우저로 보내지 않는다.
export async function loadCountryGeo(
  countryCode: string,
): Promise<RegionGeo | null> {
  const load = Object.hasOwn(GEO_LOADERS, countryCode)
    ? GEO_LOADERS[countryCode]
    : undefined;
  if (!load) return null;
  try {
    return (await load()).GEO;
  } catch {
    // 경계를 못 불러오면 그리지 못할 뿐이다(설계 §6.3).
    logMissingGeo(countryCode);
    return null;
  }
}

// 고정 문구 + 지역 ID 만(회원 데이터 없음, 설계 §6.3). "요청마다 한 번"은 부르는 쪽이 넘긴 logged 로 지킨다.
export function logMissingGeo(id: string, logged?: Set<string>): void {
  if (logged) {
    if (logged.has(id)) return;
    logged.add(id);
  }
  console.warn(`[region-geo] 경계 없음: ${id}`);
}

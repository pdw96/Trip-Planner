import "server-only";
import { cache } from "react";
import type { RegionIds } from "./region-ids";
import { REGION_ROWS } from "./region-table";
import {
  indexRegions,
  isMetroCounty,
  isValidRegionPick,
  regionLabel,
  regionPickerOptions,
} from "./regions";

// 실제 지역 표(region-table.ts)를 묶은 서버 전용 래퍼(#133). 표는 브라우저로 보내지 않는다.

const index = indexRegions(REGION_ROWS);

// 표에 없는 ID 는 요청마다 한 번만 로그에 남긴다(Google ID 라 남겨도 된다, 설계 §6.7).
const loggedThisRequest = cache(() => new Set<string>());
const KIND: (keyof RegionIds)[] = [
  "countryPlaceId",
  "regionPlaceId",
  "cityPlaceId",
];

export function placeRegionLabel(ids: RegionIds): {
  countryCode: string | null;
  label: string;
} {
  const { countryCode, label, unknownIds } = regionLabel(index, ids);
  const logged = loggedThisRequest();
  for (const id of unknownIds) {
    if (logged.has(id)) continue;
    logged.add(id);
    const kind = KIND.find((k) => ids[k] === id) ?? "unknown";
    console.warn(`[regions] 표에 없는 ID: ${kind} ${id}`);
  }
  return { countryCode, label };
}

export function regionIsMetroCounty(placeId: string): boolean {
  return isMetroCounty(index, placeId);
}

export function regionOptions(countryPlaceId: string | null) {
  return regionPickerOptions(index, countryPlaceId);
}

export function isValidPick(pick: RegionIds): boolean {
  return isValidRegionPick(index, pick);
}

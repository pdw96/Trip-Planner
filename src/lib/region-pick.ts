import "server-only";
import type { FetchedRegion, RegionIds } from "./region-ids";
import { isValidPick, placeNaverHint } from "./region-lookup";

// 양식의 지역 칸(region-field.tsx)이 보낸 지역(#133). 칸이 값을 보낼 때만 regionPlaceId 가 온다(아니면 undefined).
// 빈 칸은 null. 표에 있는지·위 지역이 맞는지는 isValidPick 이 본다.
export function readRegionPick(formData: FormData): RegionIds | undefined {
  if (!formData.has("regionPlaceId")) return undefined;
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" && value !== "" ? value : null;
  };
  return {
    countryPlaceId: field("countryPlaceId"),
    regionPlaceId: field("regionPlaceId"),
    cityPlaceId: field("cityPlaceId"),
  };
}

// 새 장소를 넣는 양식이 보낸 지역(#247). 사람이 지역을 보고 넣었으므로 출처 'user' 로 저장한다.
// 네이버 검색어에 붙일 수 있는(표에 있는 한국 지역) 값일 때만 쓰고, 아니면 null — 지금처럼 Google 에 묻는다.
export function newPlaceRegionPick(formData: FormData): FetchedRegion | null {
  const pick = readRegionPick(formData);
  if (!pick || !isValidPick(pick) || placeNaverHint(pick) === null) {
    return null;
  }
  return { ids: pick, checked: true, byUser: true };
}

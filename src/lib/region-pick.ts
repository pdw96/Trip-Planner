import "server-only";
import {
  type FetchedRegion,
  type RegionIds,
  regionPickFrom,
} from "./region-ids";
import { isValidPick } from "./region-lookup";

// 양식의 지역 칸이 보낸 지역(#133). 보내지 않았으면 undefined.
export function readRegionPick(formData: FormData): RegionIds | undefined {
  return regionPickFrom((name) => formData.get(name));
}

// 새 장소를 넣는 양식이 보낸 지역(#247). 보낸 지역은 사람이 보고 넣은 것이라 출처 'user' 로 저장한다.
// 보내지 않았으면 region=null(지금처럼 Google 에 묻는다). 표에 맞지 않으면 ok=false — 고친 지역을 말없이 버리지 않고
// "지역을 다시 골라 주세요" 로 돌려준다(장소 고치기와 같다).
export type NewPlaceRegionPick =
  | { ok: true; region: FetchedRegion | null }
  | { ok: false };

export function newPlaceRegionPick(formData: FormData): NewPlaceRegionPick {
  const pick = readRegionPick(formData);
  if (pick === undefined) return { ok: true, region: null };
  if (!isValidPick(pick)) return { ok: false };
  return { ok: true, region: { ids: pick, checked: true, byUser: true } };
}

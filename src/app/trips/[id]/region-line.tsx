import type { TripDetailData } from "@/db/queries/detail-regions";
import { detailRegions } from "../trip-regions";

// 제목과 같은 스냅숏에서 지역을 계산한다.
export function RegionLine({ detail }: { detail: TripDetailData }) {
  return <>{detailRegions(detail).full} · </>;
}

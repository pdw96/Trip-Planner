import { getTripDetail } from "@/db/queries/trip-detail";
import type { TripWithAccess as Trip } from "@/db/queries/trips";
import { TripMapPanel } from "./map-loader";
import { mapModel } from "./map-model";
import { RegionConfirmBar } from "./region-confirm-bar";

export async function MapSection({
  userId,
  trip,
}: {
  userId: string;
  trip: Trip;
}) {
  const detail = await getTripDetail(userId, trip.id);
  if (!detail) return null;
  const { unconfirmed, panel } = await mapModel(userId, detail);
  return (
    <>
      {unconfirmed && <RegionConfirmBar tripId={trip.id} {...unconfirmed} />}
      <TripMapPanel {...panel} />
    </>
  );
}

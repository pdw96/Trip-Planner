import { homeModel } from "./home-model";
import { NextTripCard } from "./next-trip-card";
export async function NextTripSection({ userId }: { userId: string }) {
  return <NextTripCard {...(await homeModel(userId))} />;
}

"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { createTrip, deleteTrip, updateTrip } from "@/db/queries/trips";
import { readBase, untouched } from "@/lib/form-base";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { getCurrentUser } from "@/lib/session";
import {
  parseTripInput,
  parseTripKind,
  type TripFields,
  type TripFormState,
} from "@/lib/trip-input";
import { SAVE_FAILED } from "./messages";

// FormData 를 통째로 넘기지 않고 필요한 필드만 문자열로 꺼낸다.
function readTripFields(formData: FormData): TripFields {
  const field = (name: keyof TripFields) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    title: field("title"),
    startDate: field("startDate"),
    endDate: field("endDate"),
    notes: field("notes"),
  };
}

export async function createTripAction(
  _prev: TripFormState,
  formData: FormData,
): Promise<TripFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readTripFields(formData);
  const rawKind = formData.get("kind");
  const kindValue = typeof rawKind === "string" ? rawKind : "";
  const parsed = parseTripInput(values);
  const kind = parseTripKind(kindValue, kakaoMapsEnabled());
  if (!parsed.ok || !kind.ok) {
    return {
      values,
      kind: kindValue,
      errors: {
        ...(parsed.ok ? {} : parsed.errors),
        ...(kind.ok ? {} : { kind: kind.error }),
      },
      formError: null,
    };
  }

  let id: string;
  try {
    id = await createTrip(user.id, parsed.value, kind.kind);
  } catch {
    return { values, kind: kindValue, errors: {}, formError: SAVE_FAILED };
  }

  revalidatePath("/", "layout");
  redirect(`/trips/${id}`);
}

// tripId 는 bind 로 오지만 클라이언트가 바꿀 수 있는 값이다. 쿼리의 uuid 검사와 userId 범위가 막는다.
export async function updateTripAction(
  tripId: string,
  _prev: TripFormState,
  formData: FormData,
): Promise<TripFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readTripFields(formData);
  const parsed = parseTripInput(values);
  if (!parsed.ok) return { values, errors: parsed.errors, formError: null };

  let updated: boolean;
  try {
    // 손대지 않은 칸은 쓰지 않는다(#347, form-base.ts): 양식을 연 사이 다른 사람이 고친 값을 덮지 않는다.
    // 날짜는 둘 중 하나라도 고쳤으면 함께 쓴다(시작일·종료일을 짝으로 검증했다).
    const base = readBase(formData, ["title", "startDate", "endDate", "notes"]);
    const { title, startDate, endDate, notes } = parsed.value;
    const datesKept =
      untouched(base, values, "startDate") &&
      untouched(base, values, "endDate");
    updated = await updateTrip(user.id, tripId, {
      ...(untouched(base, values, "title") ? {} : { title }),
      ...(datesKept ? {} : { startDate, endDate }),
      ...(untouched(base, values, "notes") ? {} : { notes }),
    });
  } catch {
    return { values, errors: {}, formError: SAVE_FAILED };
  }
  if (!updated) notFound();

  revalidatePath("/", "layout");
  revalidatePath(`/trips/${tripId}`);
  redirect(`/trips/${tripId}`);
}

export async function deleteTripAction(
  tripId: string,
): Promise<{ error: string }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  let deleted: boolean;
  try {
    deleted = await deleteTrip(user.id, tripId);
  } catch {
    return { error: SAVE_FAILED };
  }
  if (!deleted) notFound();

  revalidatePath("/", "layout");
  redirect("/");
}

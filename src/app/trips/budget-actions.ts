"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  actualOf,
  countBudgetItems,
  createExtraItem,
  deleteExtraItem,
  getExtraItem,
  getTripBudget,
  MAX_BUDGET_ITEMS_PER_TRIP,
  updateExtraItem,
} from "@/db/queries/budget";
import { getTrip } from "@/db/queries/trips";
import {
  EMPTY_EXTRA_ITEM_FIELDS,
  type ExtraItemFields,
  hasCurrencyError,
  parseExtraItem,
} from "@/lib/budget-input";
import type { Side } from "@/lib/budget-wallets";
import { tripDays } from "@/lib/schedule";
import { getCurrentUser } from "@/lib/session";
import { todayInSeoul } from "@/lib/trip-dates";
import { allowedOf, readFields } from "./budget-fields";
import { moneyParsers, resolveActualRate } from "./budget-rate";
import { BUDGET_ITEM_LIMIT, BUDGET_NOT_SET, SAVE_FAILED } from "./messages";

// 예산 Server Action(#14). tripId·itemId 는 bind 로 오지만 클라이언트가 바꿀 수 있는 값이다.
// 쿼리의 uuid 검사와 여행 접근 조건(userId 범위)이 막는다. 남의 것과 없는 것은 똑같이 찾을 수 없음.
// 금액 검증에는 그 여행의 통화(예산 설정)가 필요해, 설정·일정을 userId 범위 쿼리로 읽은 뒤 필드를 검증한다
// (CLAUDE.md 순서의 예외. 읽기만 하고, 쓰기는 검증 뒤에 한다).
// 예산 설정 저장도 같은 예외다: 방식 검증에 지금 방식(설정)과 주인인지(여행)가 필요해 둘을 먼저 읽는다.

type Errors<T> = Partial<Record<keyof T, string>>;

export type ExtraItemFormState = {
  values: ExtraItemFields;
  errors: Errors<ExtraItemFields>;
  formError: string | null;
  savedAt: number | null;
};

function tripPath(tripId: string): string {
  return `/trips/${tripId}`;
}

const EXTRA_FIELDS = [
  "side",
  "title",
  "date",
  "estimateAmount",
  "estimateCurrency",
  "actualAmount",
  "actualCurrency",
  "actualPaidOn",
  "actualRate",
] as const;

// 통화 칸이 이 여행의 통화가 아니면(다른 사람이 그 사이 통화를 바꿈) 화면을 새로 그려 바뀐 통화를 고를 수 있게 한다.
// 그러지 않으면 양식을 닫았다 열어도 옛 통화만 있어 새로 고칠 때까지 같은 오류가 난다(#120).
function staleCurrencyRefresh(
  tripId: string,
  errors: Partial<Record<string, string>>,
) {
  if (hasCurrencyError(errors)) revalidatePath(tripPath(tripId));
}

// 여행 날짜 목록과(고치기면) 그 항목의 지금 날짜. 기간 밖으로 밀려난 항목도 날짜를 그대로 두고 고칠 수 있게.
function allowedDates(
  trip: { startDate: string; endDate: string },
  current: string | null,
): string[] {
  const dates = tripDays(trip.startDate, trip.endDate).map((d) => d.date);
  return current && !dates.includes(current) ? [...dates, current] : dates;
}

export async function createExtraItemAction(
  tripId: string,
  prev: ExtraItemFormState,
  formData: FormData,
): Promise<ExtraItemFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readFields(formData, EXTRA_FIELDS);
  const fail = (formError: string | null, errors = {}) => ({
    values,
    errors,
    formError,
    savedAt: prev.savedAt,
  });
  const [trip, settings] = await Promise.all([
    getTrip(user.id, tripId),
    getTripBudget(user.id, tripId),
  ]);
  if (!trip) notFound();
  if (!settings) return fail(BUDGET_NOT_SET);
  const parsed = parseExtraItem(values, allowedOf(settings), moneyParsers, {
    defaultPaidOn: todayInSeoul(),
    tripDates: allowedDates(trip, null),
  });
  if (!parsed.ok) {
    staleCurrencyRefresh(tripId, parsed.errors);
    return fail(null, parsed.errors);
  }

  let id: string | null;
  try {
    if (
      (await countBudgetItems(user.id, tripId)) >= MAX_BUDGET_ITEMS_PER_TRIP
    ) {
      return fail(BUDGET_ITEM_LIMIT);
    }
    const actual = parsed.value.actual
      ? await resolveActualRate(parsed.value.actual, null, settings)
      : null;
    // 서버는 두 쪽 모두 받는다. 어느 쪽 [+ 지출]을 보일지는 화면이 정하고, 내 돈 행의 주인은
    // 쿼리가 user.id 로 정하므로(폼 입력 아님) 남의 내 돈으로 넣을 수 없다. 보안 영향 없음.
    id = await createExtraItem(user.id, tripId, parsed.value.side, {
      title: parsed.value.title,
      date: parsed.value.date,
      estimate: parsed.value.estimate,
      actual,
    });
  } catch {
    return fail(SAVE_FAILED);
  }
  // 확인과 넣기 사이에 설정 통화가 바뀌는 등으로 걸리지 않음.
  if (id === null) return fail(SAVE_FAILED);

  revalidatePath(tripPath(tripId));
  return {
    values: {
      ...EMPTY_EXTRA_ITEM_FIELDS,
      date: values.date,
      side: values.side,
    },
    errors: {},
    formError: null,
    savedAt: Date.now(),
  };
}

export async function updateExtraItemAction(
  tripId: string,
  itemId: string,
  prev: ExtraItemFormState,
  formData: FormData,
): Promise<ExtraItemFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readFields(formData, EXTRA_FIELDS);
  const fail = (formError: string | null, errors = {}) => ({
    values,
    errors,
    formError,
    savedAt: prev.savedAt,
  });
  const [trip, settings, current] = await Promise.all([
    getTrip(user.id, tripId),
    getTripBudget(user.id, tripId),
    getExtraItem(user.id, tripId, itemId),
  ]);
  if (!trip || !current) notFound();
  if (!settings) return fail(BUDGET_NOT_SET);
  // 고치기는 쪽을 바꾸지 않는다(행의 owner_user_id 유지). 보낸 side 는 무시하고 그 행의 쪽으로 검증한다.
  const side: Side = current.ownerUserId === null ? "shared" : "mine";
  const parsed = parseExtraItem(
    { ...values, side },
    allowedOf(settings),
    moneyParsers,
    {
      defaultPaidOn: todayInSeoul(),
      tripDates: allowedDates(trip, current.date),
    },
  );
  if (!parsed.ok) {
    staleCurrencyRefresh(tripId, parsed.errors);
    return fail(null, parsed.errors);
  }

  let updated: boolean;
  try {
    const actual = parsed.value.actual
      ? await resolveActualRate(
          parsed.value.actual,
          actualOf(current),
          settings,
        )
      : null;
    updated = await updateExtraItem(user.id, tripId, itemId, {
      title: parsed.value.title,
      date: parsed.value.date,
      estimate: parsed.value.estimate,
      actual,
    });
  } catch {
    return fail(SAVE_FAILED);
  }
  if (!updated) return fail(SAVE_FAILED);

  revalidatePath(tripPath(tripId));
  return {
    values: { ...values, side },
    errors: {},
    formError: null,
    savedAt: Date.now(),
  };
}

export async function deleteExtraItemAction(
  tripId: string,
  itemId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // 다른 사람이 먼저 지운 항목이면 "ok" 라 목록만 새로 고친다(#277).
  if ((await deleteExtraItem(user.id, tripId, itemId)) === "missing") {
    notFound();
  }

  revalidatePath(tripPath(tripId));
}

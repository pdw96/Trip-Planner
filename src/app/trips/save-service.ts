import "server-only";

import {
  getActualInput,
  getBudgetSettingsInput,
  setPersonalBudget,
  setScheduleItemActual,
  upsertTripBudget,
} from "@/db/queries/budget";
import { setScheduleItemDone } from "@/db/queries/schedule-items";
import type { ActualMoney } from "@/lib/budget";
import {
  type BudgetSettingsFields,
  EMPTY_AMOUNT_FIELDS,
  hasCurrencyError,
  parseAmountFields,
  parseBudgetSettings,
  parseSide,
  writesPersonalBudget,
  writesSharedSettings,
} from "@/lib/budget-input";
import type { Side } from "@/lib/budget-wallets";
import { type SavedData, savedData } from "./[id]/saved-data";
import { allowedOf, readFields } from "./budget-fields";
import { moneyParsers, resolveActualRate } from "./budget-rate";
import {
  BUDGET_CURRENCY_CHANGED,
  BUDGET_CURRENCY_LOCKED,
  BUDGET_NOT_SET,
  PERSONAL_BUDGET_SAVE_FAILED,
  SAVE_FAILED,
} from "./messages";

type Errors<T> = Partial<Record<keyof T, string>>;
export type BudgetSettingsFormState = {
  patch?: SavedData;
  values: BudgetSettingsFields;
  errors: Errors<BudgetSettingsFields>;
  formError: string | null;
  savedAt: number | null;
};

export const SETTINGS_FIELDS = [
  "mode",
  "totalAmount",
  "myTotal",
  "currency",
  "localCurrency",
  "plannedRate",
] as const;

export async function saveBudgetSettings(
  user: { id: string },
  tripId: string,
  formData: FormData,
): Promise<BudgetSettingsFormState | null> {
  const values = readFields(formData, SETTINGS_FIELDS);
  const fail = (formError: string | null, errors = {}) => ({
    values,
    errors,
    formError,
    savedAt: null,
  });
  // 방식은 여행 주인만 바꾼다(#89). 주인이 아니면 보낸 mode 를 무시하고 지금 방식으로 검증한다.
  // 이 판단은 검증용이고, 실제로 막는 것은 upsertTripBudget 의 주인 조건이다.
  const context = await getBudgetSettingsInput(user.id, tripId);
  if (!context) return null;
  const { trip, config } = context;
  // 모임 값을 쓰는 저장인가(처음 정하기·낡은 양식은 언제나, 아니면 모임 칸을 고쳤을 때만 — 아래 writeShared).
  const sharedDirty = writesSharedSettings(
    config !== null,
    formData.get("sharedDirty"),
  );
  // 보기만(#104)은 모임 설정을 쓰지 못한다(통화·방식·모임 총액은 모두의 것이라 주인·고치기만 정한다).
  // - 설정을 처음 만들기: 화면은 이 양식을 그리지 않아 꾸민 요청만 온다. 설정 없이는 내 예산도 쓸 곳이 없다.
  // - 모임 칸을 고친 저장: 양식을 연 사이 보기만이 된 사람이다. 모임 값을 말없이 버리고 "저장됨" 을 보이지 않는다.
  // 둘 다 찾을 수 없음으로 돌린다. 보기만 화면의 양식(mineOnly)은 모임 칸을 숨은 칸으로만 보내 sharedDirty 가 비어 걸리지 않는다.
  if (!trip.canEdit && sharedDirty) return null;
  const parsed = parseBudgetSettings(values, moneyParsers, {
    currentMode: config?.mode ?? "shared",
    canChangeMode: trip.userId === user.id,
  });
  if (!parsed.ok) return fail(null, parsed.errors);
  const { currency, localCurrency, plannedRate, sharedTotal, mode, myTotal } =
    parsed.value;

  // 모임 값은 이 양식에서 고쳤을 때만 쓴다(처음 정하기·낡은 양식은 언제나). 내 예산만 저장하면
  // 양식을 연 뒤 다른 사람이 바꾼 모임 총액·환율을 옛 값으로 되돌리지 않게 설정 쓰기를 건너뛴다.
  // 보기만(#104)은 모임 설정을 쓰지 않는다(모임 칸을 고친 저장은 위에서 찾을 수 없음). 내 예산만 저장한다.
  const writeShared = trip.canEdit && sharedDirty;
  // 건너뛰면 방식도 바꾸지 않았으니 내 예산 판단은 지금 방식(config.mode)으로 한다.
  const effectiveMode = writeShared || !config ? mode : config.mode;

  if (writeShared) {
    let result: Awaited<ReturnType<typeof upsertTripBudget>>;
    try {
      result = await upsertTripBudget(user.id, tripId, {
        currency,
        localCurrency,
        plannedRate,
        sharedTotal,
        mode,
      });
    } catch {
      return fail(SAVE_FAILED);
    }
    if (result === "missing") return null;
    if (result === "locked") return fail(BUDGET_CURRENCY_LOCKED);
  }

  // 내 예산은 내 돈을 쓰는 방식일 때만 쓴다(빈칸이면 지움). 모임 통장으로 바꿀 때는 그대로 둔다.
  // 이 양식에서 내 예산 칸을 고쳤을 때만 쓴다(myDirty). 통화가 바뀌어 빈칸으로 열린 내 예산을 다른 칸만
  // 고친 저장이 지우지 않게(설계 §5.5). 칸이 없던 낡은 양식은 내 예산을 건드리지 않는다.
  if (
    effectiveMode !== "shared" &&
    writesPersonalBudget(formData.get("myDirty"), formData.has("myTotal"))
  ) {
    // 금액은 양식의 통화(currency)로 읽었다. 그 사이 예산 통화가 바뀌었으면 쿼리가 쓰지 않는다.
    let result: Awaited<ReturnType<typeof setPersonalBudget>> | "failed";
    try {
      result = await setPersonalBudget(user.id, tripId, myTotal, currency);
    } catch {
      result = "failed";
    }
    // 여행에 더는 들어갈 수 없으면 찾을 수 없음으로 처리한다.
    if (result === "missing") return null;
    if (result !== "ok") {
      const failed = (reason: string) => ({ ...fail(reason), patch: null });
      if (result === "currency-changed") return failed(BUDGET_CURRENCY_CHANGED);
      // 이번에 모임 설정을 쓰지 않았으면 저장된 것이 없으니 그냥 저장 실패다.
      // 모임 설정을 이미 저장했으면 내 예산만 못 했다고 알린다.
      return failed(writeShared ? PERSONAL_BUDGET_SAVE_FAILED : SAVE_FAILED);
    }
  }

  return {
    values,
    errors: {},
    formError: null,
    savedAt: Date.now(),
    patch: await savedData(user.id, tripId),
  };
}

// 완료 체크칸을 켠 뒤 열리는 실제 지출 칸(설계 §5.7.3, #89 §5.6). 빈칸이면 그 쪽 실제를 지운다.
// side: 어느 쪽(모임 / 내 돈) 실제인가. 서버는 두 쪽 모두 받는다(어느 쪽을 보일지는 화면이 정함).
// 완료 여부는 보지 않는다(미리 결제한 일정은 완료 전에도 실제가 있다).
// 결제일은 이미 적어 둔 같은 통화의 결제일, 없으면 그 일정 날짜. 환율은 자동(직접 고치기는 일정 고치기 양식).
export async function saveActual(
  user: { id: string },
  tripId: string,
  itemId: string,
  side: Side,
  amountText: string,
  currency: string,
): Promise<
  | { ok: true; patch: SavedData }
  | { ok: false; error: string; refresh?: boolean }
> {
  if (typeof amountText !== "string" || typeof currency !== "string") {
    return { ok: false, error: SAVE_FAILED };
  }
  const which = typeof side === "string" ? parseSide(side) : null;
  if (which === null) return { ok: false, error: SAVE_FAILED };

  try {
    const item = await getActualInput(user.id, tripId, itemId, which);
    if (!item) return { ok: false, error: SAVE_FAILED };
    const { settings, previous } = item;
    if (!settings) return { ok: false, error: BUDGET_NOT_SET };
    const parsed = parseAmountFields(
      {
        ...EMPTY_AMOUNT_FIELDS,
        actualAmount: amountText,
        actualCurrency: currency,
      },
      allowedOf(settings),
      moneyParsers,
      { actualShown: true, defaultPaidOn: item.date },
    );
    if (!parsed.ok) {
      const error =
        parsed.errors.actualAmount ??
        parsed.errors.actualCurrency ??
        SAVE_FAILED;
      return { ok: false, error, refresh: hasCurrencyError(parsed.errors) };
    }

    let actual: ActualMoney | null = null;
    const input = parsed.value.actual;
    if (input) {
      const paidOn =
        previous && previous.currency === input.currency && previous.paidOn
          ? previous.paidOn
          : input.paidOn;
      actual = await resolveActualRate(
        { ...input, paidOn, rateField: undefined },
        previous,
        settings,
      );
    }
    if (
      !(await setScheduleItemActual(user.id, tripId, itemId, which, actual))
    ) {
      return { ok: false, error: SAVE_FAILED };
    }
  } catch {
    return { ok: false, error: SAVE_FAILED };
  }

  return { ok: true, patch: await savedData(user.id, tripId) };
}
// 줄에서 바로 부르는 낙관적 갱신이라, 대상 없음과 저장 실패를 똑같이 { ok: false } 로 돌려준다
// (반응이 같으므로 남의 일정이 있는지 드러나지 않는다).
export async function saveDone(
  user: { id: string },
  tripId: string,
  itemId: string,
  done: boolean,
): Promise<{ ok: false } | { ok: true; patch: SavedData }> {
  if (typeof done !== "boolean") return { ok: false };

  let updated: boolean;
  try {
    // 완료를 풀어도 실제 지출은 지우지 않는다(#89 §5.6: 미리 결제한 일정, 사람마다인 실제).
    updated = await setScheduleItemDone(user.id, tripId, itemId, done);
  } catch {
    return { ok: false };
  }
  if (!updated) return { ok: false };

  return { ok: true, patch: await savedData(user.id, tripId) };
}

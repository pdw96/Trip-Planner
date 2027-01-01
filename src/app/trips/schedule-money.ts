import "server-only";

import { revalidatePath } from "next/cache";
import {
  actualOf,
  estimateOf,
  type getScheduleBudgetRows,
  getTripBudget,
  setScheduleItemAmounts,
  type TripBudgetConfig,
} from "@/db/queries/budget";
import type { BudgetItem } from "@/db/schema";
import type { ActualMoney, Money } from "@/lib/budget";
import {
  type AmountFields,
  hasCurrencyError,
  type ParsedAmounts,
  parseAmountFields,
  parseSide,
} from "@/lib/budget-input";
import type { Side } from "@/lib/budget-wallets";
import type { ScheduleFieldErrors, ScheduleFields } from "@/lib/schedule-input";
import { moneyParsers, resolveActualRate } from "./budget-rate";

// 양식이 금액 칸을 그린 쪽(hidden "sides", 예 "shared,mine", #89). 모르는 글자는 버린다.
// 칸이 없으면(그 칸이 생기기 전의 낡은 양식) 모임 쪽만 그린 것으로 본다. 그린 쪽만 읽고 쓴다
// (그리지 않은 쪽을 빈 값으로 읽어 저장된 금액을 지우지 않게).
export function readSides(formData: FormData): Side[] {
  const raw = formData.get("sides");
  return typeof raw === "string" ? sideList(raw) : ["shared"];
}

// 고치기 양식에서 예상 칸을 건드리지 않은 쪽(#347). 표시가 없는 양식(배포 전에 연 화면)은 보낸 예상을 쓴다.
export function readEstimateKept(formData: FormData): Side[] {
  const raw = formData.get("estimateKept");
  return typeof raw === "string" ? sideList(raw) : [];
}

function sideList(raw: string): Side[] {
  const sides: Side[] = [];
  for (const token of raw.split(",")) {
    const side = parseSide(token.trim());
    if (side !== null && !sides.includes(side)) sides.push(side);
  }
  return sides;
}

// --- 예산 금액 (#14, 쪽별 #89) ---
// 예산 설정이 있는 여행에서만 일정 양식의 금액 칸을 읽는다. 일정 쓰기(이미 데이터를 바꾸는 CTE)와 한 문에 합치지 않고,
// 일정을 저장한 뒤 금액이 바뀐 쪽만 쓴다. 금액만 실패하면 일정은 남기고 알린다(설계 §5.7.2).
// 쪽(모임 / 내 돈)마다 6칸이 따로 있다. 내 돈 칸은 mine* 이름으로 오고, 오류도 mine* 키로 돌려준다.
// 서버는 두 쪽 모두 받는다(어느 쪽을 보일지는 화면이 정함). 내 돈 행의 주인은 쿼리가 userId 로 정한다.

const MINE_FIELD: Record<keyof AmountFields, keyof ScheduleFields> = {
  estimateAmount: "mineEstimateAmount",
  estimateCurrency: "mineEstimateCurrency",
  actualAmount: "mineActualAmount",
  actualCurrency: "mineActualCurrency",
  actualPaidOn: "mineActualPaidOn",
  actualRate: "mineActualRate",
};

const AMOUNT_KEYS = Object.keys(MINE_FIELD) as (keyof AmountFields)[];

// 그 쪽 칸을 AmountFields 모양으로 꺼낸다.
function amountFieldsOf(values: ScheduleFields, side: Side): AmountFields {
  const out = {} as AmountFields;
  for (const key of AMOUNT_KEYS) {
    out[key] = side === "mine" ? values[MINE_FIELD[key]] : values[key];
  }
  return out;
}

type SideAmounts = {
  side: Side;
  amounts: ParsedAmounts & { actualTouched: boolean };
  // 양식에서 예상 칸을 건드리지 않았다(#347). 보낸 예상 대신 지금 저장된 예상을 그대로 둔다.
  estimateKept: boolean;
};

export type MoneyPlan = {
  settings: TripBudgetConfig;
  sides: SideAmounts[];
} | null;

export type PreviousRows = Awaited<ReturnType<typeof getScheduleBudgetRows>>;

// actualShown: 쪽마다 실제 칸을 읽을지(그 칸을 실제로 그린 양식이 보낸 표시가 있을 때만).
export async function parseMoney(
  userId: string,
  tripId: string,
  values: ScheduleFields,
  sides: Side[],
  opts: {
    actualShown: Record<Side, boolean>;
    defaultPaidOn: string;
    estimateKept?: Side[];
  },
): Promise<
  { ok: true; plan: MoneyPlan } | { ok: false; errors: ScheduleFieldErrors }
> {
  const settings = await getTripBudget(userId, tripId);
  if (!settings) return { ok: true, plan: null };
  const allowed = {
    currency: settings.currency,
    localCurrency: settings.localCurrency,
  };
  const errors: ScheduleFieldErrors = {};
  const parsedSides: SideAmounts[] = [];
  for (const side of sides) {
    const parsed = parseAmountFields(
      amountFieldsOf(values, side),
      allowed,
      moneyParsers,
      {
        actualShown: opts.actualShown[side],
        defaultPaidOn: opts.defaultPaidOn,
      },
    );
    if (parsed.ok) {
      parsedSides.push({
        side,
        amounts: parsed.value,
        estimateKept: opts.estimateKept?.includes(side) ?? false,
      });
      continue;
    }
    for (const key of AMOUNT_KEYS) {
      const message = parsed.errors[key];
      if (message !== undefined) {
        errors[side === "mine" ? MINE_FIELD[key] : key] = message;
      }
    }
  }
  if (Object.keys(errors).length > 0) {
    // 다른 사람이 그 사이 예산 통화를 바꿨으면 화면을 새로 그려 바뀐 통화를 고를 수 있게 한다(#120).
    if (hasCurrencyError(errors)) revalidatePath(`/trips/${tripId}`);
    return { ok: false, errors };
  }
  return { ok: true, plan: { settings, sides: parsedSides } };
}

function sameMoney(a: Money | null, b: Money | null): boolean {
  if (a === null || b === null) return a === b;
  return a.amount === b.amount && a.currency === b.currency;
}

function sameActual(a: ActualMoney | null, b: ActualMoney | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    sameMoney(a, b) &&
    a.paidOn === b.paidOn &&
    a.rate === b.rate &&
    a.rateSource === b.rateSource
  );
}

// 한 쪽의 금액이 그 쪽 처음 값(previous)과 다르면 쓴다. 실패하면 false.
async function writeSide(
  userId: string,
  tripId: string,
  itemId: string,
  settings: TripBudgetConfig,
  { side, amounts, estimateKept }: SideAmounts,
  previous: BudgetItem | null,
): Promise<boolean> {
  const prevEstimate = previous ? estimateOf(previous) : null;
  const prevActual = previous ? actualOf(previous) : null;
  const estimate = estimateKept ? prevEstimate : amounts.estimate;
  try {
    let actual: ActualMoney | null = prevActual;
    if (amounts.actualTouched) {
      actual = amounts.actual
        ? await resolveActualRate(amounts.actual, prevActual, settings)
        : null;
    }
    if (sameMoney(prevEstimate, estimate) && sameActual(prevActual, actual)) {
      return true;
    }
    return await setScheduleItemAmounts(userId, tripId, itemId, side, {
      estimate,
      actual,
    });
  } catch {
    return false;
  }
}

// 바뀐 쪽만 쓴다. 한 쪽이라도 실패하면 false(일정은 이미 저장됨). 다른 쪽은 그대로 시도한다.
export async function writeMoney(
  userId: string,
  tripId: string,
  itemId: string,
  plan: MoneyPlan,
  previous: PreviousRows | null,
): Promise<boolean> {
  if (!plan) return true;
  const results = await Promise.all(
    plan.sides.map((entry) =>
      writeSide(
        userId,
        tripId,
        itemId,
        plan.settings,
        entry,
        previous?.[entry.side] ?? null,
      ),
    ),
  );
  return results.every(Boolean);
}

// 잔뼈에는 내 돈만 적는다(#104 §5.6). 양식이 모임 쪽을 보내도 읽지 않는다(쿼리도 잔뼈의 모임 돈을 막는다, Task 4).
export function sidesFor(sides: Side[], bone: boolean): Side[] {
  return bone ? sides.filter((side) => side === "mine") : sides;
}
